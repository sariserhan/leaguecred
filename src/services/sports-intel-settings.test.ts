import { describe, expect, it } from "vitest";

import { parseBettorSettings } from "@/services/sports-intel-settings";

describe("the paper bettors' rules from the Sports Intel page", () => {
  it("keeps a stake and payout in range, rounded as the page shows them", () => {
    expect(parseBettorSettings({ minStake: 10, minPayout: 1.8 })).toEqual({ minStake: 10, minPayout: 1.8 });
    expect(parseBettorSettings({ minStake: 12.3, minPayout: 2.456 })).toEqual({ minStake: 12.5, minPayout: 2.46 });
    expect(parseBettorSettings({ minStake: 1, minPayout: 1.01 })).toEqual({ minStake: 1, minPayout: 1.01 });
  });

  it("refuses anything missing, out of range or not a number", () => {
    const bad = [null, {}, { minStake: 10 }, { minStake: 0.5, minPayout: 2 }, { minStake: 101, minPayout: 2 }, { minStake: 10, minPayout: 1 },
      { minStake: 10, minPayout: 101 }, { minStake: "10", minPayout: 2 }, { minStake: 10, minPayout: Number.NaN }, { minStake: Infinity, minPayout: 2 }];
    for (const body of bad) expect(parseBettorSettings(body)).toBeNull();
  });
});
