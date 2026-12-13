"""Command line entry point.

    python -m cenitednes_ingest migrate
    python -m cenitednes_ingest kzp --latest
    python -m cenitednes_ingest kzp --date 2026-12-07 [--force]
    python -m cenitednes_ingest kzp --file data/raw/kzp/2026-12-07.zip --date 2026-12-07
    python -m cenitednes_ingest kzp --backfill        # every archive currently offered
    python -m cenitednes_ingest site --latest         # static-site JSON (no database needed)
    python -m cenitednes_ingest site --backfill --from-dir data/raw/kzp
    python -m cenitednes_ingest site --file data/raw/kzp/2026-12-07.zip --date 2026-12-07
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import logging
import os
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

from .sources import kzp

SOFIA = ZoneInfo("Europe/Sofia")
log = logging.getLogger("cenitednes_ingest")


def repo_root() -> Path:
    env = os.environ.get("REPO_ROOT")
    if env:
        return Path(env)
    for p in Path(__file__).resolve().parents:
        if (p / "database" / "migrations").is_dir():
            return p
    raise RuntimeError("cannot locate repository root (set REPO_ROOT)")


def dsn() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set")
    return url


def raw_dir() -> Path:
    return Path(os.environ.get("RAW_DIR", repo_root() / "data" / "raw")) / "kzp"


DATA_SOURCES = [
    ("kzp_opendata", "КЗП — Колко струва (отворени данни)", "official_aggregate", "https://kolkostruva.bg/opendata",
     "kzp.bg terms: free reuse with attribution; confirm in writing for kolkostruva.bg open data"),
    ("kaufland_direct", "Kaufland — справки ЗВЕРБ/ЗЗП", "retailer_file",
     "https://www.kaufland.bg/moyat-kaufland/uslugi/spravki-zverb.html", "to be confirmed"),
    ("fantastico_direct", "Фантастико — файл за КЗП", "retailer_file", "https://www.fantastico.bg/files/kzp/fantastico.csv",
     "to be confirmed"),
    ("lidl_direct", "Lidl — webPriceData XLSX", "retailer_file",
     "https://www.lidl.bg/explore/assets/webPriceData/bg/ExportFirstList.xlsx", "to be confirmed"),
]


def cmd_migrate(_args) -> None:
    import psycopg  # DB dependencies are imported lazily so "site" runs without them

    root = repo_root()
    with psycopg.connect(dsn(), autocommit=True) as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())")
        applied = {r[0] for r in conn.execute("SELECT name FROM schema_migrations")}
        for f in sorted((root / "database" / "migrations").glob("*.sql")):
            if f.name in applied:
                continue
            log.info("applying %s", f.name)
            conn.execute(f.read_text(encoding="utf-8"))
            conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (f.name,))
        seeds = root / "database" / "seeds"
        with conn.transaction():
            for row in DATA_SOURCES:
                conn.execute("""INSERT INTO data_sources (code, name, kind, base_url, licence_note) VALUES (%s,%s,%s,%s,%s)
                                ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, base_url=EXCLUDED.base_url""", row)
            with open(seeds / "kzp_categories.csv", encoding="utf-8") as fh:
                for i, r in enumerate(csv.DictReader(fh)):
                    conn.execute("""INSERT INTO categories (id, name_bg, public_group, reference_unit, is_loose, sort_order)
                                    VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO UPDATE SET name_bg=EXCLUDED.name_bg,
                                    public_group=EXCLUDED.public_group, reference_unit=EXCLUDED.reference_unit,
                                    is_loose=EXCLUDED.is_loose, sort_order=EXCLUDED.sort_order""",
                                 (int(r["id"]), r["name_bg"], r["public_group"], r["reference_unit"],
                                  r["is_loose"] == "true", i))
            # curated display brands for retailers already created by imports (re-run migrate after first import)
            with open(seeds / "retailer_brands.csv", encoding="utf-8") as fh:
                for r in csv.DictReader(fh):
                    conn.execute("UPDATE retailers SET brand=%s, slug=%s, website=%s WHERE eik=%s",
                                 (r["brand"], r["slug"], r["website"] or None, r["eik"]))
            ek = seeds / "ekatte_settlements.csv"
            if ek.exists():
                with open(ek, encoding="utf-8") as fh, conn.cursor() as cur:
                    rows = [(r["ekatte"].zfill(5), r["name_bg"], r["name_en"], r["municipality"],
                             int(r["population"] or 0) or None) for r in csv.DictReader(fh)]
                    cur.executemany("""INSERT INTO locations (ekatte, name_bg, name_en, municipality, population, is_verified)
                                       VALUES (%s,%s,%s,%s,%s,true) ON CONFLICT (ekatte) DO UPDATE SET
                                       name_bg=EXCLUDED.name_bg, name_en=EXCLUDED.name_en,
                                       municipality=EXCLUDED.municipality, population=EXCLUDED.population,
                                       is_verified=true""", rows)
    log.info("migrations and seeds applied")


def _sha(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def cmd_kzp(args) -> None:
    from . import load

    jobs: list[tuple[dt.date, Path, str, str, int]] = []
    if args.file:
        if not args.date:
            sys.exit("--file needs --date")
        p = Path(args.file)
        jobs.append((args.date, p, p.resolve().as_uri(), _sha(p), p.stat().st_size))
    else:
        if args.latest:
            refs = kzp.list_archives()[:1]
            if not refs:
                sys.exit("no archives found on the KZP open-data page")
        elif args.backfill:
            refs = sorted(kzp.list_archives(), key=lambda r: r.date)
        elif args.date:
            refs = [kzp.archive_for(args.date)]
        else:
            sys.exit("choose --latest, --date, --backfill or --file")
        for ref in refs:
            path, sha, size = kzp.download(ref, raw_dir())
            log.info("downloaded %s (%s bytes, sha256 %s)", ref.url, size, sha[:12])
            jobs.append((ref.date, path, ref.url, sha, size))
    failures = 0
    for d, path, url, sha, size in jobs:
        try:
            stats = load.import_kzp_archive(dsn(), path, d, url, sha, size, force=args.force)
        except Exception:
            log.exception("import of %s failed; previous data left intact", d)
            failures += 1
            continue
        summary = {k: v for k, v in stats.items() if k != "per_file"}
        print(json.dumps({"date": d.isoformat(), **summary}, ensure_ascii=False, default=str, indent=1))
        if d < dt.datetime.now(SOFIA).date() - dt.timedelta(days=1) and args.latest:
            log.warning("latest available archive is %s — prices must not be shown as today's", d)
    sys.exit(1 if failures else 0)


def cmd_eu(args) -> None:
    """Refresh apps/web/public/data/eu.json (EU statistics for /zashto). Never fails the job: a section that
    cannot be fetched keeps its previous values; the file is rewritten only when the data changed."""
    import json as _json
    from . import sitegen
    from .sources import eustats

    root = repo_root()
    out = Path(args.out or root / "apps" / "web" / "public" / "data") / "eu.json"
    previous = _json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
    generated_at = dt.datetime.now(dt.timezone.utc).astimezone(sitegen.SOFIA_TZ).isoformat(timespec="seconds")
    res = eustats.build_eu(previous, generated_at)
    if eustats.same_data(previous, res.doc):
        log.info("eu.json: no changes")
    else:
        sitegen.write_if_changed(out, sitegen.dumps(res.doc, 3))
        log.info("eu.json written (%s)", out)
    print(_json.dumps({"failed": res.failed, "hicp_items": len((res.doc.get("hicp") or {}).get("items", [])),
                       "farm": [f["key"] for f in res.doc["farm"]],
                       "supply_chain": [c["key"] for c in res.doc["supply_chain"]]}, ensure_ascii=False))


def cmd_europe(args) -> None:
    """Refresh apps/web/public/data/europe.json (shop prices abroad: Croatia, Serbia, Romania). Never fails the job: a
    chain that cannot be read keeps its previous offers; the file is rewritten only when the data changed."""
    import json as _json
    from . import europe, sitegen

    root = repo_root()
    out = Path(args.out or root / "apps" / "web" / "public" / "data") / "europe.json"
    previous = _json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
    index = out.with_name("index.json")
    reference = europe.reference_medians(_json.loads(index.read_text(encoding="utf-8")) if index.exists() else None)
    now = dt.datetime.now(dt.timezone.utc).astimezone(sitegen.SOFIA_TZ)
    res = europe.build_europe(previous, now.isoformat(timespec="seconds"), root / "config" / "hr_groups.json", now.date(),
                              reference)
    if europe.same_data(previous, res.doc):
        log.info("europe.json: no changes")
    else:
        sitegen.write_if_changed(out, sitegen.dumps(res.doc, 3))
        log.info("europe.json written (%s)", out)
    print(_json.dumps({"failed": res.failed, "countries": [
        {"code": c["code"], "date": c["date"], "chains": [x["chain"] for x in c["chains"]], "groups": len(c["groups"])}
        for c in res.doc["countries"]]}, ensure_ascii=False))


def cmd_site(args) -> None:
    """Build the static-site JSON from KZP archive(s). Exit 0 when there is nothing new to process."""
    from . import sitegen

    root = repo_root()
    paths = sitegen.Paths(out=Path(args.out or root / "apps" / "web" / "public" / "data"),
                          state=Path(args.state or root / "data"),
                          config=Path(args.config or root / "config" / "tracked_groups.json"),
                          seeds=root / "database" / "seeds",
                          overrides=Path(args.overrides or root / "config" / "size_overrides.json"),
                          reviews=Path(args.reviews or root / "config" / "review_decisions.json"),
                          baskets=root / "config" / "baskets.json")
    fetcher = None
    if args.kzp_site:
        from .sources import kzpsite
        fetcher = kzpsite.fetch_compare
    gen = sitegen.SiteGenerator(paths, kzp_fetcher=fetcher)
    last = gen.last_date()
    jobs: list[tuple[dt.date, Path | None, kzp.ArchiveRef | None]] = []
    if args.file:
        if not args.date:
            sys.exit("--file needs --date")
        jobs.append((args.date, Path(args.file), None))
    elif args.from_dir:
        local = sitegen.archives_in_dir(Path(args.from_dir))
        if not local:
            sys.exit(f"no YYYY-MM-DD*.zip archives in {args.from_dir}")
        todo = sitegen.pending([d for d, _ in local], last)
        jobs += [(d, p, None) for d, p in local if d in todo]
    elif args.date:
        jobs.append((args.date, None, kzp.archive_for(args.date)))
    elif args.reprocess:
        if last is None:
            sys.exit("--reprocess: nothing processed yet")
        jobs.append((last, None, kzp.archive_for(last)))  # same date again: idempotent, applies new config
    elif args.latest or args.backfill:
        refs = kzp.list_archives()  # network errors propagate: a real failure must fail the run
        if not refs:
            sys.exit("no archive links found on the KZP open-data page (listing format changed?)")
        if args.latest and last is None:
            refs = refs[:1]  # first run without state: start from the newest archive only
        todo = sitegen.pending([r.date for r in refs], last)
        jobs += [(r.date, None, r) for r in sorted(refs, key=lambda r: r.date) if r.date in todo]
    else:
        sys.exit("choose --latest, --reprocess, --backfill, --date or --file")

    if not jobs:
        today = dt.datetime.now(SOFIA).date()
        log.info("nothing new: newest processed data date is %s; KZP archive for %s not published yet "
                 "or already processed", last, today)
        return
    for d, path, ref in jobs:
        sha = None
        if path is None:
            path, sha, size = kzp.download(ref, raw_dir())
            log.info("downloaded %s (%s bytes, sha256 %s)", ref.url, size, sha[:12])
        try:
            report = gen.process(path, d, sha)
        except sitegen.SiteGenError as exc:
            log.error("%s", exc)
            sys.exit(2)
        if not args.verbose:
            report.pop("groups", None)
        print(json.dumps(report, ensure_ascii=False, indent=1))


def main(argv=None) -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser(prog="cenitednes_ingest")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("migrate").set_defaults(fn=cmd_migrate)
    k = sub.add_parser("kzp", help="import KZP open-data archive(s)")
    k.add_argument("--latest", action="store_true")
    k.add_argument("--backfill", action="store_true")
    k.add_argument("--date", type=dt.date.fromisoformat)
    k.add_argument("--file")
    k.add_argument("--force", action="store_true", help="re-import even if this exact file was imported")
    k.set_defaults(fn=cmd_kzp)
    e = sub.add_parser("eu", help="refresh EU statistics (Eurostat, EC agri-food prices) for /zashto")
    e.add_argument("--out", help="contract output dir (default apps/web/public/data)")
    e.set_defaults(fn=cmd_eu)
    x = sub.add_parser("europe", help="refresh europe.json: shop prices abroad (Croatian, Serbian and Romanian price lists)")
    x.add_argument("--out", help="output dir (default apps/web/public/data)")
    x.set_defaults(fn=cmd_europe)
    s = sub.add_parser("site", help="build static-site JSON files from KZP archive(s), no database")
    s.add_argument("--latest", action="store_true", help="every listed archive newer than the processed state")
    s.add_argument("--backfill", action="store_true", help="every listed archive, oldest first")
    s.add_argument("--from-dir", help="with --backfill: use local YYYY-MM-DD*.zip files instead of downloading")
    s.add_argument("--reprocess", action="store_true",
                   help="process the newest processed date again (after a config or review-decision change)")
    s.add_argument("--date", type=dt.date.fromisoformat)
    s.add_argument("--file")
    s.add_argument("--out", help="contract output dir (default apps/web/public/data)")
    s.add_argument("--state", help="state + history dir (default data)")
    s.add_argument("--config", help="default config/tracked_groups.json")
    s.add_argument("--overrides", help="per-article pack sizes (default config/size_overrides.json; optional)")
    s.add_argument("--reviews", help="admin review decisions (default config/review_decisions.json; optional)")
    s.add_argument("--kzp-site", action="store_true",
                   help="also read kolkostruva.bg/compare for the 10 big cities (basket cross-check; ~410 pages, once per day)")
    s.add_argument("--verbose", action="store_true", help="print per-group curation counts")
    s.set_defaults(fn=cmd_site)
    args = ap.parse_args(argv)
    args.fn(args)
