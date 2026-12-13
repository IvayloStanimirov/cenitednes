# Site data contract (v2)

The interface between the daily data job (`services/ingestion`, command `site`) and the static website (`apps/web`).
The data job **writes** these files to `apps/web/public/data/`; the website only **reads** them.
Change this contract only by agreement: bump `contract_version` and update both sides.

General rules
- UTF-8 JSON, no BOM, no NaN. Money and unit prices are numbers in **EUR**, rounded to 4 decimals (the UI formats them as `1,29 €`).
- Dates are ISO `YYYY-MM-DD` (Europe/Sofia business day the price applies to = KZP archive date). Timestamps are ISO 8601 with offset.
- `null` means "no data", never zero. Missing chains/cities are absent keys, not empty objects.
- Effective price = promo price if present, else regular price. All "min/max/median" use the effective price.
- Unit price = effective price ÷ pack quantity in the group's unit (`kg`, `l` or `pc`). Offers whose unit cannot be determined are excluded.
- A chain's data can be older than `data_date` (the chain did not report that day). Its own `data_date` is then older and `stale: true`. Data older than 7 days is dropped.
- **Stale chains never set the lowest price.** Every `summary` (min/median/max, `chains`, `offers`), `index.groups[].national` and history `min` use only chains whose `data_date` equals the file's `data_date`. Stale chains are still listed in `chains`, after all fresh chains.
- All files of one run are published together (the directory is swapped as a whole), so `index.json`, `groups/` and `history/` always share the same `data_date`.

Changes from v1: history is split into one file per group and area (`history/{slug}/{ekatte}.json`, `history/{slug}/national.json`); summaries exclude stale chains; `index.cities[].region` added; `regular_price` is documented as never null.

## `index.json`

```json
{
  "contract_version": 2,
  "generated_at": "2026-12-08T13:35:12+02:00",
  "data_date": "2026-12-07",
  "source": { "name": "КЗП — „Колко струва“ (отворени данни)", "url": "https://kolkostruva.bg/opendata" },
  "groups": [
    {
      "slug": "prasno-mlyako",
      "name": "Прясно мляко",
      "description": "Прясно мляко 2–3,6 %, 1 л",
      "category": "Млечни продукти",
      "category_slug": "mlechni-produkti",
      "kzp_category": 6,
      "unit": "l",
      "unit_label": "л",
      "national": { "min_unit_price": 1.01, "median_unit_price": 1.39, "chains": 18, "cities": 121 }
    }
  ],
  "categories": [ { "slug": "mlechni-produkti", "name": "Млечни продукти", "groups": ["prasno-mlyako", "kiselo-mlyako"] } ],
  "cities": [
    { "ekatte": "68134", "slug": "sofia", "name": "София", "municipality": "SOF46", "region": "София (столица)", "chains": 24, "stores": 706 }
  ],
  "chains": [
    { "slug": "lidl", "name": "Lidl", "data_date": "2026-12-07", "stale": false, "stores": 149, "cities": 63,
      "entities": [ { "eik": "131071587", "name": "Лидл България", "file": "Лидл България_131071587.csv", "kzp_account": "2" } ] }
  ]
}
```

`cities` is sorted by number of stores (desc); only cities with at least one tracked offer are listed. `region` is the oblast name (from the first 3 letters of the EKATTE municipality code: `SOF` = "София (столица)", `SFO` = "София (област)", `RSE` = "Русе", ...), to tell settlements with the same name apart. `chains` lists every chain that has tracked offers within the last 7 days. `chains[].entities` (added in data version 2.1, may be absent in older data) lists the legal entities whose KZP files make up the chain: `name` = the file name without the ЕИК (also the name kolkostruva.bg shows), `file` = the CSV file name inside the daily archive, `kzp_account` = the entity's id on kolkostruva.bg/compare (`&account=`), or `null` when not seen there yet. `groups[].national` is `null` when no chain has offers in the group; its `min_unit_price`/`median_unit_price` are `null` when only stale chains have.

## `groups/{slug}.json`

Current prices for one product group, for every city plus a national view.

