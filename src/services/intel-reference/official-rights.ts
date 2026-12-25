import type { Broadcasters, Coverage } from "./broadcasters";

// Curated facts, not an extra network request on every reference refresh.
// https://www.premierleague.com/en/news/3703577 (2025/26–2027/28; UK/IE through 2028/29).
const holders: Record<string, string[]> = {
  Australia: ["Stan Sport"], Canada: ["Fubo"], France: ["Canal+"], Germany: ["Sky Deutschland"],
  Ireland: ["Sky Sports", "TNT Sports", "Premier Sports"], Italy: ["Sky Italia"],
  Netherlands: ["Viaplay"], "New Zealand": ["Sky NZ"], Poland: ["Canal+"], Portugal: ["DAZN"],
  Singapore: ["StarHub"], Spain: ["DAZN"], Turkey: ["beIN Sports"],
  "United Kingdom": ["Sky Sports", "TNT Sports"],
};
const key = (name: string) => name.toLowerCase().replace(/\+/g, "plus").replace(/[^a-z0-9]/g, "");
type Source = { label: string; url: string; countries: string[] };
export type OfficialRights = {
  checked: string;
  sources: Source[];
  everyMatch: Record<string, string>;
};

type Markets = Record<string, string[]>;
type Deal = { codes: string[]; label: string; url: string; markets: Markets; until?: string };
const europa: Markets = {
  Australia: ["Stan Sport"], Brazil: ["CazéTV", "CNN Esportes", "Itatiaia Esporte"],
  Canada: ["DAZN", "OneSoccer"], France: ["Canal+"], Germany: ["RTL", "Sky"],
  Ireland: ["Premier Sports"], Italy: ["Sky"], Mexico: ["Claro Sports", "ESPN"],
  Netherlands: ["Ziggo Sport"], "New Zealand": ["DAZN"], Poland: ["Polsat"],
  Portugal: ["Sport TV", "DAZN"], Singapore: ["beIN Sports"], Spain: ["Telefónica"],
  Turkey: ["TRT"], "United Kingdom": ["TNT Sports"],
};
const champions: Markets = {
  ...europa, Brazil: ["TNT Sports", "SBT"], Germany: ["DAZN", "Prime Video"],
  Ireland: ["RTÉ", "Premier Sports", "Virgin Media"], Italy: ["Sky", "Prime Video"],
  Mexico: ["Max", "FOX"], Poland: ["Canal+", "TVP"], Portugal: ["Sport TV", "DAZN", "LiveMode"],
  "United Kingdom": ["TNT Sports", "Prime Video"],
};

