// Best effort per warm instance and crawler family, not per URL or IP. Only
// target bulk collectors; leave search indexing, link previews and people alone.
const collectors = /\b(meta-webindexer|meta-externalagent|amazonbot|mj12bot|dotbot|ahrefsbot|semrushbot|bytespider|ccbot)\b/i;
const refillMs = 15_000;
const burst = 6;

export function crawlerBudget() {
  const buckets = new Map<string, { tokens: number; at: number }>();
  return (agent: string, now = Date.now()) => {
    const family = collectors.exec(agent)?.[1]?.toLowerCase();
    if (!family) return 0;
    const last = buckets.get(family) ?? { tokens: burst, at: now };
    const tokens = Math.min(burst, last.tokens + Math.max(0, now - last.at) / refillMs);
    if (tokens < 1) return Math.ceil((1 - tokens) * refillMs / 1000);
    buckets.set(family, { tokens: tokens - 1, at: now });
    return 0;
  };
}
