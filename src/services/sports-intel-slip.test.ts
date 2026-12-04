import { describe, expect, it } from "vitest";

import { MAX_SLIP_LEGS, parseSlip } from "@/services/sports-intel-slip";

describe("the Sports Intel slip the page saves", () => {
  it("accepts the page's leg keys and drops repeats", () => {
    expect(parseSlip({ legs: ["401841341|winner|home|null", "401841341|winner|home|null", "760412|total|over|2.5", "760413|handicap|away|-1.5"] }))
      .toEqual(["401841341|winner|home|null", "760412|total|over|2.5", "760413|handicap|away|-1.5"]);
    expect(parseSlip({ legs: [] })).toEqual([]);
  });

  it("refuses anything else", () => {
    expect(parseSlip(null)).toBeNull();
    expect(parseSlip({ legs: "401841341|winner|home|null" })).toBeNull();
    expect(parseSlip({ legs: ["<script>|winner|home|null"] })).toBeNull();
    expect(parseSlip({ legs: ["401841341|winner|home"] })).toBeNull();
    expect(parseSlip({ legs: [42] })).toBeNull();
    expect(parseSlip({ legs: Array.from({ length: MAX_SLIP_LEGS + 1 }, (_, i) => `${i}|winner|home|null`) })).toBeNull();
  });
});
