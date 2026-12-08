"""Load validated rows into PostgreSQL. One archive = one import run = one transaction.

Idempotency: an archive whose sha256 was already imported successfully is skipped.
With --force (or a corrected archive for the same day) the (source, date) slice is
deleted and re-inserted inside the same transaction, so a failure leaves the
previous valid data untouched (brief §12.2).
"""

from __future__ import annotations

import datetime as dt
import json
import logging
import time
from collections import Counter
from pathlib import Path

import psycopg

from .sources import kzp
from .validate import validate_member

log = logging.getLogger(__name__)

STG_COLUMNS = ("retailer_eik", "ekatte", "store_key", "store_name", "is_online", "code", "name", "category",
               "regular", "promo", "pack_count", "unit_qty", "total_qty", "qty_unit", "qty_basis", "ean", "line_no")

STAGING_DDL = """
CREATE TEMP TABLE stg (
    retailer_eik text, ekatte char(5), store_key text, store_name text, is_online boolean,
    code text, name text, category smallint, regular numeric(12,4), promo numeric(12,4),
    pack_count smallint, unit_qty numeric(12,4), total_qty numeric(12,4), qty_unit text, qty_basis text,
    ean text, line_no integer
) ON COMMIT DROP;
CREATE TEMP TABLE stg_retailers (eik text PRIMARY KEY, name text) ON COMMIT DROP;
CREATE TEMP TABLE stg_issues (
    retailer_eik text, file_name text, severity text, code text, line_no integer, detail text, raw_line text
) ON COMMIT DROP;
"""

UPSERT_SQL = """
INSERT INTO retailers (eik, name, first_seen, last_seen)
SELECT eik, name, %(d)s, %(d)s FROM stg_retailers
ON CONFLICT (eik) DO UPDATE SET
    name = CASE WHEN EXCLUDED.last_seen >= retailers.last_seen THEN EXCLUDED.name ELSE retailers.name END,
    first_seen = LEAST(retailers.first_seen, EXCLUDED.first_seen),
    last_seen = GREATEST(retailers.last_seen, EXCLUDED.last_seen);

INSERT INTO locations (ekatte, is_verified)
SELECT DISTINCT ekatte, false FROM stg WHERE ekatte IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO stores (retailer_id, store_key, source_name, ekatte, is_online, first_seen, last_seen)
SELECT DISTINCT ON (r.id, s.store_key) r.id, s.store_key, s.store_name, s.ekatte, s.is_online, %(d)s, %(d)s
FROM stg s JOIN retailers r ON r.eik = s.retailer_eik
ORDER BY r.id, s.store_key, s.line_no
ON CONFLICT (retailer_id, store_key) DO UPDATE SET
    source_name = CASE WHEN EXCLUDED.last_seen >= stores.last_seen THEN EXCLUDED.source_name ELSE stores.source_name END,
    ekatte = COALESCE(CASE WHEN EXCLUDED.last_seen >= stores.last_seen THEN EXCLUDED.ekatte END, stores.ekatte),
    is_online = EXCLUDED.is_online,
    first_seen = LEAST(stores.first_seen, EXCLUDED.first_seen),
    last_seen = GREATEST(stores.last_seen, EXCLUDED.last_seen);

INSERT INTO retailer_products (retailer_id, retailer_code, source_name, category_id, pack_count, unit_qty,
                               total_qty, qty_unit, qty_basis, first_seen, last_seen)
SELECT DISTINCT ON (r.id, s.code) r.id, s.code, s.name, s.category, s.pack_count, s.unit_qty,
       s.total_qty, s.qty_unit, s.qty_basis, %(d)s, %(d)s
FROM stg s JOIN retailers r ON r.eik = s.retailer_eik
ORDER BY r.id, s.code, s.line_no
ON CONFLICT (retailer_id, retailer_code) DO UPDATE SET
    source_name = CASE WHEN EXCLUDED.last_seen >= retailer_products.last_seen THEN EXCLUDED.source_name ELSE retailer_products.source_name END,
    category_id = CASE WHEN EXCLUDED.last_seen >= retailer_products.last_seen THEN COALESCE(EXCLUDED.category_id, retailer_products.category_id) ELSE retailer_products.category_id END,
    pack_count = CASE WHEN retailer_products.qty_basis = 'manual' THEN retailer_products.pack_count ELSE EXCLUDED.pack_count END,
    unit_qty   = CASE WHEN retailer_products.qty_basis = 'manual' THEN retailer_products.unit_qty   ELSE EXCLUDED.unit_qty END,
    total_qty  = CASE WHEN retailer_products.qty_basis = 'manual' THEN retailer_products.total_qty  ELSE EXCLUDED.total_qty END,
    qty_unit   = CASE WHEN retailer_products.qty_basis = 'manual' THEN retailer_products.qty_unit   ELSE EXCLUDED.qty_unit END,
    qty_basis  = CASE WHEN retailer_products.qty_basis = 'manual' THEN 'manual' ELSE EXCLUDED.qty_basis END,
    first_seen = LEAST(retailer_products.first_seen, EXCLUDED.first_seen),
    last_seen = GREATEST(retailer_products.last_seen, EXCLUDED.last_seen);

INSERT INTO product_identifiers (retailer_product_id, id_type, value)
SELECT DISTINCT rp.id, 'ean13', s.ean
FROM stg s JOIN retailers r ON r.eik = s.retailer_eik
JOIN retailer_products rp ON rp.retailer_id = r.id AND rp.retailer_code = s.code
WHERE s.ean IS NOT NULL
ON CONFLICT DO NOTHING;
"""

