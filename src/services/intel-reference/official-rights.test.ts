import { expect, it } from "vitest";
import { applyOfficialRights } from "./official-rights";
import { fetchBroadcasters, type Broadcasters } from "./broadcasters";

function snapshot(day: string) {
  const data: Broadcasters = { fetched: day, faults: [], leagues: {
    "eng.1": { page: "List", revision: 1, countries: [["Canada", ["Other"]], ["Japan", ["U-Next"]]] },
  } };
  applyOfficialRights(data, new Date(day));
  return data;
}
it("prioritizes official rights, flags discrepancies and preserves unrelated countries", () => {
  const data = snapshot("2026-12-25");
  const info = data.leagues["eng.1"]!;
  expect(info.countries).toContainEqual(["Canada", ["Fubo"]]);
  expect(info.countries).toContainEqual(["Japan", ["U-Next"]]);
  expect(info.official?.everyMatch.Canada).toContain("fubo.tv");
  expect(data.faults.join()).toContain("Canada");
});
it("expires full-season promises before the longer rights deals", () => {
  expect(snapshot("2027-07-01").leagues["eng.1"]!.official?.everyMatch).toEqual({});
  const data = snapshot("2028-07-01");
  expect(data.leagues["eng.1"]!.official?.sources[0]?.countries).toEqual(["Ireland", "United Kingdom"]);
  expect(data.faults.join()).toContain("expired");
  expect(snapshot("2029-07-01").leagues["eng.1"]!.official).toBeUndefined();
});
it("retains official coverage without claiming a secondary source during an outage", async () => {
  const data = await fetchBroadcasters({
    now: new Date("2026-12-25"),
    fetchImpl: async () => new Response(null, { status: 429 }),
  });
  expect(data.leagues["eng.1"]?.page).toBe("");
  expect(data.leagues["eng.1"]?.countries).toContainEqual(["Netherlands", ["Viaplay"]]);
  expect(data.faults.some(f => f.includes("429"))).toBe(true);
});

it("uses current UEFA partners without leaking the next rights period into this season", () => {
  const data: Broadcasters = { fetched: "", faults: [], leagues: {
    "uefa.europa": { page: "Future", from: "2027-28", revision: 5, countries: [["Other", ["Future TV"]]] },
  } };
  applyOfficialRights(data, new Date("2026-12-25"));
  const europa = data.leagues["uefa.europa"]!;
  expect(europa.from).toBeUndefined();
  expect(europa.countries).not.toContainEqual(["Other", ["Future TV"]]);
  expect(europa.countries).toContainEqual(["Turkey", ["TRT"]]);
  expect(europa.official?.sources[0]?.url).toContain("uefaeuropaleague");
  expect(data.leagues["uefa.europa.conf"]?.official?.sources[0]?.url).toContain("uefaconferenceleague");
});
it("keeps Turkish providers and their sources specific to each competition and market", () => {
  const { leagues } = snapshot("2026-12-25");
  expect(leagues["esp.1"]?.countries).toContainEqual(["Turkey", ["S Sport", "S Sport Plus"]]);
  expect(leagues["ita.1"]?.countries).toContainEqual(["Turkey", ["S Sport Plus"]]);
  expect(leagues["ita.1"]?.countries).toContainEqual(["Italy", ["DAZN", "Sky"]]);
  expect(leagues["fra.1"]?.official?.everyMatch.Turkey).toBeUndefined();
  expect(leagues["fra.1"]?.official?.everyMatch.France).toContain("ligue1.com");
  for (const league of Object.values(leagues)) {
    const countries = league.official!.sources.flatMap(s => s.countries);
    expect(new Set(countries).size).toBe(countries.length);
    for (const source of league.official!.sources) expect(new URL(source.url).protocol).toBe("https:");
  }
  expect(snapshot("2027-07-01").leagues["ita.1"]).toBeUndefined();
});
