#!/usr/bin/env node
// Generates the DEMO fixture in fixtures/data/ following docs/site-data-contract.md (v2).
// Deterministic (seeded PRNG): running it twice gives identical files.
// The prices are invented. The site shows a "Демо данни" banner whenever this fixture is used.
//
// Usage: node scripts/generate-fixture.mjs
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "fixtures", "data");

// ---------- deterministic PRNG ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}
const rngFor = (...parts) => mulberry32(hash(parts.join("|")));
const r2 = (n) => Math.round(n * 100) / 100;
const r4 = (n) => Math.round(n * 10000) / 10000;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ---------- reference data ----------
const DATES = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];
const DATA_DATE = DATES[DATES.length - 1];

const CITIES = [
  { ekatte: "68134", slug: "sofia", name: "София", municipality: "SOF46", region: "София (столица)" },
  { ekatte: "56784", slug: "plovdiv", name: "Пловдив", municipality: "PDV22", region: "Пловдив" },
  { ekatte: "10135", slug: "varna", name: "Варна", municipality: "VAR06", region: "Варна" },
  { ekatte: "07079", slug: "burgas", name: "Бургас", municipality: "BGS04", region: "Бургас" },
  { ekatte: "63427", slug: "ruse", name: "Русе", municipality: "RSE27", region: "Русе" },
  { ekatte: "68850", slug: "stara-zagora", name: "Стара Загора", municipality: "SZR31", region: "Стара Загора" },
  // two settlements with the same name (city selector disambiguation); Бяла (Варна) has only a stale chain
  { ekatte: "07598", slug: "byala-var05", name: "Бяла", municipality: "VAR05", region: "Варна" },
  { ekatte: "07603", slug: "byala-rse04", name: "Бяла", municipality: "RSE04", region: "Русе" },
];

// uniform = same price in every store of the chain; upper = uppercase article names (as some chains send them)
const CHAINS = [
  { slug: "lidl", name: "Lidl", uniform: true, level: 0.93 },
  { slug: "kaufland", name: "Kaufland", uniform: true, level: 0.97 },
  { slug: "billa", name: "BILLA", uniform: true, level: 1.08, lastDate: "2026-12-04" },
  { slug: "fantastico", name: "Фантастико", uniform: false, level: 1.06, upper: true },
  { slug: "minimart", name: "Минимарт", uniform: false, level: 0.95 },
  { slug: "metro", name: "METRO", uniform: true, level: 0.98, upper: true },
  { slug: "t-market", name: "T Market", uniform: false, level: 1.1 },
  { slug: "kome-sva", name: "Коме СВА", uniform: false, level: 1.02 },
];

// stores per chain per city (absent = chain not present in that city)
const PRESENCE = {
  "68134": { lidl: 30, kaufland: 21, billa: 40, fantastico: 38, minimart: 104, metro: 4, "t-market": 25, "kome-sva": 18 },
  "56784": { lidl: 12, kaufland: 8, billa: 10, metro: 1, "t-market": 9, minimart: 6 },
  "10135": { lidl: 11, kaufland: 7, billa: 9, metro: 1, "t-market": 6 },
  "07079": { lidl: 8, kaufland: 5, billa: 6, metro: 1, "kome-sva": 2 },
  "63427": { lidl: 5, kaufland: 3, billa: 4, "t-market": 3 },
  "68850": { lidl: 4, kaufland: 3, billa: 3, metro: 1 },
  "07598": { billa: 1 },
  "07603": { lidl: 1, billa: 1 },
};

const CATEGORIES = [
  { slug: "mlechni-produkti", name: "Млечни продукти" },
  { slug: "hlyab-i-testeni-izdeliya", name: "Хляб и тестени изделия" },
  { slug: "yaytsa", name: "Яйца" },
  { slug: "osnovni-hrani", name: "Основни храни" },
  { slug: "plodove", name: "Плодове" },
  { slug: "zelenchutsi", name: "Зеленчуци" },
];

