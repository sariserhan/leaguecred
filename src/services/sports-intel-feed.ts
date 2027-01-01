import { timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import { fetchBroadcasters } from "./intel-reference/broadcasters";
import { fetchCoaches } from "./intel-reference/coaches";
import { BY_CODE } from "./sports-intel-feed-catalog";

const pathPattern = /^\/v1\/(site|web)(\/apis\/(?:site\/v[23]|v2|common\/v3)\/sports\/([a-z]+)\/([a-z0-9._-]+)\/(?:scoreboard|summary|news|injuries|standings|statistics|leaders|teams(?:\/\d{1,12}(?:\/(?:schedule|roster|statistics|depthcharts))?)?|athletes\/\d{1,12}(?:\/overview)?))$/;
const params = new Set(["dates", "limit", "groups", "team", "fixture", "event", "week", "seasontype", "season"]);

export function upstream(raw: string) {
  if (!raw.startsWith("/v1/") || raw.length > 512) return null;
  const url = new URL(raw, "http://local");
  const match = pathPattern.exec(url.pathname);
  if (!match || BY_CODE.get(match[4]!)?.s !== match[3]) return null;
  for (const [key, value] of url.searchParams) {
    if (!params.has(key) || url.searchParams.getAll(key).length !== 1) return null;
    if (key === "fixture" ? value !== "true" : !/^\d{1,12}$/.test(value)) return null;
    if (key === "limit" && Number(value) > 1000) return null;
  }
  const host = match[1] === "site" ? "site.api.espn.com" : "site.web.api.espn.com";
  return "https://" + host + match[2] + url.search;
}

// Bounded per-instance cache. Never cache a caller's response at a shared CDN.
type Entry = { bytes: Uint8Array<ArrayBuffer>; gzip: boolean; expires: number };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry | number>>();
const maxBytes = 16 * 1024 * 1024;
const MAX_RESPONSE = 4_400_000;
let used = 0;

function evict(key: string) {
  const entry = cache.get(key);
  if (entry) used -= entry.bytes.length;
  cache.delete(key);
}

async function sourceBytes(target: string): Promise<Uint8Array<ArrayBuffer> | number> {
  if (target === "coaches") {
    const data = await fetchCoaches();
    return data.clubs.length ? new TextEncoder().encode(JSON.stringify(data)) : 502;
  }
  if (target === "broadcasters") {
    const data = await fetchBroadcasters();
    return Object.keys(data.leagues).length ? new TextEncoder().encode(JSON.stringify(data)) : 502;
  }
  const response = await fetch(target, { headers: { Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(7500) });
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
    await response.body?.cancel();
    return response.status === 429 ? 429 : 502;
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function load(target: string): Promise<Entry | number> {
  const source = await sourceBytes(target);
  if (typeof source === "number") return source;
  // Vercel refuses a response over 4.5 MB. A month of NBA, NHL or MLB games is 5 to 7 MB, and about a ninth of that compressed.
  const gzip = source.length > MAX_RESPONSE;
  const bytes = gzip ? new Uint8Array(gzipSync(source, { level: 1 })) : source;
  if (!bytes.length || bytes.length > MAX_RESPONSE) return 502;
  const live = /\/(summary|scoreboard)(?:\?|$)/.test(target);
  const reference = target === "coaches" || target === "broadcasters";
  const entry = { bytes, gzip, expires: Date.now() + (reference ? 3600000 : live ? 4000 : 60000) };
  while (used + bytes.length > maxBytes || cache.size >= 256) evict(cache.keys().next().value!);
  cache.set(target, entry);
  used += bytes.length;
  return entry;
}

export async function feed(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const error = (status: number) => new Response(null, { status, headers });
  const secret = process.env.SPORTS_INTEL_FEED_TOKEN;
  if (!secret || secret.length < 32) return error(503);
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return error(401);
  if (request.method !== "GET") return error(405);
  const url = new URL(request.url);
  url.searchParams.sort();
  const reference = /^\/v1\/site\/reference\/(coaches|broadcasters)$/.exec(url.pathname);
  const target = reference && !url.search ? reference[1] : upstream(url.pathname + url.search);
  if (!target) return error(400);
  const hit = cache.get(target);
  const fresh = hit && hit.expires > Date.now();
  try {
    if (!fresh && !pending.has(target)) {
      evict(target);
      pending.set(target, load(target).finally(() => pending.delete(target)));
    }
    const result = fresh ? hit : await pending.get(target)!;
    if (typeof result === "number") return error(result);
    return new Response(result.bytes, { headers: { ...headers, "Content-Type": "application/json",
      ...(result.gzip && { "Content-Encoding": "gzip" }),
      "X-Intel-Cache": fresh ? "hit" : "miss" } });
  } catch { return error(502); }
}
