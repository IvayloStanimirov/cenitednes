// Pure helpers used both on the server (initial render) and in client components (after a city switch).
import { NATIONAL_KEY } from "./config";
import type { ChainBest, PlaceSummary, PriceSummary } from "./types";

export interface GroupLite {
  slug: string;
  name: string;
  description: string;
  unit_label: string;
}

export interface CheapRow {
  unit_price: number;
  chain: string;
  stale: boolean;
  data_date: string;
  name: string;
  qty_label: string;
  price: number;
  promo: boolean;
  chains: number;
}

export type CheapMap = Record<string, CheapRow | null>;

export function cheapestBySlug(summary: PlaceSummary, slugs: string[]): CheapMap {
  const out: CheapMap = {};
  for (const slug of slugs) {
    const g = summary.groups[slug];
    const best = g?.chains[0];
    out[slug] = best
      ? {
          unit_price: best.offer.unit_price,
          chain: best.chain,
          stale: best.stale,
          data_date: best.data_date,
          name: best.offer.name,
          qty_label: best.offer.qty_label,
          price: best.offer.price,
          promo: best.offer.promo,
          chains: g.chains.length,
        }
      : null;
  }
  return out;
}

export interface ChainGroupRow {
  best: ChainBest;
  /** cheapest unit price of any FRESH chain in the same place; null when every chain there is stale */
  placeMin: number | null;
  placeSummary: PriceSummary;
  isCheapest: boolean;
  rank: number;
  chainsInPlace: number;
}
export type ChainGroupMap = Record<string, ChainGroupRow | null>;

/** One chain's cheapest offer per group in one place, with the place's minimum for comparison. */
export function chainRows(summary: PlaceSummary, chain: string, slugs: string[]): ChainGroupMap {
  const out: ChainGroupMap = {};
  for (const slug of slugs) {
    const g = summary.groups[slug];
    const idx = g ? g.chains.findIndex((c) => c.chain === chain) : -1;
    const best = idx >= 0 ? g!.chains[idx] : undefined;
    const firstFresh = g?.chains.find((c) => !c.stale);
    const placeMin = firstFresh ? firstFresh.offer.unit_price : null;
    out[slug] = best
      ? {
            best,
            placeMin,
            placeSummary: g!.summary,
            // stale chains never count as the cheapest
            isCheapest: !best.stale && placeMin !== null && best.offer.unit_price <= placeMin,
            rank: idx + 1,
            chainsInPlace: g!.chains.length,
          }
        : null;
  }
  return out;
}

export function placeLabel(key: string, name: string) {
  return key === NATIONAL_KEY ? "цяла България" : name;
}
