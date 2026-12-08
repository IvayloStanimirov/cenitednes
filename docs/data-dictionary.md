# Data dictionary

Status: PoC (CD02/CD03), 8 December 2026. Covers the KZP source format as observed in real files and the PostgreSQL schema in [database/migrations/001_init.sql](../database/migrations/001_init.sql).

## 1. Source: KZP "Колко струва" daily archive

| Item | Observed value |
|---|---|
| Listing page | `https://kolkostruva.bg/opendata`, plain HTML with links `/opendata_files/YYYY-MM-DD.zip` |
| Retention | 14 most recent days (24.11–07.12.2026 on 08.12.2026) |
| Archive | ZIP, ~17–21 MB compressed, ~153 MB uncompressed, ~10x ratio |
| Members | One CSV per legal entity, 62 files on 07.12.2026 |
| Member name | `<Brand (Legal entity)>_<EIK>.csv`, e.g. `Лидл България_131071587.csv`. The EIK is the stable retailer key; the brand text varies |
| Encoding | UTF-8; most files have a BOM (KZP asks for no BOM, not enforced) |
| Line endings | LF and CRLF both occur |
| Quoting | Mostly all fields quoted; Kaufland quotes only when needed; 4 header variants differ in quoting/spaces |
| Size limit (KZP FAQ) | ~60 MB per file; largest seen 25.2 MB (Kaufland) |
| Deadline (KZP FAQ) | One file per retailer per day, by 12:00 local time; no corrections for the same day |
| Currency | Not stated in the file. Prices are EUR (Bulgaria uses the euro since 01.01.2026); a currency column does not exist |

### Columns (fixed order, 7 columns)

| # | Header | Meaning | Type after normalisation | Observed problems |
|---|---|---|---|---|
| 1 | Населено място | EKATTE code of the settlement | `char(5)`, zero-padded | 3/4-digit codes with leading zeros lost (`7079` = Бургас 07079); 6-digit with an extra zero (`068134`) |
| 2 | Търговски обект | Store name/address, free text | text; identity = whitespace-collapsed, case-folded name per retailer | No store ID in the format. Renamed stores become new stores. Online shops listed as stores (`ОНЛАЙН МАГАЗИН ГЛАДЕН.БГ`) |
| 3 | Наименование на продукта | Product name as on the shelf | text | Abbreviations, all caps, unescaped quotes (Lidl), pack size not always in the name |
| 4 | Код на продукта | Retailer's internal article code; must be stable and unique per retailer | text, keep leading zeros | Almost never a barcode: valid EAN-13 found only at a few small chains (Жанет, Супермаркет 24-7, Браво, Бойчо Огнянов) |
| 5 | Категория | KZP nomenclature code 1–101 (see [kzp_categories.csv](../database/seeds/kzp_categories.csv)) | `smallint` | `--`, `.`, `1972047017` in a few files |
| 6 | Цена на дребно | Regular shelf price | `numeric(12,4)` > 0 | Comma decimals (`7,72`), 4–6 decimals (`6.030000`), float artefacts (`1.8900000000000001`), zero prices |
| 7 | Цена в промоция | Promotional price | `numeric(12,4)`, NULL when absent | Empty, `0`, `0.000000`, or equal/higher than regular (Kaufland fills it for every row). KZP ignores promo ≥ regular; we do the same |

The category is a *product group with a size band*, not a free category: e.g. 6 = "Прясно мляко от 2 % до 3.6 % 1 л", 7 = "Кисело мляко 2–3.6 % в кофички 370–500 гр." Codes 1–85 are food and household goods, 86–101 are medicine ATC groups. This makes KZP categories the natural "level 2" (similar products) comparison groups.

## 2. Database tables

| Table | Grain / key | Notes |
|---|---|---|
| `data_sources` | one per connector (`kzp_opendata`, `lidl_direct`, ...) | `kind` separates the official aggregate from direct retailer files |
| `raw_files` | one per downloaded file, unique `(source_id, sha256)` | path to archived original bytes; basis for idempotency |
| `import_runs` | one per import attempt | `status` success/failed/skipped/partial; `stats` JSON = the import report (§12.3) |
| `data_quality_issues` | example rows per run + file + issue code (≤50 per code per file; full counts are in `import_runs.stats`) | severity: error = row rejected, warning = kept with correction, info = counted |
| `locations` | EKATTE code | seeded from a settlement register; codes seen in data but unknown are inserted with `is_verified = false` |
| `categories` | KZP code 1–101 | `public_group` (website grouping), `reference_unit` (kg/l/pc), `is_loose` (sold by weight) |
| `retailers` | EIK | `brand` merges legal entities for display (two Фантастико and two Жанет entities) |
| `stores` | `(retailer_id, store_key)` | `ekatte`, `is_online`, `first_seen`/`last_seen` |
| `retailer_products` | `(retailer_id, retailer_code)` | latest name, category, parsed pack size: `pack_count`, `unit_qty`, `total_qty`, `qty_unit`, `qty_basis` (`parsed_name` / `category_loose` / `manual`; manual is never overwritten) |
| `product_identifiers` | `(retailer_product_id, id_type, value)` | only valid, global EAN-13 (prefix 2x excluded); 8-digit codes are not treated as EAN-8 |
| `products` | canonical product | level 1 (identical) target; empty in PoC, filled by curated matching |
| `product_matches` | one per retailer article | `match_level` identical/similar, `method` ean/rule/manual, `status` proposed/confirmed/rejected (manual review, §11.2) |
| `price_observations` | `(observation_date, source_id, store_id, retailer_product_id)`, monthly partitions | `regular_price`, `promo_price` (NULL when none), `currency`, `import_run_id`. Re-import of a (source, date) = delete + insert in one transaction |
| `price_aggregates` | `(observation_date, source_id, ekatte, retailer_product_id)` | per settlement: store count, min/max effective and regular price, promo store count, min unit price; physical stores only |

Effective price = promo price if present, else regular price. Unit price = effective price ÷ `total_qty` in the category's reference unit. It is shown only when `qty_unit` equals the category's reference unit.
