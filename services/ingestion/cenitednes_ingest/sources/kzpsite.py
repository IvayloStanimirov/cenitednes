"""The public KZP comparison pages (https://kolkostruva.bg/compare) as a cross-check of our prices.

For one settlement (``city`` = EKATTE without leading zeros) and one KZP product group (``set``)
the page lists every chain that reported there, as the legal entity named in its KZP file
(e.g. "КОМЕ СВА (КОМЕ ООД)"), with its lowest price "Вчера" and "Днес" and a link
``&account=<id>`` to the chain's stores. Prices are rendered into the HTML on the server.
robots.txt allows crawling; requests are serial with a pause between them.
"""

from __future__ import annotations

import html
import logging
import re
import time
from dataclasses import asdict, dataclass
from typing import Callable

from . import kzp

log = logging.getLogger(__name__)

COMPARE_URL = "https://kolkostruva.bg/compare?city={city}&set={set}"
PAUSE_SECONDS = 0.4
MAX_PAGE_BYTES = 5 * 1024 * 1024

# one block per chain row: the link with its account id up to the next row link
_ROW_START = re.compile(r'<a href="/compare\?city=(\d+)&amp;set=(\d+)&amp;account=(\d+)"')
_NAME = re.compile(r'price-list__name">\s*([^<]+?)\s*</p>')
_POS = re.compile(r'price-list__position">.*?</span>\s*(\d+)\s*</p>', re.S)
_DAY_PRICE = r'{label}\s*</p>\s*<p class="price([^"]*)">\s*([\d.]+)\s*EUR'


@dataclass(frozen=True)
class KzpRow:
    pos: int
    account: str
    name: str
    today: float | None
    yesterday: float | None
    promo_today: bool


def parse_compare(page: str) -> list[KzpRow]:
    """Chain rows of one compare page, in the page's order (cheapest first)."""
    starts = list(_ROW_START.finditer(page))
    rows: list[KzpRow] = []
    for i, m in enumerate(starts):
        block = page[m.start(): starts[i + 1].start() if i + 1 < len(starts) else len(page)]
        name = _NAME.search(block)
        if not name:
            continue
        pos = _POS.search(block)
        today = re.search(_DAY_PRICE.format(label="Днес"), block)
        yesterday = re.search(_DAY_PRICE.format(label="Вчера"), block)
        rows.append(KzpRow(
            pos=int(pos.group(1)) if pos else i + 1,
            account=m.group(3),
            name=html.unescape(name.group(1)).strip(),
            today=float(today.group(2)) if today else None,
            yesterday=float(yesterday.group(2)) if yesterday else None,
            promo_today=bool(today and "promotion" in today.group(1)),
        ))
    return rows


class SiteUnavailable(RuntimeError):
    """Several pages in a row failed: stop asking (the cross-check is skipped for this run)."""


MAX_CONSECUTIVE_FAILURES = 3


def fetch_compare(city: str, kzp_set: int) -> list[KzpRow]:
    url = COMPARE_URL.format(city=int(city), set=int(kzp_set))
    data = kzp.with_retries(kzp._get, url, attempts=2, base_delay=3.0, timeout=30, max_bytes=MAX_PAGE_BYTES)
    return parse_compare(data.decode("utf-8", errors="replace"))


Fetcher = Callable[[str, int], list[KzpRow]]


def fetch_city(city: str, sets: dict[str, int], fetch: Fetcher = fetch_compare,
               pause: float = PAUSE_SECONDS) -> dict[str, list[dict] | None]:
    """{group slug: rows as dicts, or None when that page could not be read}.

    Raises SiteUnavailable after MAX_CONSECUTIVE_FAILURES failed pages in a row; any other
    error only marks that page as missing (a cross-check must never break the data job).
    """
    out: dict[str, list[dict] | None] = {}
    failures = 0
    for n, (slug, kzp_set) in enumerate(sorted(sets.items())):
        if n and pause:
            time.sleep(pause)
        try:
            out[slug] = [asdict(r) for r in fetch(city, kzp_set)]
            failures = 0
        except Exception as exc:
            log.warning("kolkostruva.bg compare city=%s set=%s failed: %s", city, kzp_set, exc)
            out[slug] = None
            failures += 1
            if failures >= MAX_CONSECUTIVE_FAILURES:
                raise SiteUnavailable(f"{failures} kolkostruva.bg pages failed in a row") from exc
    return out
