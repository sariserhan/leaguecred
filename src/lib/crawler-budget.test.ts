import { expect, it } from "vitest";
import { crawlerBudget } from "./crawler-budget";

it("shares a bounded burst per bulk crawler and permits retries", () => {
  const delay = crawlerBudget();
  for (let i = 0; i < 6; i++) expect(delay("Mozilla (compatible; meta-webindexer/1.1)", 0)).toBe(0);
  expect(delay("Meta-WebIndexer", 0)).toBe(15);
  expect(delay("Meta-WebIndexer", 14000)).toBe(1);
  expect(delay("Amazonbot", 14000)).toBe(0);
  expect(delay("Meta-WebIndexer", 15000)).toBe(0);
});

it("leaves ordinary visits, search engines and social previews alone", () => {
  const delay = crawlerBudget();
  for (const ua of ["", "Mozilla/5.0", "Googlebot", "bingbot", "facebookexternalhit", "Meta-ExternalFetcher", "Twitterbot"]) {
    for (let i = 0; i < 30; i++) expect(delay(ua, 0)).toBe(0);
  }
});
