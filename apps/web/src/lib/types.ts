// Types for the site data contract v2 (docs/site-data-contract.md).
// The data job writes these files to public/data/; the site only reads them.

export type Unit = "kg" | "l" | "pc";

/** The contract version this site is built for. */
export const CONTRACT_VERSION = 2;
export type ContractVersion = typeof CONTRACT_VERSION;

export interface SourceInfo {
  name: string;
  url: string;
}

export interface GroupNationalStats {
  min_unit_price: number | null;
  median_unit_price: number | null;
  chains: number;
  cities: number;
}

export interface IndexGroup {
  slug: string;
  name: string;
  description: string;
  category: string;
  category_slug: string;
  kzp_category: number;
  unit: Unit;
  unit_label: string;
  /** null when no chain has offers in the group; min/median null when only stale chains have */
  national: GroupNationalStats | null;
}

export interface IndexCategory {
  slug: string;
  name: string;
  groups: string[];
}

export interface IndexCity {
  ekatte: string;
  slug: string;
  name: string;
  municipality: string;
  /** oblast name, e.g. "Варна", "София (столица)"; tells apart settlements with the same name */
  region: string;
  chains: number;
  stores: number;
}

export interface IndexChain {
  slug: string;
  name: string;
  data_date: string;
  stale: boolean;
  stores: number;
  cities: number;
}

export interface SiteIndex {
  contract_version: ContractVersion;
  generated_at: string;
  data_date: string;
  source: SourceInfo;
  groups: IndexGroup[];
  categories: IndexCategory[];
  cities: IndexCity[];
  chains: IndexChain[];
}

export interface Offer {
  name: string;
  code: string;
  qty: number;
  qty_label: string;
  price: number;
  /** regular price at the store with the lowest effective price; never null in v2 */
  regular_price: number;
  promo: boolean;
  unit_price: number;
  price_min: number;
  price_max: number;
  stores: number;
}

export interface ChainPrices {
  chain: string;
  data_date: string;
  stale: boolean;
  stores: number;
  min_unit_price: number;
  offers: Offer[];
}

/** v2: computed over FRESH chains only; all-null with chains = 0 when an area has only stale chains. */
export interface PriceSummary {
  min_unit_price: number | null;
  median_unit_price: number | null;
  max_unit_price: number | null;
  chains: number;
  offers: number;
}

export interface CityPrices {
  summary: PriceSummary;
  /** fresh chains by min_unit_price ascending, then stale chains the same way */
  chains: ChainPrices[];
}

export interface GroupFile {
  contract_version: ContractVersion;
  slug: string;
  name: string;
  unit: Unit;
  unit_label: string;
  data_date: string;
  national: CityPrices;
  cities: Record<string, CityPrices>;
}

/** `history/{slug}/{ekatte}.json` or `history/{slug}/national.json` (404 = no history for that area). */
export interface HistoryFile {
  contract_version: ContractVersion;
  slug: string;
  unit: Unit;
  dates: string[];
  /** lowest value of chains that reported that day; null when none */
  min: (number | null)[];
  /** null = the chain did not report that day / had no offer in this area */
  chains: Record<string, (number | null)[]>;
}

// ---------- Derived (built by scripts/prepare-data.mjs and src/lib/derive.ts) ----------

/** Cheapest offer of one chain for one group in one place. */
export interface ChainBest {
  chain: string;
  data_date: string;
  stale: boolean;
  stores: number;
  offer: Pick<Offer, "name" | "qty_label" | "price" | "regular_price" | "promo" | "unit_price">;
}

export interface GroupInPlace {
  summary: PriceSummary;
  /** fresh chains by unit price ascending, then stale chains (same order as the group file) */
  chains: ChainBest[];
}

/** `site-data/cities/{key}.json`: every group's prices for one city (or "bg" = national). */
export interface PlaceSummary {
  key: string;
  data_date: string;
  groups: Record<string, GroupInPlace>;
}
