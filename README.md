# Цените днес

An independent public platform for comparing and tracking consumer prices in Bulgaria. Current stage: **Phase 1, Data Discovery & Technical PoC** (CD02–CD04).

- Findings: [docs/data-discovery-report.md](docs/data-discovery-report.md)
- Source format and tables: [docs/data-dictionary.md](docs/data-dictionary.md)
- Schema: [database/migrations/001_init.sql](database/migrations/001_init.sql)

## Repository layout

| Path | Contents |
|---|---|
| `apps/web` | Next.js frontend + API (not started, CD06) |
| `services/ingestion` | Python ingestion service: KZP collector, validation, normalisation, PostgreSQL loader |
| `services/ingestion/cenitednes_ingest/sources` | one module per data source |
| `database/migrations` | SQL schema, applied in file-name order |
| `database/seeds` | KZP category nomenclature (1–101), EKATTE settlements, retailer display brands |
| `database/queries` | PoC comparison queries |
| `infrastructure` | Docker Compose (PostgreSQL 16 + ingestion) |
| `tests` | pytest suite for parsing / normalisation / validation |
| `docs` | discovery report, data dictionary |
| `data/raw` | downloaded original files (git-ignored, archived outside the repo) |

## Running the PoC locally

You need Docker. Python on the host is not needed.

```sh
docker compose -f infrastructure/docker-compose.yml up -d --wait db
docker compose -f infrastructure/docker-compose.yml --profile tools build ingest
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest migrate

# newest archive from kolkostruva.bg (discovered from the /opendata listing)
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --latest
# a specific day, every day currently offered, or a local file
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --date 2026-12-07
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --backfill
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --file /data/raw/kzp/2026-12-07.zip --date 2026-12-07

# re-run migrate once after the first import to apply curated retailer brands
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest migrate

# tests
docker compose -f infrastructure/docker-compose.yml --profile tools run --rm --no-deps --entrypoint python ingest -m pytest -q -p no:cacheprovider /app/tests

# comparisons
docker exec -i cenitednes-db-1 psql -U cenitednes -d cenitednes -v date=2026-12-07 -v ekatte=68134 < database/queries/poc_comparisons.sql
```

Each import prints a JSON import report, which is also stored in `import_runs.stats`. Importing the same file twice is a no-op. `--force` replaces that day's data in a single transaction. A failed import leaves earlier data untouched.

## Static site data (no database)

The free MVP setup builds small JSON files for `apps/web` ([contract](docs/site-data-contract.md)) from the KZP archives, for the 41 groups and curation rules in `config/tracked_groups.json` (plus per-article pack sizes in `config/size_overrides.json`). The GitHub Actions workflow `update-prices.yml` runs it 3 times a day and commits the result. State and history formats: [data/README.md](data/README.md).

```sh
# Git Bash; replace the path with the absolute repository path
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/repo" -w /repo -e PYTHONPATH=/repo/services/ingestion \
  --entrypoint python cenitednes-ingest -m cenitednes_ingest site --latest          # new archives from kolkostruva.bg
#   ... site --backfill --from-dir data/raw/kzp                                     # local archives, oldest first
#   ... site --file data/raw/kzp/2026-12-07.zip --date 2026-12-07 [--verbose]        # one archive, curation counts
```

## Scheduling

KZP accepts retailer files until 12:00 Europe/Sofia. Run `kzp --latest` at 13:30, 16:00 and 20:00 Sofia time. Repeat runs are safe because imports are idempotent. Example host crontab:

```cron
CRON_TZ=Europe/Sofia
30 13 * * *  cd /srv/cenitednes && docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --latest
0 16,20 * * * cd /srv/cenitednes && docker compose -f infrastructure/docker-compose.yml --profile tools run --rm ingest kzp --latest
```

## Data notes

- Prices are in EUR and come from the KZP "Колко струва" open data (https://kolkostruva.bg/opendata). The kzp.bg terms allow free reuse with attribution. Get written confirmation from KZP for the open-data files before public launch.
- `database/seeds/ekatte_settlements.csv` is a community extract (github.com/yurukov/Bulgaria-geocoding) used for the PoC only. Replace it with the official NSI EKATTE register before launch.