// Without a verified longer term, review at the season boundary. Provider
// catalogues establish availability, not exclusivity or individual match picks.
const deals: Deal[] = [
  { codes: ["eng.1"], label: "Premier League", url: "https://www.premierleague.com/en/news/3703577", markets: holders, until: "2028-07-01" },
  { codes: ["tur.1"], label: "beIN Sports", url: "https://beinsports.com.tr/haber/trendyol-super-lig-degerine-deger-katti", markets: { Turkey: ["beIN Sports"] } },
  { codes: ["esp.1"], label: "LaLiga", url: "https://www.laliga.com/en-GB/news/the-excitement-of-laliga-continues-in-turkiye-with-saran-media-group-for-five-more-seasons",
    markets: { Turkey: ["S Sport", "S Sport Plus"] }, until: "2032-07-01" },
  { codes: ["esp.1"], label: "LaLiga", url: "https://www.laliga.com/noticias/laliga-consigue-una-venta-historica-de-tv-para-los-clubes-y-los-aficionados-del-futbol-espanol",
    markets: { Spain: ["Movistar Plus+", "DAZN"] } },
  { codes: ["esp.1"], label: "beIN Sports", url: "https://www.beinmediagroup.com/article/bein-extends-exclusive-laliga-broadcast-rights-across-34-markets-in-mena-and-apac/",
    markets: { Singapore: ["beIN Sports"], Australia: ["beIN Sports"], "New Zealand": ["beIN Sports"] } },
  { codes: ["ita.1"], label: "Lega Serie A", url: "https://images.legaseriea.it/image/private/fl_attachment/prd/ye5flwmnpxhddbendxtb.pdf",
    markets: { Italy: ["DAZN", "Sky"] } },
  { codes: ["ger.1"], label: "Bundesliga", url: "https://www.bundesliga.com/de/bundesliga/info/tv-plan", markets: { Germany: ["Sky", "WOW", "DAZN"] } },
  { codes: ["ger.1"], label: "Bundesliga", url: "https://www.bundesliga.com/en/bundesliga/info/broadcasters/turkiye/tr", markets: { Turkey: ["S Sport", "S Sport Plus"] } },
  { codes: ["ita.1", "ned.1", "sco.1", "ksa.1", "eng.2", "eng.league_cup"], label: "S Sport Plus",
    url: "https://www.ssportplus.com/destek/s-sport-plusta-hangi-organizasyonlari-izleyebilirim/", markets: { Turkey: ["S Sport Plus"] } },
  { codes: ["por.1"], label: "beIN Sports", url: "https://beinsports.com.tr/haber/portekiz-ligi-heyecani-2-sezon-boyunca-sadece-bein-sportsta",
    markets: { Turkey: ["beIN Sports"] }, until: "2028-07-01" },
  { codes: ["fra.1", "fra.2"], label: "beIN Sports",
    url: "https://www.beinmediagroup.com/article/bein-media-group-extends-long-term-deal-for-mcdonalds-ligue-1-ligue-2-bkt-championship-in-middle-east-north-africa-turkiye-us-canada/",
    markets: { Turkey: ["beIN Sports"], Canada: ["beIN Sports"] }, until: "2029-07-01" },
  { codes: ["fra.1"], label: "Ligue 1", url: "https://ligue1.com/fr/articles/l1_article_2937-comment-sabonner-a-ligue-1-toutes-les-infos", markets: { France: ["Ligue 1+"] } },
  { codes: ["eng.2", "eng.3", "eng.4", "eng.league_cup", "eng.trophy"], label: "EFL", url: "https://www.efl.com/how-to-watch/broadcast-partners/", markets: { "United Kingdom": ["Sky Sports"] } },
  { codes: ["eng.fa"], label: "The FA", url: "https://www.thefa.com/news/2026/dec/11/emiates-fa-cup-third-round-broadcast-selections-20261112",
    markets: { "United Kingdom": ["TNT Sports", "HBO Max", "BBC Sport"] } },
  { codes: ["uefa.champions"], label: "UEFA", url: "https://www.uefa.com/uefachampionsleague/news/0253-0d82037aaedd-f371c464f919-1000--where-to-watch-the-champions-league-tv-broadcast-partners-li/", markets: champions },
  { codes: ["uefa.europa"], label: "UEFA", url: "https://www.uefa.com/uefaeuropaleague/news/028d-1ae6d62165d6-69b17b354deb-1000/", markets: europa },
  { codes: ["uefa.europa.conf"], label: "UEFA", url: "https://www.uefa.com/uefaconferenceleague/news/0285-18f79eae3aac-5c7eb199a66d-1000--where-to-watch-the-conference-league-tv-broadcast-partne/", markets: europa },
];

export function applyOfficialRights(data: Broadcasters, now: Date) {
  const day = now.toISOString().slice(0, 10);
  if (day < "2026-07-01") return;
  const expired = new Set<string>();
  for (const deal of deals) for (const code of deal.codes) {
    const original = data.leagues[code];
    // Never relabel future UEFA rows as current when applying this season's list.
    const league: Coverage = original && !original.from ? original : { page: "", revision: null, countries: [] };
    const rows = new Map(league.countries);
    const official: OfficialRights = league.official ?? { checked: "2026-12-25", sources: [], everyMatch: {} };
    const countries: string[] = [];
    const conflicts: string[] = [];
    for (const [country, names] of Object.entries(deal.markets)) {
      const end = code === "eng.1" && ["Ireland", "United Kingdom"].includes(country)
        ? "2029-07-01" : deal.until ?? "2027-07-01";
      if (day >= end) {
        expired.add(code);
        continue;
      }
      const other = rows.get(country);
      if (other?.length && !other.some(a => names.some(b => key(a) === key(b)))) conflicts.push(country);
      rows.set(country, names);
      countries.push(country);
    }
    if (conflicts.length) data.faults.push(code + ": check broadcaster differences: " + conflicts.join(", "));
    if (!countries.length) continue;
    official.sources.push({ label: deal.label, url: deal.url, countries });
    if (code === "eng.1" && day < "2027-07-01") {
      official.everyMatch.Canada = "https://www.fubo.tv/news/canada/how-to-watch-premier-league-canada/";
      official.everyMatch.Australia = "https://www.stan.com.au/watch/sport/football/premier-league";
    }
    if (code === "fra.1" && countries.includes("France")) official.everyMatch.France = deal.url;
    league.countries = [...rows];
    league.official = official;
    data.leagues[code] = league;
  }
  if (expired.size) data.faults.push("Review expired official broadcast rights: " + [...expired].join(", "));
}
