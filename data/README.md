# data/

Written by `python -m cenitednes_ingest site` (module `services/ingestion/cenitednes_ingest/sitegen.py`).
Everything here except `raw/` is committed; the website reads only `apps/web/public/data/`
(format: [docs/site-data-contract.md](../docs/site-data-contract.md)).

| Path | Contents |
|---|---|
| `raw/kzp/` | downloaded KZP archives (git-ignored) |
| `state/meta.json` | newest processed data date, archive sha256, `generated_at` (reused on a re-run of the same archive) |
| `state/chains/{chain}.json` | the chain's latest snapshot: its own `data_date`, store counts per city and, per group and area (EKATTE or `BG`), stores, cheapest unit price, the 3 cheapest offers and all offer unit prices (for medians) |
| `history/coverage.csv` | `date,chains`: chains (space-separated slugs) that reported on each processed date |
| `history/{group}.csv` | `date,area,chain,unit_price`: the chain's cheapest unit price in the area (EKATTE or `BG` = national), **only when it changed** |

## How the files are used

- A chain that is missing from today's archive keeps its snapshot and is shown with its own date and `stale: true`.
  When the snapshot is more than 7 days older than the newest data date, the file is deleted.
- History is change-only. On a date listed in `coverage.csv` a chain without a new row keeps its previous value.
  An empty `unit_price` means the chain reported that day but no longer has offers in that group and area.
  On a date where the chain is not in `coverage.csv`, the value is `null` in `history/{slug}/{area}.json`.
  Daily minimums per area are computed from the chain values when the JSON is built; they are not stored.
  A chain that did not report on a date (stale) therefore never sets that date's minimum.
- Curation rules (excluded retailers, chain names, per-group name regexes, size bands) are in
  [config/tracked_groups.json](../config/tracked_groups.json). Size bands follow the KZP group definitions.
- Every run rebuilds all of `apps/web/public/data/` in memory and swaps it in as a whole
  (built in `apps/web/public/.data.tmp`, then renamed), so `index.json` and the group/history files always
  come from the same run. Files that did not change keep their bytes. The state here is advanced only
  after the swap. That directory belongs to the data job: anything else put in it is removed.

## Pack-size overrides (`config/size_overrides.json`)

Some articles have no readable pack size in their name (Lidl lists most articles without one), so their
unit price cannot be computed and they are dropped (`dropped_unit` in `--verbose` output).
[config/size_overrides.json](../config/size_overrides.json) gives the size for such articles:

```json
{"chain": "lidl", "code": "7202516", "group": "prasno-mlyako", "qty": 1, "unit": "l", "evidence": "kzp_group", "name": "Прясно мляко 3%", "note": "KZP group 6 is '1 л'; ..."}
```