const UNIT_LABEL = { kg: "кг", l: "л", pc: "бр." };

// articles: [name, qty, qty_label, base pack price]
const GROUPS = [
  {
    slug: "prasno-mlyako", name: "Прясно мляко", description: "Прясно мляко 2–3,6 %, 1 л",
    category_slug: "mlechni-produkti", kzp_category: 6, unit: "l",
    articles: [
      ["Прясно мляко Верея 3% 1 л", 1, "1 л", 1.49],
      ["Прясно мляко Олимпус 3,5% 1 л", 1, "1 л", 1.69],
      ["Прясно мляко Pilos 3,5% 1 л", 1, "1 л", 1.15],
      ["Прясно Мляко Грош Uht 3.2% 1 Л.", 1, "1 л", 1.09],
      ["Мляко прясно Маджаров 3% 1 л", 1, "1 л", 1.79],
      ["Прясно мляко Боженци 3,6% 1 л", 1, "1 л", 1.99],
    ],
  },
  {
    slug: "kiselo-mlyako", name: "Кисело мляко", description: "Кисело мляко 2–3,6 % в кофичка 370–500 г",
    category_slug: "mlechni-produkti", kzp_category: 7, unit: "kg",
    articles: [
      ["Кисело мляко Верея 3,6% 400 г", 0.4, "400 г", 1.09],
      ["Кисело мляко Елена 3% 400 г", 0.4, "400 г", 0.99],
      ["Кисело мляко Pilos 3,6% 500 г", 0.5, "500 г", 0.95],
      ["Кисело мляко Danone Активиа 2% 370 г", 0.37, "370 г", 1.29],
      ["Кисело мляко Бор Чвор 3,6% 400 г", 0.4, "400 г", 1.19],
    ],
  },
  {
    slug: "byal-hlyab", name: "Бял хляб", description: "Бял хляб от 500 г до 1 кг",
    category_slug: "hlyab-i-testeni-izdeliya", kzp_category: 1, unit: "kg",
    articles: [
      ["Хляб бял нарязан 650 г", 0.65, "650 г", 1.19],
      ["Хляб Симид бял 500 г", 0.5, "500 г", 1.05],
      ["Хляб бял Енергия 800 г", 0.8, "800 г", 1.45],
      ["Хляб Стара Загора бял 1 кг", 1, "1 кг", 1.79],
    ],
  },
  {
    slug: "yaytsa-m", name: "Яйца размер M", description: "Яйца M, 6–10 бр., подово отглеждане",
    category_slug: "yaytsa", kzp_category: 31, unit: "pc",
    articles: [
      ["Яйца М 10 бр. подово отглеждане", 10, "10 бр.", 2.89],
      ["Яйца Свежест M 6 бр.", 6, "6 бр.", 1.89],
      ["Яйца Ферма Здраве М 10 бр.", 10, "10 бр.", 3.19],
      ["Яйца кокоши M 10 бр. кутия", 10, "10 бр.", 2.59],
    ],
  },
  {
    slug: "byala-zahar", name: "Бяла захар", description: "Бяла захар 1 кг",
    category_slug: "osnovni-hrani", kzp_category: 38, unit: "kg",
    articles: [
      ["Захар бяла кристална 1 кг", 1, "1 кг", 0.89],
      ["Захар Захарни заводи 1 кг", 1, "1 кг", 1.09],
      ["Бяла захар Belbake 1 кг", 1, "1 кг", 0.69],
      ["Захар бяла Аро 1 кг", 1, "1 кг", 0.95],
    ],
  },
  {
    slug: "olio", name: "Олио слънчогледово", description: "Олио слънчогледово 1 л",
    category_slug: "osnovni-hrani", kzp_category: 42, unit: "l",
    articles: [
      ["Олио слънчогледово Бисер 1 л", 1, "1 л", 1.69],
      ["Олио Деня 1 л", 1, "1 л", 1.79],
      ["Слънчогледово олио Злато 1 л", 1, "1 л", 1.55],
      ["Олио слънчогледово Kaliakra 1 л", 1, "1 л", 1.89],
    ],
  },
  {
    slug: "domati", name: "Домати", description: "Домати червени, насипни, 1 кг",
    category_slug: "zelenchutsi", kzp_category: 54, unit: "kg",
    articles: [
      ["Домати червени насипни кг", 1, "1 кг", 2.99],
      ["Домати розови кг", 1, "1 кг", 3.79],
      ["Домати чери 250 г", 0.25, "250 г", 1.29],
    ],
  },
  {
    slug: "banani", name: "Банани", description: "Банани, 1 кг",
    category_slug: "plodove", kzp_category: 52, unit: "kg",
    articles: [
      ["Банани кг", 1, "1 кг", 1.89],
      ["Банани Chiquita кг", 1, "1 кг", 2.39],
      ["Банани био 1 кг", 1, "1 кг", 2.99],
    ],
  },
];

