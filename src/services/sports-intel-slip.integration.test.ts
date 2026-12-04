import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sqlClient } from "@/db";
import { loadSlip, saveSlip } from "@/services/sports-intel-slip";

const USER = "sports-intel-slip-test-admin";

describe("the Sports Intel slip kept per admin", () => {
  beforeAll(async () => {
    await sqlClient`insert into "user" (id, name, email) values (${USER}, 'Slip test', 'slip-test@example.invalid') on conflict (id) do nothing`;
  });
  afterAll(async () => {
    await sqlClient`delete from "user" where id = ${USER}`;
  });

  it("starts empty, keeps the latest slip, and is gone with its admin", async () => {
    expect(await loadSlip(USER)).toEqual({ legs: [], updatedAt: null });
    await saveSlip(USER, ["401841341|winner|home|null", "760412|total|over|2.5"]);
    const saved = await saveSlip(USER, ["760412|total|over|2.5"]);
    expect(await loadSlip(USER)).toEqual(saved);
    await sqlClient`delete from "user" where id = ${USER}`;
    expect(await loadSlip(USER)).toEqual({ legs: [], updatedAt: null });
  });
});
