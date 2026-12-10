// Pure helpers used both on the server (initial render) and in client components (after a city switch).
import { NATIONAL_KEY } from "./config";
import type { ChainBest, PlaceSummary, PriceSummary } from "./types";

export interface GroupLite {
  slug: string;
  name: string;
  description: string;
  unit_label: string;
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

// ---------- product cards ----------

/** What a product card needs about its group (no prices). */
export interface CardGroup {
  slug: string;
  name: string;
  description: string;
  unit_label: string;
  kzp_category: number;
  category_slug: string;
  /** illustration URL, null when the group has no image */
  image: string | null;
}

export interface CardPrices {
  /** up to `n` chains: fresh chains by unit price; stale ones only when no chain is fresh */
  top: ChainBest[];
  /** chains with prices in the place (fresh + stale) */
  chains: number;
  allStale: boolean;
}
export type CardMap = Record<string, CardPrices | null>;

export function topChainsBySlug(summary: PlaceSummary, slugs: string[], n = 3): CardMap {
  const out: CardMap = {};
  for (const slug of slugs) {
    const g = summary.groups[slug];
    if (!g || g.chains.length === 0) {
      out[slug] = null;
      continue;
    }
    const fresh = g.chains.filter((c) => !c.stale);
    const allStale = fresh.length === 0;
    out[slug] = { top: (allStale ? g.chains : fresh).slice(0, n), chains: g.chains.length, allStale };
  }
  return out;
}

export interface ChainWins {
  chain: string;
  /** groups in which the chain has the lowest unit price among fresh chains (ties count for all) */
  wins: number;
  /** groups in which the chain has a fresh price */
  groups: number;
}

/** How often each fresh chain is the cheapest in a place, most wins first. */
export function chainWins(summary: PlaceSummary): ChainWins[] {
  const acc = new Map<string, ChainWins>();
  for (const g of Object.values(summary.groups)) {
    const fresh = g.chains.filter((c) => !c.stale);
    if (fresh.length === 0) continue;
    const min = Math.min(...fresh.map((c) => c.offer.unit_price));
    for (const c of fresh) {
      const w = acc.get(c.chain) ?? { chain: c.chain, wins: 0, groups: 0 };
      w.groups++;
      if (c.offer.unit_price <= min) w.wins++;
      acc.set(c.chain, w);
    }
  }
  return [...acc.values()].sort((a, b) => b.wins - a.wins || b.groups - a.groups || a.chain.localeCompare(b.chain));
}
