import { NextResponse, type NextRequest } from "next/server";

import { sqlClient } from "@/db";
import { auth } from "@/lib/auth";
import { shouldServeMaintenance } from "@/lib/site-settings";

import { crawlerBudget } from "@/lib/crawler-budget";
import { SITE_URL } from "@/lib/site-url";

const retryAfter = crawlerBudget();
let openUntil = 0;
let pending: Promise<boolean> | undefined;

async function readSwitch() {
  // Never build the internal URL from an untrusted Host or forward cookies.
  // Preview and local builds must not query the production deployment.
  if (process.env.VERCEL_ENV !== "production") {
    const [row] = await sqlClient<Array<{ maintenance_enabled: boolean }>>`
      select maintenance_enabled from app_settings where id = 'global'`;
    return row?.maintenance_enabled ?? false;
  }
  const response = await fetch(SITE_URL + "/api/maintenance-status", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw Error("Maintenance status unavailable");
  const enabled: unknown = await response.json();
  if (typeof enabled !== "boolean") throw Error("Invalid maintenance status");
  return enabled;
}

async function maintenanceIsOn() {
  if (Date.now() < openUntil) return false;
  pending ??= readSwitch().then(enabled => {
    // A stale redirect would bounce visitors back from /maintenance after reopening.
    if (!enabled) openUntil = Date.now() + 5000;
    return enabled;
  }).catch(error => {
    console.error("Maintenance status check failed", error);
    return false;
  }).finally(() => { pending = undefined; });
  return pending;
}

export async function proxy(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD") {
    const delay = retryAfter(request.headers.get("user-agent") ?? "");
    if (delay) return new NextResponse(null, {
      status: 429, headers: { "Retry-After": String(delay), "Cache-Control": "private, no-store" },
    });
  }
  if (!(await maintenanceIsOn())) return NextResponse.next();

  // An admin keeps browsing the real site. Without this the only way out of
  // maintenance would be the database, which is the situation the admin panel
  // exists to avoid.
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  const viewerIsAdmin = session
    ? await sqlClient<Array<{ role: string }>>`select role from "user" where id = ${session.user.id}`
        .then(([row]) => row?.role === "admin")
        .catch(() => false)
    : false;

  if (!shouldServeMaintenance({ maintenanceEnabled: true, viewerIsAdmin })) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/maintenance", request.url));
}

export const config = {
  /**
   * Everything except the ways back in and the things that are not pages.
   *
   * `/auth` and `/admin` stay reachable on purpose: an administrator who is not
   * signed in has to be able to sign in and turn the wall off, and walling the
   * sign-in page would make the wall impossible to lower from the product.
   * `/api` stays open so that sign-in and the cron jobs keep working, and
   * `/maintenance` itself would otherwise redirect to itself forever.
   */
  matcher: [
    "/((?!api|v1/(?:site|web)/|_next/static|_next/image|auth|admin|maintenance|sw\\.js|manifest\\.webmanifest|icons|icon|apple-icon|opengraph-image|robots\\.txt|sitemap\\.xml|favicon\\.ico|.*\\.(?:avif|webp|jpg|jpeg|png|svg|ico)).*)",
  ],
};