- Key: `chain` (slug, covers all legal entities of the chain) **or** `eik`, plus `code` (the retailer's product code).
  `group` (recommended) limits the entry to one tracked group, so a reused code in another category is not resized.
- `qty` + `unit` (`kg`, `l`, `pc`) is the whole pack in the group unit; `pack` (optional) is the number of
  units in it, used only for the label (`6 × 1,5 л`).
- The override replaces name parsing. The group's name rules, size band and unit-price bounds still apply.
- `{"exclude": true, "evidence": "ambiguous", "note": ...}` (no `qty`) drops an article whose size or pricing
  basis cannot be established, even if its name parses.
- `name` and `note` are for reviewers. One entry per line, sorted by group, chain and code, so diffs stay small.

Add an override only when the size is certain. `evidence` must be one of:

| evidence | when |
|---|---|
| `kzp_group` | the KZP group defines a single size (e.g. group 6 `1 л` milk, 38 `1 кг` sugar, 42 `1 л` oil, 85 `8 ролки`) and nearly all articles in the group that state a size have it |
| `name` | the size is in the name in a form the parser cannot read (`L10` eggs, `4OOг` with letter O, `900грЗНП`) |
| `same_code` | the same retailer code is listed elsewhere (another day, another entity of the chain) with a stated size |
| `price_and_name` | the name strongly implies the size (`КОЛБАС КАМЧИЯ 300 ТАНДЕМ`) and the price makes only that size plausible |

A size that is merely likely (e.g. Lidl `Кисело мляко 2%` could be 400 g or 500 g) is not added.
Overrides change past results too: after editing the file, rebuild as described below.

## Price review (`config/review_decisions.json`)

Every run compares each article's unit price with the median of its group (nationally). Outliers go to
`apps/web/public/data/review.json` and the admin page (`/admin`): below 35% / above 4× the median they are
listed but still shown; below 25% / above 5× they are hidden until approved. The admin page commits the
decisions to `config/review_decisions.json` (hand edits are fine); a push of that file re-runs the newest date.
A rejected article is never shown. An approved one comes back for review only if its unit price moves by
more than 25% while still an outlier. Thresholds: `REVIEW_*` in `services/ingestion/cenitednes_ingest/sitegen.py`.

## Baskets and the KZP site (`config/baskets.json`, `state/kzp/`)

`config/baskets.json` defines the baskets on `/koshnitsa` (group slugs, or `"all"`). With `--kzp-site` the
`site` command also reads kolkostruva.bg/compare for the 10 biggest cities (41 pages each, ~0.4 s apart,
once per `data_date` and day) and caches the rows in `state/kzp/{ekatte}.json`, plus the entity → account ids in
`state/kzp_accounts.json`. If the site is down the run still succeeds: baskets are published without KZP prices.
The output is `apps/web/public/data/baskets.json` (see docs/site-data-contract.md).

## EU statistics (`eu` command)

`python -m cenitednes_ingest eu` refreshes `apps/web/public/data/eu.json` from Eurostat (food inflation by
product type, price levels vs the EU) and the European Commission agri-food portal (producer prices, fruit &
vegetable supply chain) for BG, DE, ES, IT, HR, RO. The workflow runs it on every scheduled run; it never fails
the job, and a source that is down keeps its previous values. What is fetched and which tracked groups each
series explains is defined in `services/ingestion/cenitednes_ingest/sources/eustats.py`.

## Shop prices abroad (`europe` command, `config/hr_groups.json`, `config/rs_groups.json`)

`python -m cenitednes_ingest europe` refreshes `apps/web/public/data/europe.json`. Croatian retailers must
publish a machine-readable price list per store every day; the command reads one Zagreb store each of Lidl,
Kaufland and Konzum (3 files a day, only from pages their robots.txt allows) and matches the articles to our
groups with the Croatian name rules in `config/hr_groups.json`. To fix a wrong match, edit the group's
`include` / `exclude` regex there. The workflow runs it on every scheduled run and it never fails the job.

Serbia (since 1 September 2026 large retailers must publish their price lists): the command reads Lidl Srbija's
all-stores file linked from https://www.lidl.rs/ (~30 MB, one file a day), keeps the Belgrade store with the
largest assortment, converts dinars to euros at the National Bank of Serbia's middle rate of the day and matches
the articles with the Serbian rules in `config/rs_groups.json`.

Romania: Lidl Romania publishes its national daily price list (the same in every store) as a PDF linked from
https://www.lidl.ro/c/preturile-la-zi/s10019622 (~0.3 MB, one file a day). The command reads it with pypdf,
converts lei to euros at the ECB reference rate of the list date (or the newest before it) and matches the
articles with the Romanian rules in `config/ro_groups.json`.

## Re-running

- Processing the newest date again is idempotent: its history rows are replaced and every file comes out byte-identical.
  `python -m cenitednes_ingest site --reprocess` does that (it downloads the archive again) after a config or review change.
- An older date than `state/meta.json` is refused (exit code 2). To change past data (e.g. after editing the
  curation rules), delete `state/` and `history/` and rebuild from the archives, oldest first:
  `python -m cenitednes_ingest site --backfill --from-dir data/raw/kzp` (local files) or `--backfill`
  (downloads the ~14 days KZP still offers). History older than the available archives cannot be rebuilt.
