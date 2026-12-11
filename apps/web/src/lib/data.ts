// Build-time data access (server components / generateStaticParams only — uses node:fs).
// Reads public/data/ when the daily data job has produced index.json there, otherwise the
// demo fixture in fixtures/data/ (the site then shows a "Демо данни" banner).
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_CITY, NATIONAL_KEY } from "./config";
import { groupInPlace } from "./derive";
import { historyFileName } from "./product";
import { chainWins, type CardGroup } from "./selectors";
import { BIG_CITIES, productImage } from "./sources";
import { CONTRACT_VERSION } from "./types";
import type {
  BasketsFile,
  EuFile,
  EuropeFile,
  ChainEntity,
  CityPrices,
  GroupFile,
  GroupInPlace,
  HistoryFile,
  IndexChain,
  IndexCity,
  IndexGroup,
  PlaceSummary,
  SiteIndex,
} from "./types";

const ROOT = process.cwd();
const REAL_DIR = path.join(ROOT, "public", "data");
const FIXTURE_DIR = path.join(ROOT, "fixtures", "data");

// SITE_DATA_SOURCE=fixture forces the demo fixture even when real data exists (for testing).
const isReal = process.env.SITE_DATA_SOURCE !== "fixture" && fs.existsSync(path.join(REAL_DIR, "index.json"));
const DATA_DIR = isReal ? REAL_DIR : FIXTURE_DIR;

/** true when the build uses the invented demo fixture instead of real KZP data. */
export const IS_DEMO = !isReal;

/** URL prefix from which the browser fetches groups/ and history/ JSON. */
export const CLIENT_DATA_BASE = isReal ? "/data" : "/site-data/demo";

const cache = new Map<string, unknown>();
function readJson<T>(rel: string): T | null {
  if (cache.has(rel)) return cache.get(rel) as T | null;
  const file = path.join(DATA_DIR, rel);
  let value: T | null = null;
  if (fs.existsSync(file)) {
    value = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as T;
  }
  cache.set(rel, value);
  return value;
}

let versionWarned = false;
export function getIndex(): SiteIndex {
  const idx = readJson<SiteIndex>("index.json");
  if (!idx) throw new Error(`index.json not found in ${DATA_DIR}`);
  if (idx.contract_version !== CONTRACT_VERSION && !versionWarned) {
    versionWarned = true;
    console.warn(`[data] contract_version ${idx.contract_version} in ${DATA_DIR}, site expects ${CONTRACT_VERSION}`);
  }
  return idx;
}

/** Cache-busting token for client fetches. */
export function dataVersion(): string {
  return getIndex().generated_at.replace(/[^0-9]/g, "").slice(0, 14);
}

export const isSafeSlug = (s: string) => /^[a-z0-9][a-z0-9-]*$/.test(s);

export function getGroupMeta(slug: string): IndexGroup | undefined {
  return getIndex().groups.find((g) => g.slug === slug);
}

export function getGroup(slug: string): GroupFile | null {
  if (!isSafeSlug(slug)) return null;
  return readJson<GroupFile>(`groups/${slug}.json`);
}

/** History of one group in one area (EKATTE or NATIONAL_KEY); null when the area has no history file. */
export function getHistory(slug: string, area: string): HistoryFile | null {
  if (!isSafeSlug(slug) || !(area === NATIONAL_KEY || /^\d{5}$/.test(area))) return null;
  return readJson<HistoryFile>(`history/${slug}/${historyFileName(area)}.json`);
}

export function getCities(): IndexCity[] {
  return getIndex().cities;
}

/** София if present in the data, otherwise the city with most stores, otherwise national. */
export function defaultCityKey(): string {
  const cities = getCities();
  if (cities.some((c) => c.ekatte === DEFAULT_CITY)) return DEFAULT_CITY;
  return cities[0]?.ekatte ?? NATIONAL_KEY;
}

export function chainNames(): Record<string, string> {
  return Object.fromEntries(getIndex().chains.map((c) => [c.slug, c.name]));
}

export function getChain(slug: string): IndexChain | undefined {
  return getIndex().chains.find((c) => c.slug === slug);
}

export function pricesFor(group: GroupFile, key: string): CityPrices | null {
  return key === NATIONAL_KEY ? group.national : group.cities[key] ?? null;
}

/** Same shape as site-data/cities/{key}.json. */
export function getPlaceSummary(key: string): PlaceSummary {
  const idx = getIndex();
  const groups: Record<string, GroupInPlace> = {};
  for (const g of idx.groups) {
    const file = getGroup(g.slug);
    const prices = file ? pricesFor(file, key) : null;
    if (prices && prices.chains.length) groups[g.slug] = groupInPlace(prices);
  }
  return { key, data_date: idx.data_date, groups };
}

/** Illustration URL for a product group, or null when there is no image file for it. */
export function productImageFor(slug: string): string | null {
  return isSafeSlug(slug) && fs.existsSync(path.join(ROOT, "public", "img", "products", `${slug}.svg`))
    ? productImage(slug)
    : null;
}

/** Card metadata for every group (server side), in index order. */
export function cardGroups(): CardGroup[] {
  return getIndex().groups.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    unit_label: g.unit_label,
    kzp_category: g.kzp_category,
    category_slug: g.category_slug,
    image: productImageFor(g.slug),
  }));
}

/** The big cities that exist in the data, biggest first. */
export function bigCities(): IndexCity[] {
  const byKey = new Map(getCities().map((c) => [c.ekatte, c]));
  return BIG_CITIES.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : []));
}

export function getCityBySlug(slug: string): IndexCity | undefined {
  return getCities().find((c) => c.slug === slug);
}

/** Tiles for the big-city section: each city and its most-often-cheapest chain. */
export function bigCityTiles(): { city: IndexCity; leader: { name: string; wins: number } | null }[] {
  const names = chainNames();
  return bigCities().map((city) => {
    const top = chainWins(getPlaceSummary(city.ekatte))[0];
    return { city, leader: top ? { name: names[top.chain] ?? top.chain, wins: top.wins } : null };
  });
}

/** baskets.json (null in older data / demo builds). */
export function getBaskets(): BasketsFile | null {
  return readJson<BasketsFile>("baskets.json");
}

/** chain slug -> its legal entities (for "Откъде е тази цена?"). */
export function chainEntities(): Record<string, ChainEntity[]> {
  return Object.fromEntries(getIndex().chains.map((c) => [c.slug, c.entities ?? []]));
}

/** eu.json: EU statistics for /zashto (null when the `eu` command has not run yet). */
export function getEu(): EuFile | null {
  return readJson<EuFile>("eu.json");
}

export function getEurope(): EuropeFile | null {
  return readJson<EuropeFile>("europe.json");
}
