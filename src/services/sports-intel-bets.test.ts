import { describe, expect, it } from "vitest";

import { MAX_LEGS, parsePlacedBet } from "@/services/sports-intel-bets";

const leg = {
  id: "401892834", sport: "hockey", league: "nhl", kickoff: "2026-12-02T00:00Z", home: "Washington Capitals", away: "Vancouver Canucks",
  market: "winner", side: "home", line: null, pick: "Washington Capitals to win", american: "-450", price: 99, dk: { price: 1.27, chance: 0.76, estimated: false },
};
const bet = { book: "betmgm", slip_american: "+950", slip_price: 99, stake: 10, legs: [leg] };

describe("a bet saved from the Sports Intel page", () => {
  it("keeps the typed American price and works out the decimal itself", () => {
    const parsed = parsePlacedBet(bet)!;
    expect(parsed.legs[0]).toMatchObject({ american: "-450", price: 1.2222, dk: { price: 1.27, chance: 0.76, estimated: false } });
    expect(parsed).toMatchObject({ book: "betmgm", slip_american: "+950", slip_price: 10.5, stake: 10 });
    expect(parsePlacedBet({ ...bet, slip_american: null, stake: null, legs: [{ ...leg, american: "EVEN", dk: null, line: 1.5 }] })).toMatchObject({ slip_price: null, legs: [{ price: 2, dk: null, line: 1.5 }] });
  });

  it("refuses anything out of place", () => {
    for (const bad of [
      null, {}, { ...bet, book: "pinnacle" }, { ...bet, legs: [] }, { ...bet, legs: Array(MAX_LEGS + 1).fill(leg) },
      { ...bet, legs: [{ ...leg, american: "1.40" }] }, { ...bet, legs: [{ ...leg, american: "+50" }] }, { ...bet, legs: [{ ...leg, id: "1;drop" }] },
      { ...bet, legs: [{ ...leg, league: "../x" }] }, { ...bet, legs: [{ ...leg, market: "props" }] }, { ...bet, legs: [{ ...leg, kickoff: "soon" }] },
      { ...bet, legs: [{ ...leg, dk: { price: 0.5, chance: 0.7 } }] }, { ...bet, legs: [{ ...leg, home: "x".repeat(101) }] },
      { ...bet, slip_american: "950" }, { ...bet, stake: -1 }, { ...bet, stake: "10" },
    ]) expect(parsePlacedBet(bad)).toBeNull();
  });
});
