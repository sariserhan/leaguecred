import { describe, expect, it } from "vitest";

import { MAX_FOLLOW_LEGS, parseFollow, parseResults } from "@/services/sports-intel-follows";

const leg = (k = "401879206|winner|home|null", extra: Record<string, unknown> = {}) => ({
  k, sport: "soccer", competition: "eng.1", kickoff: "2026-12-12T15:00Z", home: "Fulham", away: "Brentford", t: "Fulham to win", price: 2.1, chance: 0.45, ...extra,
});

describe("a slip the Sports Intel page follows", () => {
  it("keeps each leg whole, its market and line read from the key, and drops repeats", () => {
    const parsed = parseFollow({ source: "picks", title: "Safe slip", legs: [leg(), leg(), leg("760412|total|over|2.5", { t: "Over 2.5 goals" })] });
    expect(parsed!.legs).toHaveLength(2);
    expect(parsed!.legs[0]).toMatchObject({ m: "winner", s: "home", l: null, kickoff: "2026-12-12T15:00:00.000Z", price: 2.1 });
    expect(parsed!.legs[1]).toMatchObject({ m: "total", s: "over", l: 2.5 });
    // A price or chance out of range is dropped, not refused.
    expect(parseFollow({ source: "model", title: "x", legs: [leg(undefined, { price: 0.5, chance: 2 })] })!.legs[0]).toMatchObject({ price: null, chance: null });
  });

  it("refuses anything else", () => {
    expect(parseFollow(null)).toBeNull();
    expect(parseFollow({ source: "elsewhere", title: "x", legs: [leg()] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "", legs: [leg()] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "x", legs: [] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "x", legs: [leg("<script>|winner|home|null")] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "x", legs: [leg(undefined, { kickoff: "soon" })] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "x", legs: [leg(undefined, { home: "" })] })).toBeNull();
    expect(parseFollow({ source: "picks", title: "x", legs: Array.from({ length: MAX_FOLLOW_LEGS + 1 }, (_, i) => leg(`${i}|winner|home|null`)) })).toBeNull();
  });

  it("takes settled legs only as won, lost or void with a score", () => {
    const id = "0b9c6a1e-2f0d-4a5e-9c1b-3d2e4f5a6b7c";
    expect(parseResults({ id, results: { "401879206|winner|home|null": { state: "won", score: "2-1" } } }))
      .toEqual({ id, results: { "401879206|winner|home|null": { state: "won", score: "2-1" } } });
    expect(parseResults({ id, results: { "401879206|winner|home|null": { state: "live", score: "2-1" } } })).toBeNull();
    expect(parseResults({ id, results: { "401879206|winner|home|null": { state: "won", score: "<b>" } } })).toBeNull();
    expect(parseResults({ id: "nope", results: { "401879206|winner|home|null": { state: "won", score: "2-1" } } })).toBeNull();
    expect(parseResults({ id, results: {} })).toBeNull();
  });
});
