// Bulgaria vs other European countries on shop prices (europe.json + our KZP group files).
// The fair headline compares the SAME chains in both countries: Lidl and Kaufland sell in Bulgaria and
// in Croatia (in Serbia and Romania we have Lidl only), so "the lowest price at Lidl or Kaufland" means the same thing on both
// sides.
import type { ChainPrices, EuropeCountry, EuropeFile, EuropeOffer, GroupFile, Offer } from "./types";

/** Chains that sell in Bulgaria and abroad; compared like for like. */
export const SHARED_CHAINS = ["lidl", "kaufland"] as const;

/** Display order of the countries, and the colour of each (validated against the Bulgarian green #166534
 * and each other: Croatia blue, Serbia magenta, Romania orange; dataviz validator over all pairs: worst CVD
 * ΔE 13.2, worst normal-vision ΔE 23.4, all ≥ 3:1 on white). */
export const COUNTRY_ORDER = ["HR", "RS", "RO"];
export const COUNTRY_COLOR: Record<string, string> = { HR: "#257de0", RS: "#c0399a", RO: "#d9730d" };

/** A country whose list holds one price for every store (Romania: Lidl's national list), not one capital-city store. */
export function isNational(c: { city: string }): boolean {
  return c.city === "цялата страна";
}

/** Where the foreign price is from: "в Загреб", "в Белград"; a national list: the country ("в Румъния"). */
export function placeOf(c: { city: string; name: string }): string {
  return isNational(c) ? inCountry(c) : `в ${c.city}`;
}

const CURRENCIES: Record<string, { many: string; per: string }> = {
  RSD: { many: "динари", per: "динара" },
  RON: { many: "леи", per: "леи" },
};

/** "динари" / "леи" (prices are in …); per: after a number ("1 € = 117,7 динара"). */
export function currencyName(code: string, form: "many" | "per" = "many"): string {
  return CURRENCIES[code]?.[form] ?? code;
}

/** "в Хърватия", "в Сърбия", "в Румъния" — the country names all take "в". */
export function inCountry(c: { name: string }): string {
  return `в ${c.name}`;
}

export function countries(file: EuropeFile | null): EuropeCountry[] {
  const list = file?.countries ?? [];
  return [...list].sort((a, b) => COUNTRY_ORDER.indexOf(a.code) - COUNTRY_ORDER.indexOf(b.code));
}

/** The shared chains this country has data for (Croatia: Lidl and Kaufland; Serbia and Romania: Lidl). */
export function sharedChainsOf(c: EuropeCountry): string[] {
  return SHARED_CHAINS.filter((ch) => c.chains.some((x) => x.chain === ch));
}

export function country(file: EuropeFile | null, code: string): EuropeCountry | null {
  return file?.countries.find((c) => c.code === code) ?? null;
}

/** A chain's cheapest offer in Bulgaria (all its stores), fresh data only. */
export function bgChainBest(group: GroupFile | null, chain: string): { chain: ChainPrices; offer: Offer } | null {
  const c = group?.national?.chains.find((x) => x.chain === chain && !x.stale);
  if (!c || c.offers.length === 0) return null;
  const offer = c.offers.reduce((a, b) => (b.unit_price < a.unit_price ? b : a));
  return { chain: c, offer };
}

export function abroadOffer(c: EuropeCountry | null, slug: string, chain: string): EuropeOffer | null {
  return c?.groups[slug]?.offers.find((o) => o.chain === chain) ?? null;
}

export interface SameChainCompare {
  slug: string;
  bg: number;
  abroad: number;
  /** abroad / bg − 1: > 0 means Bulgaria is cheaper */
  diff: number;
  bgChain: string;
  abroadChain: string;
}

/** Lowest price at Lidl or Kaufland in Bulgaria vs the same in the other country. */
export function sameChainCompare(group: GroupFile | null, c: EuropeCountry | null, slug: string): SameChainCompare | null {
  let bg: { v: number; chain: string } | null = null;
  let ab: { v: number; chain: string } | null = null;
  // only the chains both countries have: with Lidl alone in Serbia, Kaufland's Bulgarian price must not count
  for (const ch of c ? sharedChainsOf(c) : []) {
    const b = bgChainBest(group, ch);
    if (b && (!bg || b.chain.min_unit_price < bg.v)) bg = { v: b.chain.min_unit_price, chain: ch };
    const a = abroadOffer(c, slug, ch);
    if (a && (!ab || a.unit_price < ab.v)) ab = { v: a.unit_price, chain: ch };
  }
  if (!bg || !ab) return null;
  return { slug, bg: bg.v, abroad: ab.v, diff: ab.v / bg.v - 1, bgChain: bg.chain, abroadChain: ab.chain };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const hi = s[m] as number;
  return s.length % 2 ? hi : ((s[m - 1] as number) + hi) / 2;
}

/** "+25 %" / "−10 %" (Bulgarian typography: real minus sign, no-break space before %). */
export function signedPct(diff: number): string {
  const v = Math.round(diff * 100);
  if (v === 0) return "0 %";
  return `${v > 0 ? "+" : "−"}${Math.abs(v)} %`;
}