```json
{
  "contract_version": 2,
  "slug": "prasno-mlyako",
  "name": "Прясно мляко",
  "unit": "l",
  "unit_label": "л",
  "data_date": "2026-12-07",
  "national": { "...": "same shape as one city entry below, aggregated over all physical stores in the country" },
  "cities": {
    "68134": {
      "summary": { "min_unit_price": 1.01, "median_unit_price": 1.35, "max_unit_price": 2.04, "chains": 12, "offers": 140 },
      "chains": [
        {
          "chain": "minimart",
          "data_date": "2026-12-07",
          "stale": false,
          "stores": 104,
          "min_unit_price": 1.01,
          "offers": [
            {
              "name": "Прясно Мляко Грош Uht 3.2% 1 Л.",
              "code": "900012345",
              "qty": 1.0,
              "qty_label": "1 л",
              "price": 1.01,
              "regular_price": 1.19,
              "promo": true,
              "unit_price": 1.01,
              "price_min": 1.01,
              "price_max": 1.25,
              "stores": 98,
              "source": { "eik": "207064349", "store": "Минимарт, 1043 гр. София, ул. Граф Игнатиев 41", "ekatte": "68134", "line": 6840 }
            }
          ]
        }
      ]
    }
  }
}
```

- `summary` counts only fresh chains (`stale: false`). If an area has only stale chains, `summary` is `{"min_unit_price": null, "median_unit_price": null, "max_unit_price": null, "chains": 0, "offers": 0}`.
- `chains` lists fresh chains sorted by `min_unit_price` ascending, then stale chains sorted the same way; `offers` holds the **3 cheapest articles by unit price** for that chain in that city, sorted ascending.
- `price` = the lowest effective price of that article among the chain's stores in the city; `price_min`/`price_max` = range across those stores (equal when all stores agree); `regular_price` = regular price at the store with the lowest effective price (always a number, never `null`: KZP rows without a valid regular price are rejected); `promo` = that price is a promotion.
- `stores` on a chain = stores of that chain in the city with at least one offer in the group; on an offer = stores carrying that article.
- `source` (2.1, optional) = where `price` comes from: the entity's ЕИК, the store (field „Търговски обект“) and its EKATTE, and the line number in the entity's CSV file in that day's KZP archive (header = line 1). Shown on the product page under „Откъде е тази цена?“.
- `national.chains[].offers[].stores` counts stores nationally.

## `history/{slug}/{ekatte}.json` and `history/{slug}/national.json`

Daily cheapest unit price per chain for one group in one area (a city by EKATTE, or the whole country), for the last 365 processed dates.

```json
{
  "contract_version": 2,
  "slug": "prasno-mlyako",
  "unit": "l",
  "dates": ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"],
  "min": [1.05, 1.05, 1.03, 1.01],
  "chains": { "lidl": [1.29, 1.29, null, 1.25], "kaufland": [1.05, 1.05, 1.03, 1.01] }
}
```

- Arrays are aligned with `dates`; all files of a group share the same `dates`.
- `null` = the chain did not report that day, or had no offer in this group and area (values are not carried forward).
- `min` = the lowest non-null chain value of the day (only chains that reported that day); `null` when none.
- An area without any offer in the window has no file (the request returns 404): treat it as "no history".
- Files of areas that drop out of the window are removed.

## Chain and city slugs

- Chain slug = `retailer_brands.csv` slug merged by brand (both Фантастико legal entities → `fantastico`, both Жанет → `zhanet`); otherwise a Latin transliteration of the brand.
- City slug = Latin transliteration of the settlement name, made unique with the municipality code if needed (`aleksandrovo-lov18`).
- Transliteration follows the official Bulgarian system (Закон за транслитерацията): щ → sht, ъ → a, ю → yu, я → ya, ж → zh, ц → ts, ч → ch, ш → sh, й → y, х → h.

## `review.json` (admin page only)

Articles whose national unit price is far from their group's national median, for the admin page (`/admin`).
The public pages do not read this file.

```json
{
  "contract_version": 2,
  "generated_at": "2026-12-08T13:35:00+02:00",
  "data_date": "2026-12-07",
  "thresholds": { "low": 0.35, "high": 4, "hold_low": 0.25, "hold_high": 5, "drift": 0.25, "min_articles": 5 },
  "items": [
    { "id": "kaufland|sirene-paketirano|00500914", "chain": "kaufland", "chain_name": "Kaufland", "data_date": "2026-12-07",
      "group": "sirene-paketirano", "group_name": "Сирене пакетирано", "unit_label": "кг",
      "name": "…", "code": "00500914", "qty": 1, "qty_label": "1 кг", "price": 2.79, "regular_price": 2.79, "promo": false,
      "unit_price": 2.79, "price_min": 2.79, "price_max": 2.79, "stores": 43, "cities": 25,
      "median_unit_price": 11.6714, "ratio": 0.24, "reason": "low", "held": true, "approved_unit_price": null }
  ]
}
```

