"""Serbian retail prices from the chains' official price lists (Pravilnik o uslovima, sadržaju i načinu
objavljivanja cenovnika, Sl. glasnik RS 76/2026; in force since 1 September 2026).

Every large Serbian retailer must publish its current price list for each store in a standard CSV. Today we
read Lidl Srbija, whose website links one file with every store's list:

- https://www.lidl.rs/ -> .../webPriceData/rs/Lidl_cenovnik_proizvoda_po_prodavnicama.csv

The file is grouped by store ("====== FILIJALA: 105  Beograd - ... ======" header lines), uses ";" and
decimal commas, and mixes UTF-8 and Windows-1250 lines. We keep ONE Belgrade store (the one with the
largest assortment). Prices are in dinars; they are converted to euros with the official middle rate of
the National Bank of Serbia (NBS) for the same day. Article -> group matching reuses the Croatian matcher
(hrprices.match) with config/rs_groups.json (Serbian name rules).
"""

from __future__ import annotations

import datetime as dt
import logging
import re
import unicodedata
import urllib.parse
from dataclasses import dataclass
from typing import Callable

from . import kzp
from .hrprices import HrArticle, num

log = logging.getLogger(__name__)

MAX_BYTES = 80 * 1024 * 1024  # the all-stores file is ~30 MB
HOME = "https://www.lidl.rs/"
FALLBACK_URL = "https://www.lidl.rs/explore/assets/webPriceData/rs/Lidl_cenovnik_proizvoda_po_prodavnicama.csv"
NBS_URL = ("https://webappcenter.nbs.rs/ExchangeRateWebApp/ExchangeRate/IndexByDate"
           "?isSearchExecuted=true&Date={date}&ExchangeRateListTypeID=3")


@dataclass(frozen=True)
class RsStore:
    number: str
    label: str              # "Kneza Višeslava 61v, Beograd"
    date: str               # YYYY-MM-DD of the store's price list
    articles: list[HrArticle]  # prices in dinars


def _get_bytes(url: str) -> bytes:
    return kzp.with_retries(kzp._get, url, attempts=3, base_delay=5.0, timeout=180, max_bytes=MAX_BYTES)


def _get_text(url: str) -> str:
    return _get_bytes(url).decode("utf-8", errors="replace")


def find_lidl(get: Callable[[str], str] = _get_text) -> str:
    """URL of the all-stores price list, as linked from the home page (the fixed path when not found)."""
    try:
        m = re.search(r'href="([^"]*webPriceData/rs/[^"]+\.csv)"', get(HOME), re.I)
    except Exception as exc:  # the file itself may still be reachable
        log.warning("RS lidl home page: %s", exc)
        m = None
    return urllib.parse.urljoin(HOME, m.group(1)) if m else FALLBACK_URL


def decode_lines(data: bytes) -> list[str]:
    """Each line as UTF-8 when valid, else Windows-1250; composed to NFC (the file has combining accents)."""
    out = []
    for raw in data.split(b"\n"):
        try:
            s = raw.decode("utf-8")
        except UnicodeDecodeError:
            s = raw.decode("cp1250", errors="replace")
        out.append(unicodedata.normalize("NFC", s.rstrip("\r").lstrip("﻿")))
    return out


_STORE = re.compile(r"FILIJALA:\s*(\d+)\s+(.*?)\s*=+\s*;?")
# "ca. 650g", "cca 950g", "ca.150-165g": sold by weight; Lidl gives the price per kg in the price column
_APPROX = re.compile(r"\bc(?:c)?a\.?\s*\d", re.I)


def _date(text: str) -> str:
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})", text.strip())
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""


def _active(start: str, end: str, day: str) -> bool:
    a, b = _date(start), _date(end)
    return (not a or a <= day) and (not b or day <= b)


