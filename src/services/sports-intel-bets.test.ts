import { describe, expect, it } from "vitest";

import { MAX_LEGS, parsePlacedBet } from "@/services/sports-intel-bets";

const leg = {
  id: "401892834", sport: "hockey", league: "nhl", kickoff: "2026-12-02T00:00Z", home: "Washington Capitals", away: "Vancouver Canucks",
  market: "winner", side: "home", line: null, pick: "Washington Capitals to win", shown: "-450", price: 99, net: 99, dk: { price: 1.27, chance: 0.76, estimated: false },
};
const bet = { book: "betmgm", slip_american: "+950", slip_price: 99, stake: 10, legs: [leg] };

describe("a bet saved from the Sports Intel page", () => {
  it("keeps the typed American price and works out the decimal itself", () => {
    const parsed = parsePlacedBet(bet)!;
    expect(parsed.legs[0]).toMatchObject({ shown: "-450", price: 1.2222, net: 1.2222, dk: { price: 1.27, chance: 0.76, estimated: false } });
    expect(parsed).toMatchObject({ book: "betmgm", slip_american: "+950", slip_price: 10.5, stake: 10 });
    expect(parsePlacedBet({ ...bet, slip_american: null, stake: null, legs: [{ ...leg, shown: "EVEN", dk: null, line: 1.5 }] })).toMatchObject({ slip_price: null, legs: [{ price: 2, dk: null, line: 1.5 }] });
  });

  it("prices an exchange trade after its fee, from the fill when it is given", () => {
    const trade = { ...leg, shown: "62¢", fee_rate: 0.07, spent: 31, fee_paid: 0.83, maker: false, price: 9, net: 9 };
    const parsed = parsePlacedBet({ book: "kalshi", slip_american: null, slip_price: null, stake: null, legs: [trade] })!;
    expect(parsed.legs[0]).toMatchObject({ shown: "62¢", price: 1.6129, fee_rate: 0.07, spent: 31, fee_paid: 0.83, maker: false });
    expect(parsed.legs[0]!.net).toBeCloseTo(50 / 31.83, 4);
    const estimate = parsePlacedBet({ book: "polymarket", legs: [{ ...trade, shown: "50¢", fee_rate: 0.05, spent: null, fee_paid: null }] })!;
    expect(estimate.legs[0]!.net).toBeCloseTo(1 / (0.5 + 0.05 * 0.25), 4);
    for (const bad of [
      { book: "kalshi", legs: [{ ...trade, fee_rate: 0.5 }] }, { book: "kalshi", legs: [{ ...trade, shown: "-450" }] }, { book: "kalshi", legs: [{ ...trade, shown: "100¢" }] },
      { book: "kalshi", slip_american: "+950", legs: [trade] }, { book: "kalshi", stake: 5, legs: [trade] }, { book: "kalshi", legs: [{ ...trade, spent: -1 }] },
      { book: "betmgm", legs: [trade] },
    ]) expect(parsePlacedBet(bad)).toBeNull();
  });

  it("refuses anything out of place", () => {
    for (const bad of [
      null, {}, { ...bet, book: "pinnacle" }, { ...bet, legs: [] }, { ...bet, legs: Array(MAX_LEGS + 1).fill(leg) },
      { ...bet, legs: [{ ...leg, shown: "1.40" }] }, { ...bet, legs: [{ ...leg, shown: "+50" }] }, { ...bet, legs: [{ ...leg, id: "1;drop" }] },
      { ...bet, legs: [{ ...leg, league: "../x" }] }, { ...bet, legs: [{ ...leg, market: "props" }] }, { ...bet, legs: [{ ...leg, kickoff: "soon" }] },
      { ...bet, legs: [{ ...leg, dk: { price: 0.5, chance: 0.7 } }] }, { ...bet, legs: [{ ...leg, home: "x".repeat(101) }] },
      { ...bet, slip_american: "950" }, { ...bet, stake: -1 }, { ...bet, stake: "10" },
    ]) expect(parsePlacedBet(bad)).toBeNull();
  });
});