- `ratio` = the article's lowest national unit price ÷ the median over all articles of the group nationally (groups with fewer than `min_articles` articles are not checked).
- `reason`: `low` (ratio < `low`), `high` (ratio > `high`), or `changed`: an approved article that is still an outlier and whose unit price moved by more than `drift` from `approved_unit_price`.
- `held: true` (ratio < `hold_low` or > `hold_high`): the article is **left out of every other file** until it is approved. `held: false`: it is shown normally and only listed for a look.
- Items are sorted held first, then by group and ratio. Items already settled by `config/review_decisions.json` are left out.
- Decisions (`config/review_decisions.json`, key chain + group + code): `approved` shows the article; `rejected` leaves it out of every file, outlier or not.

## `baskets.json`

Consumer baskets (`config/baskets.json`) priced in each of the 10 biggest cities, with our data and with the
official comparison on kolkostruva.bg/compare. Shown on `/koshnitsa` and `/koshnitsa/{city}`. Absent in older
data; the pages are then not built.

```json
{
  "contract_version": 2, "generated_at": "...", "data_date": "2026-12-09",
  "baskets": [ { "slug": "malka", "name": "Малка кошница", "description": "...", "groups": ["byal-hlyab", "..."] } ],
  "cities": {
    "68134": {
      "kzp": { "fetched_at": "2026-12-10T15:25:35+02:00", "column": "yesterday", "chain_prices_compared": 542, "chain_prices_matched": 485 },
      "baskets": {
        "malka": {
          "items": [ {
            "group": "prasno-mlyako", "name": "Прясно мляко", "unit_label": "л", "kzp_category": 6,
            "ours": { "chain": "minimart", "name": "...", "code": "900007105", "qty_label": "1 л", "price": 1.01, "promo": false,
                      "unit_price": 1.01, "source": { "eik": "...", "store": "...", "ekatte": "68134", "line": 6840 } },
            "kzp": { "name": "КОМЕ СВА (КОМЕ ООД)", "chain": "kome-sva", "eik": "...", "account": "100", "price": 0.79, "promo": null },
            "status": "kzp_lower"
          } ],
          "ours_total": 18.51, "ours_items": 15, "compared_items": 15,
          "compared_ours_total": 18.51, "compared_kzp_total": 18.11, "same_items": 13,
          "chains": [ { "chain": "kaufland", "total": 24.21, "items": 15, "complete": true } ]
        }
      }
    }
  }
}
```

- Every item is **one pack**: `ours` = the cheapest pack (by pack price) of the group in the city among chains that
  reported for `data_date`; `kzp` = the lowest price kolkostruva.bg lists for the same KZP group (`set`) and city.
- `kzp.column`: kolkostruva.bg shows a „Вчера“ and a „Днес“ column without dates. The generator picks the one
  that agrees more often with our per-chain cheapest pack (`chain_prices_matched` of `chain_prices_compared`).
  `kzp.promo` is only known for „Днес“ (`null` otherwise). `kzp.chain`/`eik` are `null` for entities we do not track.
- `status`: `same` (equal to the cent), `kzp_lower`, `ours_lower`, `no_kzp` (no KZP price read), `no_ours`.
- `chains`: the whole basket bought in one chain; chains with every item first (cheapest first), then partial ones.
- `cities.{ekatte}.kzp` is `null` when kolkostruva.bg could not be read for that `data_date`; then every `kzp` is `null`.

## `eu.json` (/zashto and the product pages)

Official EU statistics for Bulgaria and five comparison countries (DE, ES, IT, HR, RO; `EU27_2020` = EU
average where Eurostat has it). Written by `python -m cenitednes_ingest eu` (not by `site`; `site` keeps the
file when it republishes the data dir). Rewritten only when the data changed.

