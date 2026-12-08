// Derivations shared by the server pages. scripts/prepare-data.mjs contains the same logic
// (plain JS, it runs before `next build`) to write public/site-data/cities/{key}.json for the client.
// Keep both in sync.
import type { ChainBest, CityPrices, GroupInPlace } from "./types";

export function groupInPlace(prices: CityPrices): GroupInPlace {
  const chains: ChainBest[] = [];
  for (const c of prices.chains) {
    const o = c.offers[0];
    if (!o) continue;
    chains.push({
      chain: c.chain,
      data_date: c.data_date,
      stale: c.stale,
      stores: c.stores,
      offer: {
        name: o.name,
        qty_label: o.qty_label,
        price: o.price,
        regular_price: o.regular_price,
        promo: o.promo,
        unit_price: o.unit_price,
      },
    });
  }
  // v2: fresh chains first (only they can be the lowest price), then stale ones
  chains.sort(
    (a, b) => Number(a.stale) - Number(b.stale) || a.offer.unit_price - b.offer.unit_price || a.chain.localeCompare(b.chain),
  );
  return { summary: prices.summary, chains };
}