const chainBySlug = Object.fromEntries(CHAINS.map((c) => [c.slug, c]));

// ---------- price model ----------
// Returns the store prices of one article of one chain in one city on one day.
function storePrices(chain, group, article, artIdx, ekatte, stores, dayIdx) {
  const rng = rngFor("price", chain.slug, group.slug, artIdx, ekatte);
  const base = article[3] * chain.level * (0.92 + rng() * 0.16);
  // a little drift over the four days
  const drift = 1 + (dayIdx - 3) * (rngFor("drift", chain.slug, group.slug, artIdx)() - 0.5) * 0.04;
  const regular = r2(base * drift);
  // promo on some articles from day 2 on
  const promoRoll = rngFor("promo", chain.slug, group.slug, artIdx, ekatte)();
  const promo = promoRoll < 0.2 && dayIdx >= 1 ? r2(regular * 0.82) : null;
  const n = Math.max(1, Math.round(stores * (0.55 + rng() * 0.45)));
  const prices = [];
  for (let s = 0; s < n; s++) {
    const spread = chain.uniform ? 0 : rngFor("store", chain.slug, group.slug, artIdx, ekatte, s)() * 0.45;
    const reg = r2(regular * (1 + spread));
    const pr = promo !== null && s % 3 !== 2 ? r2(promo * (1 + spread)) : null;
    prices.push({ regular: reg, promo: pr, effective: pr ?? reg });
  }
  return prices;
}

function articlesOf(chain, group) {
  const rng = rngFor("assort", chain.slug, group.slug);
  const picked = group.articles
    .map((a, i) => ({ a, i }))
    .filter(() => rng() < 0.8);
  const list = picked.length >= 2 ? picked : group.articles.map((a, i) => ({ a, i }));
  return list;
}

function carries(chain, group) {
  // a few chains do not carry fresh produce or eggs in the fixture
  if (chain.slug === "metro" && group.slug === "banani") return false;
  if (chain.slug === "kome-sva" && group.slug === "domati") return false;
  return true;
}

function code(chain, group, artIdx) {
  return String(100000000 + (hash(`${chain.slug}|${group.slug}|${artIdx}`) % 899999999));
}

