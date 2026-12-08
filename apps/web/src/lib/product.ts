// Pure product-page helpers shared by the server page (initial render) and the client view.
import { NATIONAL_KEY } from "./config";
import type { CityPrices, GroupFile, HistoryFile } from "./types";

/** History aligned with `dates`; null = the chain did not report that day. */
export interface HistorySlice {
  dates: string[];
  min: (number | null)[];
  chains: Record<string, (number | null)[]>;
}

export interface PlaceView {
  key: string;
  prices: CityPrices | null;
  /** history for this place restricted to the chains drawn in the chart; null = no history file */
  history: HistorySlice | null;
}

/** Up to this many chains are drawn in the chart (plus the "lowest price" line). */
export const CHART_CHAINS = 4;

/** `history/{slug}/{file}.json`: EKATTE for a city, "national" for the whole country. */
export function historyFileName(area: string): string {
  return area === NATIONAL_KEY ? "national" : area;
}

export function historyPath(slug: string, area: string): string {
  return `history/${slug}/${historyFileName(area)}.json`;
}

/** Chains drawn in the chart: the cheapest ones of the table (fresh chains come first in v2). */
export function chartChains(prices: CityPrices | null): string[] {
  return (prices?.chains ?? []).slice(0, CHART_CHAINS).map((c) => c.chain);
}

export function sliceHistory(h: HistoryFile | null, chains: string[]): HistorySlice | null {
  if (!h || !Array.isArray(h.dates) || h.dates.length === 0) return null;
  const picked: Record<string, (number | null)[]> = {};
  for (const c of chains) {
    const s = h.chains?.[c];
    if (s) picked[c] = s;
  }
  return { dates: h.dates, min: h.min ?? [], chains: picked };
}

export function pricesIn(group: GroupFile | null, key: string): CityPrices | null {
  if (!group) return null;
  return key === NATIONAL_KEY ? group.national : (group.cities[key] ?? null);
}

export function buildPlaceView(group: GroupFile | null, history: HistoryFile | null, key: string): PlaceView {
  const prices = pricesIn(group, key);
  return { key, prices, history: sliceHistory(history, chartChains(prices)) };
}

/** Lowest unit price among FRESH chains (stale chains never set the lowest price); null if none. */
export function bestFreshUnit(prices: CityPrices | null): number | null {
  const c = prices?.chains.find((x) => !x.stale);
  return c ? c.min_unit_price : null;
}
