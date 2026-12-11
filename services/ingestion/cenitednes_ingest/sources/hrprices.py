"""Croatian retail prices from the chains' official daily price lists (Odluka o objavi cjenika, NN 75/2025).

Since 2025 every Croatian retailer must publish, each day, one machine-readable price list per store on
its website. We read ONE store per chain in Zagreb per day (the chains price nationally or nearly so),
only from the public pages their robots.txt allows:

- Lidl:     https://www.lidl.hr/c/cijene/s10073252           -> links to one CSV per store
- Kaufland: https://www.kaufland.hr/akcije-novosti/popis-mpc.html -> JSON asset list -> CSV per store
- Konzum:   https://www.konzum.hr/cjenici?date=YYYY-MM-DD&page=N -> CloudFront CSV per store

Each chain uses its own columns; ``parse_csv`` maps them to ``HrArticle``. Article -> product group
matching uses config/hr_groups.json (Croatian name rules for our tracked groups).
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
import time
import urllib.parse
from dataclasses import asdict, dataclass
from typing import Callable

from . import kzp

log = logging.getLogger(__name__)

MAX_BYTES = 30 * 1024 * 1024
PAUSE_SECONDS = 1.0
UA_NOTE = kzp.USER_AGENT


@dataclass(frozen=True)
class HrArticle:
    name: str
    brand: str
    code: str
    ean: str
    price: float            # effective shelf price (promo price when there is one)
    regular: float          # regular price
    promo: bool
    qty: float | None       # in base units (kg, l) as declared by the chain, None if unknown
    base: str               # "kg" | "l" | "kom" | ""
    unit_price: float | None  # chain's declared price per base unit


@dataclass(frozen=True)
class StoreFile:
    chain: str
    store: str              # human-readable store label
    url: str                # the official CSV (the proof link)
    date: str               # YYYY-MM-DD in the file name


def num(text: str | None) -> float | None:
    s = (text or "").strip().replace(" ", "").replace(" ", "").replace("€", "")
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    else:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def _base(unit_text: str) -> str:
    u = (unit_text or "").lower()
    if re.search(r"\bkg\b|\(1 ?kg\)|^g\b|^kg", u):
        return "kg"
    if re.search(r"\bl\b|\(1 ?l\)|^ml\b|^l$|lit", u):
        return "l"
    if re.search(r"kom|^ko$|kos", u):
        return "kom"
    return ""


# -- per-chain CSV mapping ----------------------------------------------------------------------------------
def _rows(text: str, delimiter: str) -> list[dict[str, str]]:
    text = text.lstrip("﻿")
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    return [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in reader]


def parse_lidl(text: str) -> list[HrArticle]:
    out = []
    for r in _rows(text, ";"):
        regular = num(r.get("MALOPRODAJNA_CIJENA_ROBE"))
        special = num(r.get("MPC_ZA_VRIJEME_POSEBNOG_OBLIKA_PRODAJE"))
        price = special or regular
        if not price:
            continue
        out.append(HrArticle(
            name=r.get("NAZIV_ROBE", ""), brand=r.get("MARKA_ROBE", ""), code=r.get("SIFRA_ROBE", ""),
            ean=r.get("EAN_BARKOD_ROBE") or r.get("BARKOD_ROBE", ""), price=price,
            regular=num(r.get("NAJNIZA_CIJENA_U_POSLJ_30_DANA")) if special and not regular else (regular or price),
            promo=bool(special), qty=num(r.get("NETO_KOLICINA")), base=_base(r.get("JEDINICA_MJERE", "")),
            unit_price=num(r.get("CIJENA_ZA_JEDINICIN_MJERE_ROBE"))))
    return out


def parse_kaufland(text: str) -> list[HrArticle]:
    out = []
    for r in _rows(text, "\t"):
        regular = num(r.get("maloprod.cijena(EUR)"))
        # "akc.cijena, A=akcija" holds only the flag "A"; the promo price itself is in "MPC poseb.oblik prod"
        flag = (r.get("akc.cijena, A=akcija") or "").strip().upper()
        special = num(r.get("MPC poseb.oblik prod")) or (num(flag) if flag not in ("", "A") else None)
        price = special or regular
        if not price:
            continue
        out.append(HrArticle(
            name=r.get("naziv proizvoda", ""), brand=r.get("marka proizvoda", ""), code=r.get("šifra proizvoda", ""),
            ean=r.get("barkod", ""), price=price, regular=regular or price, promo=bool(special) or flag == "A",
            qty=num(r.get("neto količina(KG)")), base=_base(r.get("jed.mj. (1 KOM/L/KG)", "")),
            unit_price=num(r.get("cijena jed.mj.(EUR)"))))
    return out


_KZ_QTY = re.compile(r"([\d.,]+)\s*([a-zA-Z]+)")


def parse_konzum(text: str) -> list[HrArticle]:
    out = []
    for r in _rows(text, ";"):
        price = num(r.get("MALOPRODAJNA CIJENA"))
        if not price:
            continue
        special = (r.get("POSEBAN OBLIK PRODAJE") or "").upper() not in ("", "NE")
        m = _KZ_QTY.match(r.get("NETO KOLIČINA", ""))
        qty = num(m.group(1)) if m else None
        base = _base(m.group(2) if m else r.get("JEDINICA MJERE", ""))
        if m and m.group(2).lower() in ("g", "ml") and qty:
            qty /= 1000
        out.append(HrArticle(
            name=r.get("NAZIV PROIZVODA", ""), brand=r.get("MARKA PROIZVODA", ""), code=r.get("ŠIFRA PROIZVODA", ""),
            ean=r.get("EAN BARKOD") or r.get("BARKOD", ""), price=price,
            regular=num(r.get("BAZNA CIJENA")) or price, promo=special, qty=qty, base=base,
            unit_price=num(r.get("CIJENA ZA JEDINICU MJERE"))))
    return out


PARSERS: dict[str, Callable[[str], list[HrArticle]]] = {
    "lidl": parse_lidl, "kaufland": parse_kaufland, "konzum": parse_konzum,
}
CHAIN_NAMES = {"lidl": "Lidl", "kaufland": "Kaufland", "konzum": "Konzum"}


# -- finding today's file for one Zagreb store --------------------------------------------------------------
def _get_text(url: str) -> str:
    data = kzp.with_retries(kzp._get, url, attempts=3, base_delay=5.0, timeout=90, max_bytes=MAX_BYTES)
    return data.decode("utf-8-sig", errors="replace")


def _abs(base: str, href: str) -> str:
    href = href.replace("&amp;", "&")
    url = urllib.parse.urljoin(base, href)
    parts = urllib.parse.urlsplit(url)
    return urllib.parse.urlunsplit(parts._replace(path=urllib.parse.quote(urllib.parse.unquote(parts.path), safe="/,")))


_DATE8 = re.compile(r"_(\d{4})(\d{2})(\d{2})_\d{4}")


def _file_date(name: str) -> str:
    m = _DATE8.search(name)
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ""


def _pick(candidates: list[tuple[str, str]], prefer: tuple[str, ...]) -> tuple[str, str] | None:
    """Newest file; among equals the first store whose label contains a preferred fragment."""
    if not candidates:
        return None
    newest = max(_file_date(c[0]) for c in candidates)
    same = [c for c in candidates if _file_date(c[0]) == newest]
    for p in prefer:
        for c in same:
            if p.lower() in c[0].lower():
                return c
    return sorted(same)[0]


_STORE_TYPES = {"supermarket", "hipermarket", "market", "diskont", "trgovina"}


def store_label(file_name: str) -> str:
    """"66089976432_Supermarket_269_Ulica Julija Knifera_10_10020_Zagreb_cjenik robe_1_20261211_0715"
    -> "Ulica Julija Knifera 10, 10020 Zagreb" (OIB, store type and internal store numbers dropped)."""
    parts = [p for p in file_name.split("_cjenik")[0].split("_") if p]
    if parts and re.fullmatch(r"\d{11}", parts[0]):
        parts = parts[1:]
    if parts and parts[0].lower() in _STORE_TYPES:
        parts = parts[1:]
    if len(parts) > 1 and parts[0].isdigit() and not parts[1].isdigit():
        parts = parts[1:]  # Lidl: internal store number before the street
    if len(parts) > 1 and parts[-1].isdigit() and not parts[-2].isdigit():
        parts = parts[:-1]  # Kaufland: internal store number after the town
    text = " ".join(parts)
    return re.sub(r"\s+(\d{5})\s+", r", \1 ", text) or file_name


def find_lidl(get: Callable[[str], str] = _get_text, prefer: tuple[str, ...] = ("Zagreb",)) -> StoreFile | None:
    index = "https://www.lidl.hr/c/cijene/s10073252"
    links = re.findall(r'href="([^"]+\.csv)"', get(index))
    cands = [(urllib.parse.unquote(h.rsplit("/", 1)[-1]), _abs(index, h)) for h in links]
    cands = [c for c in cands if "Zagreb" in c[0] and "Zagrebačka" not in c[0]] or cands
    hit = _pick(cands, prefer)
    return StoreFile("lidl", store_label(hit[0].removesuffix(".csv")), hit[1], _file_date(hit[0])) if hit else None


def find_kaufland(get: Callable[[str], str] = _get_text, prefer: tuple[str, ...] = ("Zagreb",)) -> StoreFile | None:
    base = "https://www.kaufland.hr"
    page = get(base + "/akcije-novosti/popis-mpc.html")
    m = re.search(r"dataUrlAssets(?:&#34;|&quot;|\")\s*:\s*(?:&#34;|&quot;|\")([^&\"]+)", page)
    if not m:
        raise ValueError("Kaufland: asset list URL not found")
    assets = json.loads(get(base + m.group(1)))
    cands = [(a["label"], _abs(base, a["path"])) for a in assets if a.get("label") and a.get("path")
             and a["label"].lower().endswith(".csv") and "Zagreb" in a["label"]]
    hit = _pick(cands, prefer)
    return StoreFile("kaufland", store_label(hit[0].removesuffix(".csv")), hit[1], _file_date(hit[0])) if hit else None


def find_konzum(date: str, get: Callable[[str], str] = _get_text, prefer: tuple[str, ...] = ("MAXI", "SUPER"),
                max_pages: int = 12) -> StoreFile | None:
    cands: list[tuple[str, str]] = []
    for page in range(1, max_pages + 1):
        html = get(f"https://www.konzum.hr/cjenici?date={date}&page={page}")
        links = set(re.findall(r'href="(https://[^"]+\.CSV)"', html, re.I))
        if not links:
            break
        cands += [(urllib.parse.unquote(h.rsplit("/", 1)[-1]), h) for h in links if "ZAGREB" in urllib.parse.unquote(h)]
        if cands:
            break
        time.sleep(PAUSE_SECONDS)
    if not cands:
        return None
    # "20261210-62226620908,SUPERMARKET,TURININA 11 10000 ZAGREB,MAXI-0440,ROBA,121332,20261210_0526.CSV"
    cands = [(n, u) for n, u in cands]
    for p in prefer:
        for n, u in sorted(cands):
            if f",{p}-" in n:
                parts = n.split(",")
                label = re.sub(r"\s+(\d{5})\s+", r", \1 ", parts[2].title()) if len(parts) > 2 else n
                return StoreFile("konzum", label, u, f"{n[:4]}-{n[4:6]}-{n[6:8]}")
    n, u = sorted(cands)[0]
    return StoreFile("konzum", n, u, f"{n[:4]}-{n[4:6]}-{n[6:8]}")


# -- matching ------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class HrRule:
    slug: str
    include: re.Pattern
    exclude: re.Pattern | None
    unit: str               # "kg" | "l" | "pc" (as our group)
    min_qty: float | None
    max_qty: float | None
    count: re.Pattern | None  # pieces in a pack, for unit "pc"
    note: str


def load_rules(path) -> list[HrRule]:
    cfg = json.loads(open(path, encoding="utf-8").read())
    out = []
    for slug, r in cfg["groups"].items():
        out.append(HrRule(slug, re.compile(r["include"], re.I), re.compile(r["exclude"], re.I) if r.get("exclude") else None,
                          r["unit"], r.get("min_qty"), r.get("max_qty"),
                          re.compile(r["count"], re.I) if r.get("count") else None, r.get("note", "")))
    return out


# catering packs (e.g. Konzum "... GASTRO") carry per-piece or trade prices; never compared
GLOBAL_EXCLUDE = re.compile(r"\bgastro\b", re.I)
# "cca 1,6 kg": sold by weight, the price is per kg and the name only gives an approximate pack weight
_APPROX = re.compile(r"\bc(?:c)?a\.?\s*\d", re.I)
_NAME_QTY = re.compile(r"(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|lit|ml|dl|cl)\b", re.I)
_PACK = re.compile(r"(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml)\b", re.I)
_SCALE = {"kg": 1, "g": 0.001, "gr": 0.001, "l": 1, "lit": 1, "ml": 0.001, "dl": 0.1, "cl": 0.01}


def name_qty(name: str) -> float | None:
    p = _PACK.search(name)
    if p:
        return int(p.group(1)) * float(p.group(2).replace(",", ".")) * _SCALE[p.group(3).lower()]
    m = _NAME_QTY.findall(name)
    if m:
        v, u = m[-1]
        return float(v.replace(",", ".")) * _SCALE[u.lower()]
    return None


def unit_price(a: HrArticle, rule: HrRule) -> tuple[float, float] | None:
    """(price per kg / l / piece, quantity in that unit) or None when it cannot be determined."""
    if rule.unit == "pc":
        m = rule.count.search(a.name) if rule.count else None
        n = int(m.group(1)) if m else None
        return (a.price / n, n) if n else None
    qty = a.qty if a.qty and a.base in ("kg", "l", "") and 0.005 < a.qty < 30 else None
    nq = None if _APPROX.search(a.name) else name_qty(a.name)
    if qty and nq is None and a.unit_price and a.base == rule.unit and abs(a.price / qty - a.unit_price) > 0.02 * a.unit_price:
        # the legally required price per kg / l wins over a quantity column that disagrees with it
        # (Lidl declares its 1 l milk as "1,03 l" — the weight — but prices it at 0,99 €/l)
        qty = round(a.price / a.unit_price, 3)
    if nq and (qty is None or abs(nq - qty) / nq > 0.15):
        qty = nq  # the name is more specific than a rounded/ wrongly-scaled quantity column
    if not qty:
        return None
    if rule.min_qty is not None and qty < rule.min_qty - 1e-9:
        return None
    if rule.max_qty is not None and qty > rule.max_qty + 1e-9:
        return None
    return a.price / qty, qty


def match(articles: list[HrArticle], rule: HrRule) -> list[dict]:
    out = []
    for a in articles:
        text = f"{a.name} {a.brand}"
        if GLOBAL_EXCLUDE.search(text) or not rule.include.search(text) or (rule.exclude and rule.exclude.search(text)):
            continue
        up = unit_price(a, rule)
        if up is None:
            continue
        out.append({**asdict(a), "unit_price": round(up[0], 4), "qty": round(up[1], 4)})
    out.sort(key=lambda x: (x["unit_price"], x["name"]))
    return out
