import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sqlClient } from "@/db";
import { addFollow, listFollows, parseFollow, recordResults, stopFollow } from "@/services/sports-intel-follows";

const USER = "sports-intel-follows-test-admin";
const OTHER = "sports-intel-follows-test-other";
const slip = parseFollow({
  source: "picks", title: "Safe slip",
  legs: [
    { k: "401879206|winner|home|null", sport: "soccer", competition: "eng.1", kickoff: new Date().toISOString(), home: "Fulham", away: "Brentford", t: "Fulham to win", price: 2.1, chance: 0.45 },
    { k: "760412|total|over|2.5", sport: "soccer", competition: "eng.1", kickoff: new Date().toISOString(), home: "Leeds", away: "Wolves", t: "Over 2.5 goals", price: 1.8, chance: 0.55 },
  ],
})!;

describe("the Sports Intel follows kept per admin", () => {
  beforeAll(async () => {
    for (const id of [USER, OTHER]) await sqlClient`insert into "user" (id, name, email) values (${id}, 'Follow test', ${`${id}@example.invalid`}) on conflict (id) do nothing`;
  });
  afterAll(async () => {
    await sqlClient`delete from "user" where id in (${USER}, ${OTHER})`;
  });

  it("follows a slip once, keeps each leg's first result, and stops on request", async () => {
    expect(await listFollows(USER)).toEqual([]);
    const first = await addFollow(USER, slip);
    expect(await addFollow(USER, { ...slip, legs: [...slip.legs].reverse() })).toEqual(first);
    expect(await listFollows(USER)).toEqual([first]);

    expect(await recordResults(USER, first.id, { "401879206|winner|home|null": { state: "won", score: "2-1" } })).toBe(true);
    await recordResults(USER, first.id, { "401879206|winner|home|null": { state: "lost", score: "0-1" }, "760412|total|over|2.5": { state: "lost", score: "1-0" } });
    const [shown] = await listFollows(USER);
    expect(shown!.results).toEqual({ "401879206|winner|home|null": { state: "won", score: "2-1" }, "760412|total|over|2.5": { state: "lost", score: "1-0" } });

    // Another admin can neither see nor change it.
    expect(await listFollows(OTHER)).toEqual([]);
    expect(await recordResults(OTHER, first.id, { "760412|total|over|2.5": { state: "won", score: "3-0" } })).toBe(false);
    expect(await stopFollow(OTHER, first.id)).toBe(false);

    expect(await stopFollow(USER, first.id)).toBe(true);
    expect(await listFollows(USER)).toEqual([]);
    const [row] = await sqlClient<Array<{ stopped_at: Date | null }>>`select stopped_at from sports_intel_follows where id = ${first.id}`;
    expect(row!.stopped_at).not.toBeNull();
    // Followed again after stopping: a new follow.
    expect((await addFollow(USER, slip)).id).not.toBe(first.id);
  });
});
