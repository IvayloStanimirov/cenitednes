"""Romanian retail prices from Lidl Romania's published daily price list ("Prețurile la zi").

Lidl Romania publishes one national list of its current shelf prices as a PDF, linked from
https://www.lidl.ro/c/preturile-la-zi/s10019622:

- .../webPriceData/ro/preturiZilniceLidl.pdf

Columns: "Denumire comerciala | Gramaj | Categorie | Pret vanzare" (name with the brand in front, pack size,
category, price in lei). The prices are the same in every store, so there is no store to pick. Prices are
converted to euros with the European Central Bank's reference rate for the newest day on or before the list
date. Article -> group matching reuses the Croatian matcher (hrprices.match) with config/ro_groups.json.
"""

from __future__ import annotations

import datetime as dt
import io
import logging
import re
import urllib.parse
from dataclasses import dataclass
from typing import Callable

from . import kzp
from .hrprices import HrArticle, num

log = logging.getLogger(__name__)

MAX_BYTES = 30 * 1024 * 1024  # the PDF is ~1 MB
PAGE = "https://www.lidl.ro/c/preturile-la-zi/s10019622"
FALLBACK_URL = "https://www.lidl.ro/explore/assets/webPriceData/ro/preturiZilniceLidl.pdf"
ECB_URL = "https://data-api.ecb.europa.eu/service/data/EXR/D.RON.EUR.SP00.A?lastNObservations=10&format=csvdata"
STORE = "Национален ценоразпис на Lidl Румъния (еднакъв за всички магазини)"


@dataclass(frozen=True)
class RoList:
    date: str                  # YYYY-MM-DD of the list (the PDF's creation date)
    articles: list[HrArticle]  # prices in lei


def _get_bytes(url: str) -> bytes:
    return kzp.with_retries(kzp._get, url, attempts=3, base_delay=5.0, timeout=180, max_bytes=MAX_BYTES)


def _get_text(url: str) -> str:
    return _get_bytes(url).decode("utf-8", errors="replace")


def find_lidl(get: Callable[[str], str] = _get_text) -> str:
    """URL of the daily price PDF, as linked from the "Prețurile la zi" page (the fixed path when not found)."""
    try:
        m = re.search(r'["\']([^"\']*webPriceData/ro/[^"\']+\.pdf)["\']', get(PAGE), re.I)
    except Exception as exc:  # the file itself may still be reachable
        log.warning("RO lidl page: %s", exc)
        m = None
    return urllib.parse.urljoin(PAGE, m.group(1)) if m else FALLBACK_URL


_PRICE = re.compile(r"\d{1,3}(?:\.\d{3})*,\d{2}")
_PER_KG = re.compile(r"^per\s*kg$", re.I)
_PIECES = re.compile(r"^(\d+)\s*buc\.?$", re.I)


def parse_line(line: str) -> HrArticle | None:
    """One row of the layout text: name, pack size, category and price separated by runs of spaces."""
    cols = [c.strip() for c in re.split(r"\s{2,}", line.strip()) if c.strip()]
    if len(cols) < 4 or not _PRICE.fullmatch(cols[-1]):
        return None
    name = " ".join(cols[:-3])
    name = re.sub(r"^-\s+", "", name).strip()  # "- " = Lidl's own unbranded product
    gramaj = cols[-3]
    price = num(cols[-1])
    if not name or not price or name.lower().startswith("denumire"):
        return None
    if _PER_KG.match(gramaj):
        # weighed item: the price is per kg
        return HrArticle(name=name, brand="", code="", ean="", price=price, regular=price, promo=False,
                         qty=1.0, base="kg", unit_price=price)
    # the pack size goes into the name, where the matcher reads quantities ("500g", "1,5l") and counts
    # ("10buc", "8x200Foi"); the category column is dropped so its words never trigger a rule
    return HrArticle(name=f"{name} {gramaj}", brand="", code="", ean="", price=price, regular=price, promo=False,
                     qty=None, base="kom" if _PIECES.match(gramaj) else "", unit_price=None)


def pdf_date(creation: str | None) -> str:
    """"D:20261211085222+02'00'" (the PDF's CreationDate) -> "2026-12-11"."""
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", str(creation or ""))
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ""


def parse_pdf(data: bytes) -> RoList:
    from pypdf import PdfReader  # imported here: only this source needs it

    reader = PdfReader(io.BytesIO(data))
    arts: list[HrArticle] = []
    for page in reader.pages:
        for line in page.extract_text(extraction_mode="layout").splitlines():
            a = parse_line(line)
            if a:
                arts.append(a)
    if not arts:
        raise ValueError("no price rows in the Lidl RO file")
    meta = reader.metadata or {}
    return RoList(pdf_date(meta.get("/CreationDate")), arts)


# -- ECB reference rate ---------------------------------------------------------------------------------------
def parse_rates(csv_text: str) -> dict[str, float]:
    """day -> lei per euro, from the ECB data API's csvdata format."""
    lines = csv_text.strip().splitlines()
    if not lines:
        return {}
    head = lines[0].split(",")
    try:
        i_day, i_val = head.index("TIME_PERIOD"), head.index("OBS_VALUE")
    except ValueError:
        return {}
    out = {}
    for line in lines[1:]:
        cols = line.split(",")
        if len(cols) > max(i_day, i_val):
            v = num(cols[i_val])
            if v:
                out[cols[i_day]] = v
    return out


def eur_rate(day: dt.date, get: Callable[[str], str] = _get_text) -> tuple[float, str] | None:
    """(lei per euro, YYYY-MM-DD) of the newest ECB reference rate on or before `day`."""
    try:
        rates = parse_rates(get(ECB_URL))
    except Exception as exc:
        log.warning("ECB RON rate: %s", exc)
        return None
    ok = sorted((d, v) for d, v in rates.items() if d <= day.isoformat() and 3 < v < 10)  # RON ~5 per euro
    return (ok[-1][1], ok[-1][0]) if ok else None


def to_eur(a: HrArticle, rate: float) -> HrArticle:
    return HrArticle(name=a.name, brand=a.brand, code=a.code, ean=a.ean, price=a.price / rate, regular=a.regular / rate,
                     promo=a.promo, qty=a.qty, base=a.base, unit_price=a.unit_price / rate if a.unit_price else None)