// Builds the chain entries for one city on one day (dayIdx), or null if the chain has no data that day.
function cityChainEntries(group, ekatte, dayIdx) {
  const entries = [];
  for (const [chainSlug, stores] of Object.entries(PRESENCE[ekatte])) {
    const chain = chainBySlug[chainSlug];
    if (!carries(chain, group)) continue;
    const lastIdx = chain.lastDate ? DATES.indexOf(chain.lastDate) : dayIdx;
    const useIdx = Math.min(dayIdx, lastIdx);
    const offers = [];
    let chainStores = 0;
    for (const { a, i } of articlesOf(chain, group)) {
      const prices = storePrices(chain, group, a, i, ekatte, stores, useIdx);
      chainStores = Math.max(chainStores, prices.length);
      const best = prices.reduce((m, p) => (p.effective < m.effective ? p : m));
      const effs = prices.map((p) => p.effective);
      const name = chain.upper ? a[0].toUpperCase() : a[0];
      offers.push({
        name,
        code: code(chain, group, i),
        qty: a[1],
        qty_label: a[2],
        price: r4(best.effective),
        regular_price: r4(best.regular),
        promo: best.promo !== null,
        unit_price: r4(best.effective / a[1]),
        price_min: r4(Math.min(...effs)),
        price_max: r4(Math.max(...effs)),
        stores: prices.length,
        _allUnit: effs.map((e) => e / a[1]),
      });
    }
    offers.sort((x, y) => x.unit_price - y.unit_price);
    entries.push({
      chain: chain.slug,
      data_date: DATES[useIdx],
      stale: useIdx < DATES.length - 1,
      reportedToday: lastIdx >= dayIdx,
      stores: chainStores,
      min_unit_price: offers[0].unit_price,
      offers,
    });
  }
  entries.sort(byFreshThenPrice);
  return entries;
}

function byFreshThenPrice(x, y) {
  return Number(x.stale) - Number(y.stale) || x.min_unit_price - y.min_unit_price;
}

// v2: summaries use only fresh chains (data_date == file date)
function summarise(allEntries) {
  const entries = allEntries.filter((e) => !e.stale);
  if (!entries.length) {
    return { min_unit_price: null, median_unit_price: null, max_unit_price: null, chains: 0, offers: 0 };
  }
  const all = entries.flatMap((e) => e.offers.flatMap((o) => o._allUnit.map((u) => r4(u))));
  return {
    min_unit_price: r4(Math.min(...all)),
    median_unit_price: r4(median(all)),
    max_unit_price: r4(Math.max(...all)),
    chains: entries.length,
    offers: entries.reduce((n, e) => n + e.offers.length, 0),
  };
}

function publicEntry(entries) {
  return {
    summary: summarise(entries),
    chains: entries.map((e) => ({
      chain: e.chain,
      data_date: e.data_date,
      stale: e.stale,
      stores: e.stores,
      min_unit_price: e.min_unit_price,
      offers: e.offers.slice(0, 3).map((o) => {
        const copy = { ...o };
        delete copy._allUnit;
        return copy;
      }),
    })),
  };
}

// national = merge every city, per chain, per article code
function nationalEntries(group, dayIdx) {
  const byChain = new Map();
  for (const city of CITIES) {
    for (const e of cityChainEntries(group, city.ekatte, dayIdx)) {
      const cur = byChain.get(e.chain) ?? { ...e, stores: 0, offers: new Map() };
      cur.stores += e.stores;
      for (const o of e.offers) {
        const prev = cur.offers.get(o.code);
        if (!prev) cur.offers.set(o.code, { ...o, _allUnit: [...o._allUnit] });
        else {
          if (o.price < prev.price) Object.assign(prev, { price: o.price, regular_price: o.regular_price, promo: o.promo, unit_price: o.unit_price });
          prev.price_min = Math.min(prev.price_min, o.price_min);
          prev.price_max = Math.max(prev.price_max, o.price_max);
          prev.stores += o.stores;
          prev._allUnit.push(...o._allUnit);
        }
      }
      byChain.set(e.chain, cur);
    }
  }
  const entries = [...byChain.values()].map((e) => {
    const offers = [...e.offers.values()].sort((x, y) => x.unit_price - y.unit_price);
    return { ...e, offers, min_unit_price: offers[0].unit_price };
  });
  entries.sort(byFreshThenPrice);
  return entries;
}

// ---------- write ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "groups"), { recursive: true });
mkdirSync(join(OUT, "history"), { recursive: true });
const write = (rel, obj) => writeFileSync(join(OUT, rel), JSON.stringify(obj, null, 2) + "\n", "utf8");

const indexGroups = [];
const lastDay = DATES.length - 1;