OBS_SQL = """
SELECT ensure_price_partition(%(d)s);
DELETE FROM price_observations WHERE observation_date = %(d)s AND source_id = %(src)s;
INSERT INTO price_observations (observation_date, source_id, store_id, retailer_product_id,
                                regular_price, promo_price, currency, import_run_id)
SELECT %(d)s, %(src)s, st.id, rp.id, s.regular, s.promo, 'EUR', %(run)s
FROM stg s
JOIN retailers r ON r.eik = s.retailer_eik
JOIN stores st ON st.retailer_id = r.id AND st.store_key = s.store_key
JOIN retailer_products rp ON rp.retailer_id = r.id AND rp.retailer_code = s.code
ON CONFLICT DO NOTHING;

DELETE FROM price_aggregates WHERE observation_date = %(d)s AND source_id = %(src)s;
INSERT INTO price_aggregates (observation_date, source_id, retailer_product_id, ekatte, store_count, min_price,
                              max_price, min_regular_price, max_regular_price, promo_store_count, min_unit_price)
SELECT po.observation_date, po.source_id, po.retailer_product_id, st.ekatte, count(*),
       min(effective_price(po.regular_price, po.promo_price)), max(effective_price(po.regular_price, po.promo_price)),
       min(po.regular_price), max(po.regular_price), count(po.promo_price),
       round(min(effective_price(po.regular_price, po.promo_price)) / NULLIF(max(rp.total_qty), 0), 4)
FROM price_observations po
JOIN stores st ON st.id = po.store_id
JOIN retailer_products rp ON rp.id = po.retailer_product_id
WHERE po.observation_date = %(d)s AND po.source_id = %(src)s AND st.ekatte IS NOT NULL AND NOT st.is_online
GROUP BY po.observation_date, po.source_id, po.retailer_product_id, st.ekatte;
"""


def source_id(conn: psycopg.Connection, code: str) -> int:
    row = conn.execute("SELECT id FROM data_sources WHERE code = %s", (code,)).fetchone()
    if not row:
        raise RuntimeError(f"data source {code!r} not seeded; run 'migrate' first")
    return row[0]


