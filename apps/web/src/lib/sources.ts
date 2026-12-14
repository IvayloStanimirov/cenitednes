// Links that let visitors check a price at its source, plus static presentation data (big cities,
// product illustrations). Pure module: safe in server and client components.
import { NATIONAL_KEY } from "./config";

const KZP_COMPARE = "https://kolkostruva.bg/compare";

/**
 * The official KZP comparison („Колко струва“) for one product group in one place: the lowest price of
 * every chain that reported for that settlement. `set` = KZP group number (our kzp_category),
 * `city` = EKATTE without leading zeros (the format kolkostruva.bg uses).
 */
export function kzpCompareUrl(kzpCategory: number, placeKey?: string): string {
  const set = `set=${kzpCategory}`;
  if (!placeKey || placeKey === NATIONAL_KEY || !/^\d{1,5}$/.test(placeKey)) return `${KZP_COMPARE}?${set}`;
  return `${KZP_COMPARE}?city=${Number.parseInt(placeKey, 10)}&${set}`;
}

/** The KZP comparison start page for one settlement (all product groups). */
export function kzpCityUrl(placeKey: string): string {
  if (placeKey === NATIONAL_KEY || !/^\d{1,5}$/.test(placeKey)) return KZP_COMPARE;
  return `${KZP_COMPARE}?city=${Number.parseInt(placeKey, 10)}`;
}

/** Official websites of chains (checked by hand; only chains whose site loads). */
export const CHAIN_WEBSITES: Record<string, string> = {
  lidl: "https://www.lidl.bg/",
  kaufland: "https://www.kaufland.bg/",
  billa: "https://www.billa.bg/",
  fantastico: "https://www.fantastico.bg/",
  "t-market": "https://tmarket.bg/",
  metro: "https://www.metro.bg/",
  ebag: "https://ebag.bg/",
  dm: "https://www.dm-drogeriemarkt.bg/",
};

/** The 10 biggest cities of Bulgaria by population (NSI), as EKATTE codes, biggest first. */
export const BIG_CITIES = [
  "68134", // София
  "56784", // Пловдив
  "10135", // Варна
  "07079", // Бургас
  "63427", // Русе
  "68850", // Стара Загора
  "56722", // Плевен
  "67338", // Сливен
  "72624", // Добрич
  "83510", // Шумен
] as const;

/**
 * Product-group illustration (Microsoft Fluent Emoji, MIT licence — see public/img/products/LICENSE.txt).
 * Illustrations only: they do not show the actual article or brand.
 */
/** Product groups offered as one-tap shortcuts (home page, shopping list); missing ones are skipped. */
export const POPULAR_GROUPS = ["prasno-mlyako", "byal-hlyab", "yaytsa-m", "olio", "sirene-nasipno", "krave-maslo", "pileshko-file", "banani", "domati"];

export function productImage(slug: string): string {
  return `/img/products/${slug}.svg`;
}

/** The daily KZP open-data archive that contains a chain's file for `date` (kept by KZP for 14 days). */
export function kzpArchiveUrl(date: string): string {
  return `https://kolkostruva.bg/opendata_files/${date}.zip`;
}

/** KZP keeps the last 14 daily archives online. */
export const KZP_ARCHIVE_DAYS = 14;

/** One chain's stores and prices for a product group in one settlement, on kolkostruva.bg. */
export function kzpChainUrl(kzpCategory: number, placeKey: string, account: string): string {
  return `${kzpCompareUrl(kzpCategory, placeKey)}&account=${encodeURIComponent(account)}`;
}