for (const group of GROUPS) {
  const cities = {};
  for (const city of CITIES) {
    const entries = cityChainEntries(group, city.ekatte, lastDay);
    if (entries.length) cities[city.ekatte] = publicEntry(entries);
  }
  const national = publicEntry(nationalEntries(group, lastDay));
  write(`groups/${group.slug}.json`, {
    contract_version: 2,
    slug: group.slug,
    name: group.name,
    unit: group.unit,
    unit_label: UNIT_LABEL[group.unit],
    data_date: DATA_DATE,
    national,
    cities,
  });

  // history: cheapest unit price per chain per day; null when the chain did not report that day
  const hist = (entriesForDay) => {
    const chains = {};
    const min = [];
    DATES.forEach((_, d) => {
      const reported = entriesForDay(d).filter((e) => e.reportedToday);
      min.push(reported.length ? r4(Math.min(...reported.map((e) => e.min_unit_price))) : null);
    });
    const allChains = new Set(DATES.flatMap((_, d) => entriesForDay(d).map((e) => e.chain)));
    for (const c of allChains) {
      chains[c] = DATES.map((_, d) => {
        const e = entriesForDay(d).find((x) => x.chain === c && x.reportedToday);
        return e ? e.min_unit_price : null;
      });
    }
    return { min, chains };
  };
  // v2: one history file per group and area; an area without offers gets no file
  mkdirSync(join(OUT, "history", group.slug), { recursive: true });
  const writeHist = (area, h) =>
    write(`history/${group.slug}/${area}.json`, { contract_version: 2, slug: group.slug, unit: group.unit, dates: DATES, ...h });
  for (const city of CITIES) {
    const h = hist((d) => cityChainEntries(group, city.ekatte, d));
    if (!Object.keys(h.chains).length) continue;
    // simulate one missed day for T Market in Sofia (a gap in the chart)
    if (city.ekatte === "68134" && h.chains["t-market"]) h.chains["t-market"][1] = null;
    writeHist(city.ekatte, h);
  }
  writeHist("national", hist((d) => nationalEntries(group, d)));

  const cat = CATEGORIES.find((c) => c.slug === group.category_slug);
  indexGroups.push({
    slug: group.slug,
    name: group.name,
    description: group.description,
    category: cat.name,
    category_slug: cat.slug,
    kzp_category: group.kzp_category,
    unit: group.unit,
    unit_label: UNIT_LABEL[group.unit],
    national: {
      min_unit_price: national.summary.min_unit_price,
      median_unit_price: national.summary.median_unit_price,
      chains: national.summary.chains,
      cities: Object.keys(cities).length,
    },
  });
}

const indexCities = CITIES.map((c) => ({
  ...c,
  chains: Object.keys(PRESENCE[c.ekatte]).length,
  stores: Object.values(PRESENCE[c.ekatte]).reduce((a, b) => a + b, 0),
})).sort((a, b) => b.stores - a.stores);

const indexChains = CHAINS.map((c) => {
  const cityList = CITIES.filter((city) => PRESENCE[city.ekatte][c.slug]);
  const d = c.lastDate ?? DATA_DATE;
  return {
    slug: c.slug,
    name: c.name,
    data_date: d,
    stale: d !== DATA_DATE,
    stores: cityList.reduce((n, city) => n + PRESENCE[city.ekatte][c.slug], 0),
    cities: cityList.length,
  };
});

write("index.json", {
  contract_version: 2,
  generated_at: "2026-12-08T13:35:12+02:00",
  data_date: DATA_DATE,
  source: { name: "КЗП — „Колко струва“ (отворени данни)", url: "https://kolkostruva.bg/opendata" },
  groups: indexGroups,
  categories: CATEGORIES.map((c) => ({ ...c, groups: GROUPS.filter((g) => g.category_slug === c.slug).map((g) => g.slug) })),
  cities: indexCities,
  chains: indexChains,
});

console.log(`fixture written to ${OUT}: ${GROUPS.length} groups, ${CITIES.length} cities, ${CHAINS.length} chains, ${DATES.length} dates`);