```json
{
  "contract_version": 2, "generated_at": "...",
  "countries": [ { "code": "BG", "name": "България" }, "...", { "code": "EU27_2020", "name": "ЕС (средно)" } ],
  "sources": [ { "name": "...", "url": "..." } ],
  "hicp": { "source": "Eurostat prc_hicp_minr", "base": "2015=100", "last_period": "2026-10",
            "items": [ { "code": "CP011131", "name": "Хляб", "groups": ["byal-hlyab", "tipov-hlyab"],
                         "series": { "BG": [["2019-01", 120.5], "..."], "EU27_2020": ["..."] } } ] },
  "pli": { "source": "Eurostat prc_ppp_ind", "year": "2024", "previous_year": "2023",
           "categories": [ { "code": "A01010104", "name": "Мляко, сирене и яйца", "values": { "BG": 125.7, "DE": 97.1 }, "previous": { } } ] },
  "farm": [ { "key": "raw-milk", "name": "Сурово краве мляко", "stage": "изкупна цена от фермера", "groups": ["prasno-mlyako"],
              "note": "...", "unit_label": "кг", "series": { "BG": [["2026-11", 0.4476]] } } ],
  "supply_chain": [ { "key": "tomatoes", "name": "Домати", "groups": ["domati"],
                      "stages": [ { "stage": "Retail selling price", "name": "магазинът продава", "series": { "BG": [["2026-10", 2.09]] } } ] } ]
}
```

- `hicp.items[].series`: monthly HICP index (2015 = 100) from 2019; the site derives year-on-year and
  cumulative changes. `groups` = tracked groups the item explains (product page box).
- `pli`: price level index, EU27 = 100, newest year with Bulgarian data.
- `farm[].series`, `supply_chain[].stages[].series`: EUR per kg, monthly averages of the EC agri-food portal
  (weekly prices are averaged). Values can lag; the site hides values more than 6 months older than the
  newest month of the same series.
- A section that cannot be fetched keeps its previous content; `hicp`/`pli` may be `null` on the first run.

## `europe.json` (/evropa and the product pages)

Shop prices of our tracked groups in other European countries — Croatia, Serbia and Romania. Written by
`python -m cenitednes_ingest europe` (not by `site`; `site` keeps the file when it republishes the data dir).
Rewritten only when the data changed.

```json
{
  "generated_at": "...",
  "countries": [ {
    "code": "HR", "name": "Хърватия", "city": "Загреб", "date": "2026-12-11",
    "source": { "name": "...", "url": "..." }, "method": "...",
    "chains": [ { "chain": "lidl", "name": "Lidl", "store": "Ulica Julija Knifera 10, 10020 Zagreb",
                  "url": "https://www.lidl.hr/.../cjenik....csv", "date": "2026-12-11", "articles": 5401 } ],
    "groups": { "olio": { "unit": "l", "min_unit_price": 1.49, "median_unit_price": 1.49, "note": "...",
                          "offers": [ { "chain": "kaufland", "name": "KLC.Ulje suncokretovo 1L PET_OC", "brand": "KLC",
                                        "ean": "...", "price": 1.49, "regular_price": 1.49, "promo": false,
                                        "qty": 1.0, "unit_price": 1.49, "matches": 8 } ] } }
  }, {
    "code": "RS", "name": "Сърбия", "city": "Белград", "date": "2026-12-10", "source": {...}, "method": "...",
    "currency": { "code": "RSD", "per_eur": 117.7042, "date": "2026-12-11", "source": "Народна банка на Сърбия, среден курс" },
    "chains": [ { "chain": "lidl", ... } ], "groups": { ... }
  }, {
    "code": "RO", "name": "Румъния", "city": "цялата страна", "date": "2026-12-11", "source": {...}, "method": "...",
    "currency": { "code": "RON", "per_eur": 5.3491, "date": "2026-12-11", "source": "Европейска централна банка, референтен курс" },
    "chains": [ { "chain": "lidl", "store": "Национален ценоразпис ...", "url": ".../preturiZilniceLidl.pdf", ... } ], "groups": { ... }
  } ]
}
```

- One store per chain (Zagreb, Belgrade); Romania: Lidl's national list (`city` is "цялата страна"); `chains[].url` is the chain's official price list of that day — the proof link.
- `groups[slug].offers`: the cheapest matching article per chain, by `unit_price` (EUR per kg / l / piece, the
  unit of the group). `qty` is in that unit. `note` says what the foreign product is when it differs from ours.
- Articles below 20 % of the group's Bulgarian national median are dropped as data errors.
- A chain whose list cannot be read keeps its previous block and offers (with its own, older `date`); for Serbia and
  Romania the whole country block is kept.
- `currency` (only for countries without the euro): prices are already in EUR, converted at `per_eur` units of
  the local currency per euro (Serbia: the National Bank of Serbia's middle rate; Romania: the ECB reference rate, of `date`).
