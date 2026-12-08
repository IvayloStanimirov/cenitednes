#!/usr/bin/env node
// Runs before `next build` / `next dev` (npm pre-scripts).
//
// 1. Chooses the data source: public/data/ if the daily data job has written index.json there,
//    otherwise the demo fixture in fixtures/data/.
// 2. Writes public/site-data/ (git-ignored, recreated every run):
//    - cities/{ekatte}.json and cities/bg.json: every group's cheapest offer per chain for one
//      city (or the whole country). The home, category and store pages fetch these when the
//      visitor switches city, instead of downloading all group files.
//    - demo/ (fixture builds only): a copy of the fixture groups/ and history/ so that the
//      product page can fetch other cities exactly like it fetches /data/ in a real build.
// It never writes to public/data/ (owned by the data job).
//
// Keep the derivation in sync with src/lib/derive.ts.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REAL = join(ROOT, "public", "data");
const FIXTURE = join(ROOT, "fixtures", "data");
const OUT = join(ROOT, "public", "site-data");
const NATIONAL_KEY = "bg";

// SITE_DATA_SOURCE=fixture forces the demo fixture even when real data exists (for testing).
const isReal = process.env.SITE_DATA_SOURCE !== "fixture" && existsSync(join(REAL, "index.json"));
const SRC = isReal ? REAL : FIXTURE;
const readJson = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));

const index = readJson(join(SRC, "index.json"));
if (index.contract_version !== 2) {
  console.warn(`[prepare-data] WARNING: contract_version ${index.contract_version} (site expects 2)`);
}

function groupInPlace(prices) {
  const chains = [];
  for (const c of prices.chains ?? []) {
    const o = c.offers?.[0];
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

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "cities"), { recursive: true });

const keys = [NATIONAL_KEY, ...index.cities.map((c) => c.ekatte)];
const places = Object.fromEntries(keys.map((k) => [k, { key: k, data_date: index.data_date, groups: {} }]));
let missing = 0;
for (const g of index.groups) {
  const file = join(SRC, "groups", `${g.slug}.json`);
  if (!existsSync(file)) {
    missing++;
    continue;
  }
  const group = readJson(file);
  if (group.national?.chains?.length) places[NATIONAL_KEY].groups[g.slug] = groupInPlace(group.national);
  for (const [ekatte, prices] of Object.entries(group.cities ?? {})) {
    if (places[ekatte] && prices.chains?.length) places[ekatte].groups[g.slug] = groupInPlace(prices);
  }
}
for (const [k, v] of Object.entries(places)) {
  writeFileSync(join(OUT, "cities", `${k}.json`), JSON.stringify(v), "utf8");
}

if (!isReal) {
  cpSync(join(FIXTURE, "groups"), join(OUT, "demo", "groups"), { recursive: true });
  cpSync(join(FIXTURE, "history"), join(OUT, "demo", "history"), { recursive: true });
}

console.log(
  `[prepare-data] source: ${isReal ? "REAL public/data" : "DEMO fixture (fixtures/data)"} · data_date ${index.data_date} · ` +
    `${index.groups.length} groups${missing ? ` (${missing} group files missing)` : ""} · ${keys.length} place summaries written`,
);