def parse_row(cols: list[str], day: str) -> HrArticle | None:
    """cols: store; name; brand; barcode; unit; list date; regular; unit price; promo; promo from; promo to; VAT."""
    if len(cols) < 8:
        return None
    name, brand, ean, unit = cols[1].strip(), cols[2].strip(), cols[3].strip().lstrip("'"), cols[4].strip().lower()
    regular = num(cols[6])
    per_unit = num(cols[7])
    promo_price = num(cols[8]) if len(cols) > 8 else None
    if not regular or not name:
        return None
    promo = bool(promo_price) and promo_price < regular and _active(cols[9] if len(cols) > 9 else "",
                                                                     cols[10] if len(cols) > 10 else "", day)
    price = promo_price if promo else regular
    if per_unit and promo and regular:
        per_unit = per_unit * price / regular
    base, qty = "", None
    if unit in ("kg", "g"):
        base = "kg"
    elif unit in ("l", "ml"):
        base = "l"
    elif unit.startswith("kom"):
        base = "kom"
    if base in ("kg", "l") and per_unit:
        qty = round(price / per_unit, 4)
    elif base == "kom" and _APPROX.search(name):
        # weighed item: the price is per kg (hrprices.unit_price ignores the approximate weight in the name)
        base, qty, per_unit = "kg", 1.0, price
    return HrArticle(name=name, brand="" if brand.upper() == "RM NIJE DEFINISANA" else brand, code=ean, ean=ean,
                     price=price, regular=regular, promo=promo, qty=qty, base=base, unit_price=per_unit)


def parse_stores(data: bytes, prefer: str = "Beograd") -> RsStore:
    """The store whose label contains `prefer` (else any) with the most articles."""
    lines = decode_lines(data)
    labels: dict[str, str] = {}
    rows: dict[str, list[list[str]]] = {}
    for line in lines:
        m = _STORE.search(line)
        if m:
            labels[m.group(1)] = m.group(2)
            continue
        cols = line.split(";")
        if len(cols) >= 8 and cols[0].strip().isdigit():
            rows.setdefault(cols[0].strip(), []).append(cols)
    if not rows:
        raise ValueError("no store rows in the Lidl RS file")
    pool = [s for s in rows if prefer.lower() in labels.get(s, "").lower()] or list(rows)
    number = max(pool, key=lambda s: (len(rows[s]), -int(s)))
    day = max((_date(c[5]) for c in rows[number]), default="")
    arts = [a for a in (parse_row(c, day) for c in rows[number]) if a]
    return RsStore(number, store_label(labels.get(number, number)), day, arts)


def store_label(text: str) -> str:
    """"Beograd - Kneza Višeslava , Kneza Višeslava 61v , Beograd" -> "Kneza Višeslava 61v, Beograd"."""
    parts = [p.strip() for p in text.split(",") if p.strip()]
    return ", ".join(parts[1:]) if len(parts) >= 3 else text.strip()


# -- NBS official middle rate ---------------------------------------------------------------------------------
_EUR = re.compile(r"<td>\s*EUR\s*</td>\s*<td>\s*978\s*</td>\s*<td>[^<]*</td>\s*<td>\s*(\d+)\s*</td>\s*<td>\s*([\d.,]+)\s*</td>",
                  re.I)


def parse_rate(html: str) -> float | None:
    m = _EUR.search(html)
    if not m:
        return None
    v = num(m.group(2))
    return v / int(m.group(1)) if v else None


def eur_rate(day: dt.date, get: Callable[[str], str] = _get_text, back: int = 7) -> tuple[float, str] | None:
    """(dinars per euro, YYYY-MM-DD) of the newest NBS list on or before `day` (none on weekends/holidays)."""
    for i in range(back + 1):
        d = day - dt.timedelta(days=i)
        try:
            rate = parse_rate(get(NBS_URL.format(date=d.strftime("%d.%m.%Y"))))
        except Exception as exc:
            log.warning("NBS rate %s: %s", d, exc)
            rate = None
        if rate and 50 < rate < 300:  # sanity: RSD has been ~117 per euro for years
            return rate, d.isoformat()
    return None


def to_eur(a: HrArticle, rate: float) -> HrArticle:
    return HrArticle(name=a.name, brand=a.brand, code=a.code, ean=a.ean, price=a.price / rate, regular=a.regular / rate,
                     promo=a.promo, qty=a.qty, base=a.base, unit_price=a.unit_price / rate if a.unit_price else None)
