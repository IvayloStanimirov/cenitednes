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

/** A legal entity whose KZP file belongs to a chain. */
export interface ChainEntity {
  eik: string;
  /** as in the KZP file name and on kolkostruva.bg, e.g. "КОМЕ СВА (КОМЕ ООД)" */
  name: string;
  /** file name inside the daily KZP archive */
  file: string;
  /** id of the entity on kolkostruva.bg/compare (&account=), when known */
  kzp_account: string | null;
}

export interface IndexChain {
  slug: string;
  name: string;
  data_date: string;
  stale: boolean;
  stores: number;
  cities: number;
  /** v2.1 (optional in older data) */
  entities?: ChainEntity[];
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

/** Where an offer's lowest price comes from: one row of the KZP file. */
export interface OfferSource {
  eik: string;
  /** the store as written in the KZP file (field „Търговски обект“) */
  store: string;
  /** EKATTE of that store */
  ekatte: string;
  /** line number in the entity's CSV file (header = line 1) */
  line: number;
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
  /** v2.1 (optional in older data) */
  source?: OfferSource;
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

// ---------- baskets.json (v2.1) ----------

export interface BasketDef {
  slug: string;
  name: string;
  description: string;
  groups: string[];
}

export interface BasketOurs {
  chain: string;
  name: string;
  code: string;
  qty_label: string;
  price: number;
  promo: boolean;
  unit_price: number;
  source: OfferSource;
}

export interface BasketKzp {
  /** entity name as on kolkostruva.bg */
  name: string;
  chain: string | null;
  eik: string | null;
  account: string;
  price: number;
  promo: boolean | null;
}

export type BasketStatus = "same" | "kzp_lower" | "ours_lower" | "no_kzp" | "no_ours";

export interface BasketItem {
  group: string;
  name: string;
  unit_label: string;
  kzp_category: number;
  ours: BasketOurs | null;
  kzp: BasketKzp | null;
  status: BasketStatus;
}

export interface BasketChainTotal {
  chain: string;
  total: number;
  items: number;
  complete: boolean;
}

export interface BasketResult {
  items: BasketItem[];
  ours_total: number;
  ours_items: number;
  compared_items: number;
  compared_ours_total: number;
  compared_kzp_total: number;
  same_items: number;
  chains: BasketChainTotal[];
}

export interface BasketCity {
  kzp: { fetched_at: string; column: "today" | "yesterday"; chain_prices_compared: number; chain_prices_matched: number } | null;
  baskets: Record<string, BasketResult>;
}

export interface BasketsFile {
  contract_version: ContractVersion;
  generated_at: string;
  data_date: string;
  baskets: BasketDef[];
  cities: Record<string, BasketCity>;
}

// ---------------------------------------------------------------- eu.json (/zashto)
/** country code -> [["YYYY-MM", value], ...] oldest first */
export type EuSeries = Record<string, [string, number][]>;

export interface EuCountry {
  code: string;
  name: string;
}

export interface EuHicpItem {
  code: string;
  name: string;
  groups: string[];
  /** HICP index, 2015 = 100 */
  series: EuSeries;
}

export interface EuPliCategory {
  code: string;
  name: string;
  /** price level, EU27 = 100 */
  values: Record<string, number>;
  previous: Record<string, number>;
}

export interface EuFarmItem {
  key: string;
  name: string;
  stage: string;
  groups: string[];
  note: string;
  unit_label: string;
  /** EUR per kg, monthly average */
  series: EuSeries;
}

export interface EuSupplyStage {
  stage: string;
  name: string;
  series: EuSeries;
}

export interface EuSupplyItem {
  key: string;
  name: string;
  groups: string[];
  stages: EuSupplyStage[];
}

export interface EuFile {
  contract_version: ContractVersion;
  generated_at: string;
  countries: EuCountry[];
  sources: { name: string; url: string }[];
  hicp: { source: string; base: string; last_period: string; items: EuHicpItem[] } | null;
  pli: { source: string; year: string; previous_year: string | null; categories: EuPliCategory[] } | null;
  farm: EuFarmItem[];
  supply_chain: EuSupplyItem[];
}

// europe.json — shop prices of our groups abroad (docs/site-data-contract.md)
export interface EuropeOffer {
  chain: string;
  name: string;
  brand: string | null;
  ean: string | null;
  price: number;
  regular_price: number;
  promo: boolean;
  /** in the group's unit: kg, l or pieces */
  qty: number;
  unit_price: number;
  /** matching articles of this chain (the cheapest is shown) */
  matches: number;
}

export interface EuropeGroup {
  unit: Unit;
  offers: EuropeOffer[];
  min_unit_price: number;
  median_unit_price: number;
  /** what the foreign product is when it differs from ours, e.g. "гауда / едам" */
  note?: string;
}

export interface EuropeChain {
  chain: string;
  name: string;
  store: string;
  /** the official price list file: the proof link */
  url: string;
  date: string;
  articles: number;
}

export interface EuropeCountry {
  code: string;
  name: string;
  city: string;
  source: SourceInfo;
  method: string;
  date: string | null;
  /** countries without the euro: prices are already converted at this official rate */
  currency?: { code: string; per_eur: number; date: string; source: string };
  chains: EuropeChain[];
  groups: Record<string, EuropeGroup>;
}

export interface EuropeFile {
  generated_at: string;
  countries: EuropeCountry[];
}