def import_kzp_archive(dsn: str, zip_path: Path, observation_date: dt.date, url: str, sha: str, size: int,
                       force: bool = False) -> dict:
    t0 = time.monotonic()
    with psycopg.connect(dsn, autocommit=True) as conn:
        src = source_id(conn, kzp.SOURCE_CODE)
        raw_id = conn.execute(
            """INSERT INTO raw_files (source_id, url, storage_path, sha256, bytes, observation_date)
               VALUES (%s, %s, %s, %s, %s, %s)
               ON CONFLICT (source_id, sha256) DO UPDATE SET storage_path = EXCLUDED.storage_path
               RETURNING id""",
            (src, url, str(zip_path), sha, size, observation_date)).fetchone()[0]
        done = conn.execute("SELECT id FROM import_runs WHERE raw_file_id = %s AND status = 'success' LIMIT 1",
                            (raw_id,)).fetchone()
        if done and not force:
            run = conn.execute("""INSERT INTO import_runs (source_id, raw_file_id, observation_date, status, finished_at,
                                  stats) VALUES (%s, %s, %s, 'skipped', now(), %s) RETURNING id""",
                               (src, raw_id, observation_date,
                                json.dumps({"reason": f"already imported in run {done[0]}"}))).fetchone()[0]
            log.info("archive %s already imported (run %s); skipped", sha[:12], done[0])
            return {"status": "skipped", "run_id": run}
        run_id = conn.execute("""INSERT INTO import_runs (source_id, raw_file_id, observation_date)
                                 VALUES (%s, %s, %s) RETURNING id""", (src, raw_id, observation_date)).fetchone()[0]
        loose = {r[0] for r in conn.execute("SELECT id FROM categories WHERE is_loose")}

    stats: dict = {"files": 0, "lines": 0, "valid_rows": 0, "rejected_rows": 0, "issues": {}, "per_file": []}
    try:
        with psycopg.connect(dsn) as conn, conn.transaction():
            conn.execute(STAGING_DDL)
            counts: Counter = Counter()
            t_val = 0.0
            with conn.cursor() as cur:
                for m in kzp.read_members(zip_path):
                    tv = time.monotonic()
                    res = validate_member(m.data, loose)
                    t_val += time.monotonic() - tv
                    rejected = sum(v for k, v in res.counts.items() if _sev(k) == "error")
                    stats["files"] += 1
                    stats["lines"] += res.lines
                    stats["valid_rows"] += len(res.rows)
                    stats["rejected_rows"] += rejected
                    counts.update(res.counts)
                    stats["per_file"].append({"file": m.file_name, "eik": m.retailer_eik, "bytes": len(m.data),
                                              "lines": res.lines, "valid": len(res.rows), "rejected": rejected,
                                              "issues": dict(res.counts)})
                    cur.execute("INSERT INTO stg_retailers VALUES (%s, %s) ON CONFLICT (eik) DO NOTHING",
                                (m.retailer_eik, m.retailer_name))
                    with cur.copy(f"COPY stg ({', '.join(STG_COLUMNS)}) FROM STDIN") as cp:
                        for row in res.rows:
                            cp.write_row((m.retailer_eik, *row))
                    with cur.copy("COPY stg_issues FROM STDIN") as cp:
                        for sev, code, line_no, detail, raw in res.issues:
                            cp.write_row((m.retailer_eik, m.file_name, sev, code, line_no, detail, raw))
                t_load = time.monotonic()
                cur.execute("ANALYZE stg")
                before = _counts(cur)
                params = {"d": observation_date, "src": src, "run": run_id}
                for stmt in _statements(UPSERT_SQL + OBS_SQL):
                    cur.execute(stmt, params)
                after = _counts(cur)
                cur.execute("""INSERT INTO data_quality_issues (import_run_id, retailer_eik, file_name, line_no,
                               severity, code, detail, raw_line)
                               SELECT %s, retailer_eik, file_name, line_no, severity, code, detail, raw_line
                               FROM stg_issues""", (run_id,))
                cur.execute("""SELECT count(*), count(DISTINCT store_id), count(DISTINCT retailer_product_id)
                               FROM price_observations WHERE observation_date = %s AND source_id = %s""",
                            (observation_date, src))
                obs, obs_stores, obs_products = cur.fetchone()
                cur.execute("""SELECT count(*) FROM retailer_products rp
                               WHERE rp.last_seen = %s AND rp.category_id IS NULL""", (observation_date,))
                uncategorised = cur.fetchone()[0]
            stats.update({
                "issues": dict(counts), "observations": obs, "stores_with_prices": obs_stores,
                "articles_with_prices": obs_products, "uncategorised_articles": uncategorised,
                "new": {k: after[k] - before[k] for k in after},
                "seconds_validate": round(t_val, 1), "seconds_db": round(time.monotonic() - t_load, 1),
            })
    except Exception as exc:
        with psycopg.connect(dsn, autocommit=True) as conn:
            conn.execute("UPDATE import_runs SET status='failed', finished_at=now(), error=%s, stats=%s WHERE id=%s",
                         (repr(exc)[:4000], json.dumps(stats, default=str), run_id))
        raise
    stats["seconds_total"] = round(time.monotonic() - t0, 1)
    status = "success" if stats["valid_rows"] else "failed"
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute("UPDATE import_runs SET status=%s, finished_at=now(), stats=%s WHERE id=%s",
                     (status, json.dumps(stats, default=str), run_id))
    stats["run_id"] = run_id
    stats["status"] = status
    return stats


def _statements(sql: str) -> list[str]:
    """psycopg sends parameterised queries one statement at a time."""
    return [s.strip() for s in sql.split(";\n") if s.strip()]


def _sev(code: str) -> str:
    from .validate import SEVERITY
    return SEVERITY.get(code, "info")


def _counts(cur) -> dict:
    cur.execute("""SELECT (SELECT count(*) FROM retailers), (SELECT count(*) FROM stores),
                          (SELECT count(*) FROM retailer_products), (SELECT count(*) FROM locations)""")
    r = cur.fetchone()
    return {"retailers": r[0], "stores": r[1], "retailer_products": r[2], "locations": r[3]}
