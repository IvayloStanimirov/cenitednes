"""Row validation for the KZP 7-column format (brief §12.3).

Severity: error = row rejected; warning = row kept, value corrected/ignored; info = counted only.
Every issue is counted in stats; at most MAX_STORED_PER_CODE example rows per file+code are stored.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal

from .csvparse import iter_lines, parse_line, repair_fully_quoted
from .normalise import (
    Quantity,
    clean_product_name,
    global_ean13,
    looks_online,
    normalise_ekatte,
    normalise_space,
    parse_price,
    parse_quantity,
    store_key,
)

EXPECTED_HEADER = ["Населено място", "Търговски обект", "Наименование на продукта", "Код на продукта",
                   "Категория", "Цена на дребно", "Цена в промоция"]
MAX_CATEGORY = 101
HIGH_PRICE = Decimal("500")
MAX_STORED_PER_CODE = 50

SEVERITY = {
    "BAD_COLUMN_COUNT": "error", "MISSING_STORE": "error", "MISSING_CODE": "error", "MISSING_NAME": "error",
    "PRICE_INVALID": "error", "PRICE_ZERO": "error",
    "HEADER_MISMATCH": "warning", "EKATTE_INVALID": "warning", "CATEGORY_INVALID": "warning",
    "PROMO_INVALID": "warning", "PROMO_NOT_LOWER": "warning", "DUPLICATE_CONFLICT": "warning",
    "PRICE_OUTLIER_HIGH": "warning",
    "PRICE_COMMA_DECIMAL": "info", "PRICE_EXCESS_PRECISION": "info", "DUPLICATE_ROW": "info",
    "QUOTE_REPAIRED": "info",
}


@dataclass
class FileResult:
    rows: list[tuple] = field(default_factory=list)
    issues: list[tuple] = field(default_factory=list)  # (severity, code, line_no, detail, raw_line)
    counts: Counter = field(default_factory=Counter)
    lines: int = 0


def validate_member(data: bytes, loose_categories: set[int]) -> FileResult:
    res = FileResult()
    seen: dict[tuple[str, str], tuple] = {}
    qty_cache: dict[tuple[str, int | None], tuple] = {}

    def issue(code: str, line_no: int, detail: str = "", raw: str = ""):
        res.counts[code] += 1
        if res.counts[code] <= MAX_STORED_PER_CODE:
            res.issues.append((SEVERITY[code], code, line_no, detail[:500], raw[:1000]))

    lines = iter_lines(data)
    header = next(lines, None)
    if header is None:
        return res
    hdr = [normalise_space(h.strip().strip('"')) for h in parse_line(header[1])]
    if hdr != EXPECTED_HEADER:
        issue("HEADER_MISMATCH", header[0], " | ".join(hdr), header[1])

    for line_no, line in lines:
        res.lines += 1
        f = parse_line(line)
        if len(f) != 7:
            repaired = repair_fully_quoted(line, 7)
            if repaired is None:
                issue("BAD_COLUMN_COUNT", line_no, f"{len(f)} columns", line)
                continue
            issue("QUOTE_REPAIRED", line_no, raw=line)
            f = repaired
        ek_raw, store_raw, name_raw, code_raw, cat_raw, reg_raw, promo_raw = f
        store = normalise_space(store_raw)
        name = clean_product_name(name_raw)
        code = code_raw.strip()
        if not store:
            issue("MISSING_STORE", line_no, raw=line); continue
        if not code:
            issue("MISSING_CODE", line_no, raw=line); continue
        if not name:
            issue("MISSING_NAME", line_no, raw=line); continue

        reg = parse_price(reg_raw)
        if reg is None:
            issue("PRICE_INVALID", line_no, f"regular={reg_raw!r}", line); continue
        if reg.value == 0:
            issue("PRICE_ZERO", line_no, raw=line); continue
        if reg.had_comma:
            issue("PRICE_COMMA_DECIMAL", line_no, raw=line)
        if reg.excess_precision:
            issue("PRICE_EXCESS_PRECISION", line_no, f"regular={reg_raw!r}", line)
        if reg.value > HIGH_PRICE:
            issue("PRICE_OUTLIER_HIGH", line_no, f"regular={reg.value}", line)

        promo_val = None
        if promo_raw.strip():
            promo = parse_price(promo_raw)
            if promo is None:
                issue("PROMO_INVALID", line_no, f"promo={promo_raw!r}", line)
            elif promo.value == 0:
                pass  # '0' is the common way of saying "no promotion"
            elif promo.value >= reg.value:
                issue("PROMO_NOT_LOWER", line_no, f"regular={reg.value} promo={promo.value}", line)
            else:
                promo_val = promo.value

        ekatte = normalise_ekatte(ek_raw)
        if ekatte is None:
            issue("EKATTE_INVALID", line_no, f"ekatte={ek_raw!r}", line)

        cat_s = cat_raw.strip()
        category = int(cat_s) if cat_s.isdigit() and 1 <= int(cat_s) <= MAX_CATEGORY else None
        if category is None:
            issue("CATEGORY_INVALID", line_no, f"category={cat_raw!r}", line)

        skey = store_key(store)
        k = (skey, code)
        if k in seen:
            prev = seen[k]
            if prev == (reg.value, promo_val):
                issue("DUPLICATE_ROW", line_no, raw=line)
            else:
                issue("DUPLICATE_CONFLICT", line_no, f"kept {prev}, dropped {(reg.value, promo_val)}", line)
            continue
        seen[k] = (reg.value, promo_val)

        qk = (name, category)
        if qk not in qty_cache:
            q = parse_quantity(name)
            basis = "parsed_name" if q else None
            if q is None and category in loose_categories:
                q, basis = Quantity(1, Decimal(1), "kg"), "category_loose"
            qty_cache[qk] = (q.pack_count, q.unit_qty, q.total, q.unit, basis) if q else (None,) * 5

        res.rows.append((ekatte, skey, store, looks_online(store), code, name, category,
                         reg.value, promo_val, *qty_cache[qk], global_ean13(code), line_no))
    return res
