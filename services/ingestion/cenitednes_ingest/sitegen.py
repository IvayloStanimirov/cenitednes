"""Static-site data generator (contract: docs/site-data-contract.md).

One KZP daily archive -> curated offers for the tracked groups -> per-chain snapshots
(``<state>/state/chains/*.json``) -> contract files in ``<out>`` (index.json, groups/, history/)
plus change-only price history in ``<state>/history``. Stdlib only, no database.

Processing order matters: a date older than the newest processed date is refused,
re-processing the newest date is idempotent (its history rows are replaced).
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import json
import logging
import re
import shutil
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Iterable
from zoneinfo import ZoneInfo

from .normalise import _UNITS, parse_quantity
from .sources import kzp, kzpsite
from .validate import validate_member

log = logging.getLogger(__name__)

CONTRACT_VERSION = 2
STALE_DAYS = 7
HISTORY_DAYS = 365
TOP_OFFERS = 3
NATIONAL = "BG"
SOFIA_TZ = ZoneInfo("Europe/Sofia")
FOUR_DP = Decimal("0.0001")
UNIT_LABEL = {"kg": "кг", "l": "л", "pc": "бр."}
SOURCE = {"name": "КЗП — „Колко струва“ (отворени данни)", "url": "https://kolkostruva.bg/opendata"}


class SiteGenError(RuntimeError):
    """A refused or impossible run (e.g. date older than the processed state)."""


# ------------------------------------------------------------------ transliteration
_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ж": "zh", "з": "z", "и": "i", "й": "y",
    "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sht", "ъ": "a", "ь": "y", "ю": "yu", "я": "ya",
}
_IA_END_RE = re.compile(r"ия(?![а-я])")


def transliterate(text: str) -> str:
    """Official Bulgarian transliteration (Закон за транслитерацията), lower-case; word-final 'ия' -> 'ia'."""
    s = _IA_END_RE.sub("ia", text.lower())
    return "".join(_TRANSLIT.get(ch, ch) for ch in s)


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", transliterate(text)).strip("-")


# ------------------------------------------------------------------ configuration
@dataclass
class Group:
    slug: str
    name: str
    description: str
    category: str
    category_slug: str
    kzp_category: int
    unit: str
    qty_mode: str = "pack"  # pack | per_kg
    min_total_qty: Decimal | None = None
    max_total_qty: Decimal | None = None
    min_unit_price: Decimal | None = None
    max_unit_price: Decimal | None = None
    include_re: re.Pattern | None = None
    exclude_re: re.Pattern | None = None
    pct_range: tuple[Decimal, Decimal] | None = None
    multipack_re: re.Pattern | None = None
    multipack_count: int = 1
    approx_weight_per_kg: bool = True

    @property
    def unit_label(self) -> str:
        return UNIT_LABEL[self.unit]


@dataclass
class Config:
    groups: list[Group]
    exclude_eiks: set[str]
    chain_names: dict[str, str]

    def by_category(self) -> dict[int, Group]:
        return {g.kzp_category: g for g in self.groups}


def _dec(v) -> Decimal | None:
    return None if v is None else Decimal(str(v))


def _re(v: str | None) -> re.Pattern | None:
    return re.compile(v, re.IGNORECASE) if v else None


def load_config(path: Path) -> Config:
    raw = json.loads(path.read_text(encoding="utf-8"))
    defaults = raw.get("defaults", {})
    groups = []
    for g in raw["groups"]:
        pct = g.get("pct_range")
        groups.append(Group(
            slug=g["slug"], name=g["name"], description=g["description"], category=g["category"],
            category_slug=g["category_slug"], kzp_category=int(g["kzp_category"]), unit=g["unit"],
            qty_mode=g.get("qty_mode", "pack"),
            min_total_qty=_dec(g.get("min_total_qty")), max_total_qty=_dec(g.get("max_total_qty")),
            min_unit_price=_dec(g.get("min_unit_price")), max_unit_price=_dec(g.get("max_unit_price")),
            include_re=_re(g.get("include_name_regex")), exclude_re=_re(g.get("exclude_name_regex")),
            pct_range=(Decimal(str(pct[0])), Decimal(str(pct[1]))) if pct else None,
            multipack_re=_re(g.get("multipack_regex")), multipack_count=int(g.get("multipack_count", 1)),
            approx_weight_per_kg=g.get("approx_weight_per_kg", defaults.get("approx_weight_per_kg", True)),
        ))
    slugs = [g.slug for g in groups]
    if len(set(slugs)) != len(slugs) or len({g.kzp_category for g in groups}) != len(groups):
        raise ValueError("duplicate group slug or kzp_category in config")
    for g in groups:
        if g.unit not in UNIT_LABEL or g.qty_mode not in ("pack", "per_kg"):
            raise ValueError(f"{g.slug}: bad unit or qty_mode")
    chains = {k: v for k, v in raw.get("chains", {}).items() if not k.startswith("_")}
    return Config(groups, {r["eik"] for r in raw.get("exclude_retailers", [])}, chains)


# ------------------------------------------------------------------ curation
_PCT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
_NUM = r"(\d+(?:[.,]\d+)?)"
_UNIT_ALT = "|".join(sorted(map(re.escape, _UNITS), key=len, reverse=True))
_PLUS_RE = re.compile(rf"(?<![\w.,]){_NUM}\s*\+\s*{_NUM}\s*({_UNIT_ALT})(?![^\W\d_])", re.IGNORECASE)
# "ХЛЯБ 0.650", "кайма ... 0,500": a unit-less 0.xxx weight is kilograms
_BARE_KG_RE = re.compile(r"(?<![\d.,])0[.,]\d{2,3}(?![\d.,%])")
_SPACED_DECIMAL_RE = re.compile(r"(\d[.,])\s+(\d)")
# any "<number><unit>" not glued to a preceding number ("1-3г.400гр" yields 3 г and 400 гр)
_ANY_QTY_RE = re.compile(rf"(?<![\d,])(?<!\d\.){_NUM}\s*({_UNIT_ALT})(?![^\W\d_])", re.IGNORECASE)
# a size glued to a word or punctuation, which parse_quantity skips on purpose:
# 'масло125г', 'UHT.3,5%.1л.', 'Яйца ... L10бр', 'целул.3пл.8 бр.' (not part of a decimal like '1.5л')
_GLUED_QTY_RE = re.compile(rf"(?<!\d)(?<!\d[.,]){_NUM}\s*({_UNIT_ALT})(?![^\W\d_])", re.IGNORECASE)


def _glued_quantity(group: Group, name: str) -> Decimal | None:
    """The single size in the group unit written in the name (glued forms allowed), else None."""
    vals = set()
    for m in _GLUED_QTY_RE.finditer(name):
        u, factor = _UNITS[m.group(2).lower()]
        if u == group.unit:
            vals.add((Decimal(m.group(1).replace(",", ".")) * factor).normalize())
    return vals.pop() if len(vals) == 1 else None


# 'КАШКАВАЛ ... ЗА КГ', 'вак.,кг', 'РАЗФ. / КГ': the unit alone, no number -> the price is per kg
_NAMED_KG_RE = re.compile(r"(?<![^\W\d_])(?<!\d)(?<!\d\s)(?:кг|kg)(?![^\W\d_])", re.IGNORECASE)


# ------------------------------------------------------------------ per-article size overrides
OVERRIDE_EVIDENCE = {
    "kzp_group": "the KZP group defines a single size and nearly all sized articles in it have that size",
    "name": "the size is written in the article name in a form the parser cannot read",
    "same_code": "the same retailer code is listed elsewhere with a stated size",
    "price_and_name": "the name strongly implies the size and the price makes only that size plausible",
    "ambiguous": "exclude: the parsed size or pricing basis cannot be established (needs \"exclude\": true)",
}


@dataclass(frozen=True)
class SizeOverride:
    qty: Decimal | None  # None = exclude the article (its size/pricing basis is uncertain)
    unit: str | None
    pack: int
    group: str | None


def load_size_overrides(path: Path | None, group_slugs: set[str] | None = None) -> dict[tuple[str, str], SizeOverride]:
    """config/size_overrides.json -> {(chain slug or EIK, retailer code): SizeOverride}. Missing file -> {}."""
    if path is None or not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    out: dict[tuple[str, str], SizeOverride] = {}
    for i, e in enumerate(raw.get("overrides", [])):
        where = f"{path.name} entry {i + 1}"
        owners = [k for k in ("chain", "eik") if e.get(k)]
        if len(owners) != 1 or not e.get("code"):
            raise ValueError(f"{where}: needs exactly one of chain/eik, and code")
        if e.get("evidence") not in OVERRIDE_EVIDENCE:
            raise ValueError(f"{where}: evidence must be one of {sorted(OVERRIDE_EVIDENCE)}")
        if e.get("exclude"):
            if e["evidence"] != "ambiguous" or not e.get("note") or "qty" in e:
                raise ValueError(f"{where}: an exclusion needs evidence 'ambiguous', a note and no qty")
            qty, unit, pack = None, None, 1
        else:
            if e["evidence"] == "ambiguous":
                raise ValueError(f"{where}: evidence 'ambiguous' is only for exclusions")
            qty, unit, pack = Decimal(str(e["qty"])), e["unit"], int(e.get("pack", 1))
            if unit not in UNIT_LABEL or qty <= 0 or pack < 1:
                raise ValueError(f"{where}: bad qty/unit/pack")
            qty = qty.normalize()
        group = e.get("group")
        if group_slugs is not None and group is not None and group not in group_slugs:
            raise ValueError(f"{where}: unknown group {group!r}")
        key = (str(e[owners[0]]), str(e["code"]))
        if key in out:
            raise ValueError(f"{where}: duplicate override for {key}")
        out[key] = SizeOverride(qty, unit, pack, group)
    return out


# ------------------------------------------------------------------ price review (admin page)
# Articles whose national unit price is far from their group's national median are listed in
# review.json for the admin page (/admin). Two levels, as a ratio to the median:
#   flagged - below REVIEW_LOW or above REVIEW_HIGH: still shown on the site, waiting for a look;
#   held    - below REVIEW_HOLD_LOW or above REVIEW_HOLD_HIGH: hidden from the site until approved.
# A rejected article is never shown. Decisions live in config/review_decisions.json (the admin
# page commits them via the GitHub API). Real own-brand prices often sit at 30-40% of a median,
# so the hold band is deliberately narrow.
REVIEW_LOW = Decimal("0.35")
REVIEW_HIGH = Decimal("4")
REVIEW_HOLD_LOW = Decimal("0.25")
REVIEW_HOLD_HIGH = Decimal("5")
REVIEW_DRIFT = Decimal("0.25")  # an approved outlier whose unit price moved more than 25% is reviewed again
REVIEW_MIN_ARTICLES = 5         # no median test for groups with fewer articles nationally
DECISIONS = ("approved", "rejected")


@dataclass(frozen=True)
class Decision:
    decision: str                 # approved | rejected
    unit_price: Decimal | None    # the unit price the admin saw (approvals are re-checked against it)


def load_review_decisions(path: Path | None, group_slugs: set[str] | None = None
                          ) -> dict[tuple[str, str, str], Decision]:
    """config/review_decisions.json -> {(chain slug, group slug, retailer code): Decision}. Missing file -> {}."""
    if path is None or not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    out: dict[tuple[str, str, str], Decision] = {}
    for i, e in enumerate(raw.get("decisions", [])):
        where = f"{path.name} entry {i + 1}"
        if not (e.get("chain") and e.get("group") and e.get("code")) or e.get("decision") not in DECISIONS:
            raise ValueError(f"{where}: needs chain, group, code and decision ({'/'.join(DECISIONS)})")
        if group_slugs is not None and e["group"] not in group_slugs:
            log.warning("%s: unknown group %r (ignored)", where, e["group"])
            continue
        key = (str(e["chain"]), str(e["group"]), str(e["code"]))
        if key in out:
            raise ValueError(f"{where}: duplicate decision for {key}")
        out[key] = Decision(e["decision"], _dec(e.get("unit_price")))
    return out


def review_reason(unit_price: Decimal, median: Decimal, decision: Decision | None) -> tuple[str, bool] | None:
    """(reason 'low' | 'high' | 'changed', held) when the article needs an admin's look, else None."""
    if decision is not None and decision.decision == "rejected":
        return None  # handled by the caller: never shown, never queued
    ratio = unit_price / median
    outlier = "low" if ratio < REVIEW_LOW else "high" if ratio > REVIEW_HIGH else None
    if outlier is None:
        return None
    held = ratio < REVIEW_HOLD_LOW or ratio > REVIEW_HOLD_HIGH
    if decision is None:
        return outlier, held
    ref = decision.unit_price
    if ref and abs(unit_price - ref) / ref > REVIEW_DRIFT:
        return "changed", held
    return None


def name_passes(group: Group, name: str) -> bool:
    """Name-based curation: include/exclude regexes and the fat-percentage band."""
    if group.include_re and not group.include_re.search(name):
        return False
    if group.exclude_re and group.exclude_re.search(name):
        return False
    if group.pct_range:
        lo, hi = group.pct_range
        for m in _PCT_RE.finditer(name):
            v = Decimal(m.group(1).replace(",", "."))
            if not lo <= v <= hi:
                return False
    return True


@dataclass(frozen=True)
class Qty:
    total: Decimal
    unit: str
    pack_count: int
    basis: str


def _in_range(group: Group, total: Decimal) -> bool:
    return ((group.min_total_qty is None or total >= group.min_total_qty)
            and (group.max_total_qty is None or total <= group.max_total_qty))


def resolve_quantity(group: Group, name: str, parsed: tuple) -> Qty | None:
    """Pack size in the group unit, correcting known retailer conventions.

    ``parsed`` is validate_member's (pack_count, unit_qty, total_qty, qty_unit, qty_basis).
    - '~400 г' / '~8 кг' (variable weight) is priced per kg in every observed file.
    - per_kg groups (meat, fish, loose cheese): the price is per kg; a stated weight >= 1 kg
      is the container/grading size ('кофа 8 кг', '300/500'), a stated weight < 1 kg is a pack.
    - a unit-less '0.650' in a kg group is a weight in kg (only when nothing else was parsed).
    - '400+100 г' promo packs are summed; '1. 5 Л' spacing is repaired; '0.250 гр' (kg written
      with a gram sign) is scaled x1000; multipacks named 'стек'/'6 бр' are multiplied.
    - a size glued to a word ('масло125г', 'UHT.3,5%.1л.', 'L10бр') is used when it is the only one
      in the group unit; a bare 'кг' without a number ('ВАКУУМ / КГ', 'нас.кг') means the price is per kg.
    - per-article fixes go to config/size_overrides.json (applied before this function is called).
    - if a single pack is smaller than the group's size band, another quantity in the name that
      fits the band is used ('Мляко за деца 1-3г. 400гр' -> 400 g, not 3 g). Multipacks are never
      reinterpreted (METRO '10Х1КГ' sugar stays a 10 kg carton and is dropped by max_total_qty).
    """
    pack, _uq, total, unit, basis = parsed
    if group.unit == "kg" and group.approx_weight_per_kg and "~" in name:
        return Qty(Decimal(1), "kg", 1, "approx_weight_per_kg")
    pack = pack or 1
    if _SPACED_DECIMAL_RE.search(name):
        q = parse_quantity(_SPACED_DECIMAL_RE.sub(r"\1\2", name))
        if q:
            pack, total, unit, basis = q.pack_count, q.total, q.unit, "parsed_name"
    m = _PLUS_RE.search(name)
    if m:
        unit, factor = _UNITS[m.group(3).lower()]
        a, b = (Decimal(m.group(i).replace(",", ".")) for i in (1, 2))
        pack, total, basis = 1, (a + b) * factor, "sum"
    if group.unit == "kg" and (total is None or basis == "category_loose"):
        mb = _BARE_KG_RE.search(name)
        if mb:
            pack, total, unit, basis = 1, Decimal(mb.group(0).replace(",", ".")), "kg", "bare_decimal_kg"
    if total is None or unit != group.unit:
        glued = _glued_quantity(group, name)
        if glued is not None:
            pack, total, unit, basis = 1, glued, group.unit, "name_glued"
    if total is None and group.unit == "kg" and _NAMED_KG_RE.search(name):
        return Qty(Decimal(1), "kg", 1, "named_per_kg")
    if group.qty_mode == "per_kg":
        if unit != "kg" or total is None or total >= 1:
            return Qty(Decimal(1), "kg", 1, "per_kg")
        return Qty(total, "kg", pack, basis or "parsed_name")
    if total is None or unit != group.unit:
        return None
    if pack == 1 and group.min_total_qty is not None and total < group.min_total_qty:
        alts = set()
        for mm in _ANY_QTY_RE.finditer(name):
            u, factor = _UNITS[mm.group(2).lower()]
            v = Decimal(mm.group(1).replace(",", ".")) * factor
            if u == group.unit and _in_range(group, v):
                alts.add(v.normalize())
        if len(alts) == 1:
            return Qty(alts.pop(), unit, 1, "alternative")
    if unit in ("kg", "l") and total < Decimal("0.01"):
        total, basis = total * 1000, "scaled_x1000"
    if group.multipack_re and pack == 1 and group.multipack_count > 1 and group.multipack_re.search(name):
        pack, total, basis = group.multipack_count, total * group.multipack_count, "multipack"
    return Qty(total.normalize(), unit, pack, basis or "parsed_name")


def qty_label(q: Decimal, unit: str, pack: int = 1) -> str:
    """'1 л', '400 г', '1,5 кг', '500 мл', '10 бр.', '6 × 1,5 л'."""
    def fmt(x: Decimal) -> str:
        s = format(x.normalize(), "f")
        return s.replace(".", ",")
    if pack > 1:
        return f"{pack} × {qty_label(q / pack, unit)}"
    if unit == "kg":
        return f"{fmt(q * 1000)} г" if q < 1 else f"{fmt(q)} кг"
    if unit == "l":
        return f"{fmt(q * 1000)} мл" if q < 1 else f"{fmt(q)} л"
    return f"{fmt(q)} бр."


def q4(x: Decimal) -> Decimal:
    return x.quantize(FOUR_DP, rounding=ROUND_HALF_UP)


def num(x: Decimal | float) -> float:
    """JSON number with at most 4 decimals."""
    return float(q4(Decimal(str(x))))


# ------------------------------------------------------------------ reference data
# oblast = first 3 letters of the EKATTE municipality code (SOF46 = Столична община = the capital)
REGIONS = {
    "BLG": "Благоевград", "BGS": "Бургас", "VAR": "Варна", "VTR": "Велико Търново", "VID": "Видин",
    "VRC": "Враца", "GAB": "Габрово", "DOB": "Добрич", "KRZ": "Кърджали", "KNL": "Кюстендил",
    "LOV": "Ловеч", "MON": "Монтана", "PAZ": "Пазарджик", "PER": "Перник", "PVN": "Плевен",
    "PDV": "Пловдив", "RAZ": "Разград", "RSE": "Русе", "SLS": "Силистра", "SLV": "Сливен",
    "SML": "Смолян", "SOF": "София (столица)", "SFO": "София (област)", "SZR": "Стара Загора",
    "TGV": "Търговище", "HKV": "Хасково", "SHU": "Шумен", "JAM": "Ямбол",
}


@dataclass(frozen=True)
class City:
    ekatte: str
    slug: str
    name: str
    municipality: str

    @property
    def region(self) -> str:
        return REGIONS[self.municipality[:3]]


def load_cities(path: Path) -> dict[str, City]:
    """EKATTE -> City. Duplicate names: the most populous keeps the plain slug, others get '-<municipality>'."""
    rows = []
    with open(path, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            rows.append((r["ekatte"].zfill(5), r["name_bg"], r["municipality"], int(r["population"] or 0)))
    by_slug: dict[str, list] = defaultdict(list)
    for r in rows:
        by_slug[slugify(r[1])].append(r)
    unknown = sorted({r[2] for r in rows if r[2][:3] not in REGIONS})
    if unknown:
        raise ValueError(f"municipality codes without a region: {unknown}")
    cities, used = {}, set(by_slug)
    for base, group in sorted(by_slug.items()):
        group.sort(key=lambda r: (-r[3], r[0]))
        for i, (ek, name, mun, _pop) in enumerate(group):
            slug = base if i == 0 else f"{base}-{mun.lower()}"
            if i and slug in used:  # same name twice in one municipality
                slug = f"{base}-{ek}"
            used.add(slug)
            cities[ek] = City(ek, slug, name, mun)
    return cities


def load_loose_categories(path: Path) -> set[int]:
    with open(path, encoding="utf-8") as fh:
        return {int(r["id"]) for r in csv.DictReader(fh) if r["is_loose"] == "true"}


class ChainResolver:
    """Legal entity (EIK) -> (chain slug, display name). Entities with the same brand are merged."""

    def __init__(self, brands_csv: Path, overrides: dict[str, str]):
        self.names: dict[str, str] = {}
        brand_slugs: dict[str, list[str]] = defaultdict(list)
        with open(brands_csv, encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                eik = r["eik"].strip()
                self.names[eik] = r["brand"]
                brand_slugs[r["brand"]].append(r["slug"])
        self.names.update(overrides)
        # brand slug = shortest curated slug for that brand (fantastico, not fantastico-dar-gn)
        self.brand_slug = {b: min(s, key=lambda x: (len(x), x)) for b, s in brand_slugs.items()}

    @staticmethod
    def display_name(retailer_name: str) -> str:
        """'МАГАЗИНИ БИЛЯНА (ЕРАГОН ООД)' -> 'Магазини Биляна'."""
        name = re.sub(r"\s*\(.*$", "", retailer_name).strip().strip('"').strip() or retailer_name.strip()
        return name.title() if name.isupper() and len(name) > 3 else name

    def resolve(self, eik: str, retailer_name: str) -> tuple[str, str]:
        name = self.names.get(eik) or self.display_name(retailer_name)
        return self.brand_slug.get(name) or slugify(name), name


# ------------------------------------------------------------------ aggregation
@dataclass
class ArticleAgg:
    name: str
    code: str
    qty: Decimal
    pack: int
    eik: str = ""
    unit_price: Decimal = Decimal(0)
    price: Decimal = Decimal(0)
    regular: Decimal = Decimal(0)
    promo: bool = False
    price_max: Decimal = Decimal(0)
    stores: set = field(default_factory=set)
    # provenance of the lowest price: the store (as written in the KZP file), its EKATTE, the CSV line
    store: str = ""
    store_ekatte: str = ""
    line: int = 0

    def add(self, store, eff: Decimal, regular: Decimal, promo: bool,
            store_name: str = "", store_ekatte: str = "", line: int = 0) -> None:
        # ties keep the first row seen (file order), so the cited line is deterministic
        if not self.stores or eff < self.price:
            self.price, self.regular, self.promo = eff, regular, promo
            self.unit_price = q4(eff / self.qty)
            self.store, self.store_ekatte, self.line = store_name, store_ekatte, line
        if eff > self.price_max:
            self.price_max = eff
        self.stores.add(store)

    def offer(self, unit: str) -> dict:
        return {"name": self.name, "code": self.code, "qty": num(self.qty), "qty_label": qty_label(self.qty, unit, self.pack),
                "price": num(self.price), "regular_price": num(self.regular), "promo": self.promo,
                "unit_price": num(self.unit_price), "price_min": num(self.price), "price_max": num(self.price_max),
                "stores": len(self.stores),
                "source": {"eik": self.eik, "store": self.store, "ekatte": self.store_ekatte, "line": self.line}}

    def pack_offer(self, unit: str) -> dict:
        """The article as a basket item: one pack at its lowest price."""
        return {"name": self.name, "code": self.code, "qty_label": qty_label(self.qty, unit, self.pack),
                "price": num(self.price), "promo": self.promo, "unit_price": num(self.unit_price),
                "source": {"eik": self.eik, "store": self.store, "ekatte": self.store_ekatte, "line": self.line}}


@dataclass
class DayResult:
    date: dt.date
    chains: dict[str, dict]  # slug -> snapshot (its "review" list: articles held back for the admin)
    stats: dict


def _snapshot_entry(articles: list[ArticleAgg], unit: str) -> dict:
    articles.sort(key=lambda a: (a.unit_price, a.price, a.name, a.code))
    stores = set().union(*(a.stores for a in articles))
    offers = [a.offer(unit) for a in articles[:TOP_OFFERS]]
    cheapest_pack = min(articles, key=lambda a: (a.price, a.unit_price, a.name, a.code))
    return {"stores": len(stores), "min_unit_price": num(articles[0].unit_price), "offers": offers,
            "unit_prices": [num(a.unit_price) for a in articles],
            "min_pack": cheapest_pack.pack_offer(unit)}


def aggregate_archive(zip_path: Path, date: dt.date, config: Config, cities: dict[str, City],
                      resolver: ChainResolver, loose: set[int],
                      overrides: dict[tuple[str, str], SizeOverride] | None = None,
                      decisions: dict[tuple[str, str, str], Decision] | None = None) -> DayResult:
    """Read one archive and build per-chain snapshots of the tracked groups.

    A size override (keyed by EIK or chain slug + retailer code) replaces the parsed pack size;
    the name rules, size band and unit-price bounds still apply to it.
    Rejected articles (review decisions) are dropped; price outliers without an approval are
    held back and listed in the chain snapshot's "review" list.
    """
    overrides = overrides or {}
    decisions = decisions or {}
    groups = config.by_category()
    stats: Counter = Counter()
    per_group: dict[str, Counter] = defaultdict(Counter)
    name_ok: dict[tuple[str, str], bool] = {}
    qty_cache: dict[tuple, Qty | None] = {}
    # (chain, group_slug, area, eik, code) -> ArticleAgg
    agg: dict[tuple, ArticleAgg] = {}
    chain_names: dict[str, str] = {}
    chain_eiks: dict[str, set[str]] = defaultdict(set)
    chain_city_stores: dict[str, dict[str, set]] = defaultdict(lambda: defaultdict(set))
    entity_files: dict[str, dict[str, dict]] = {}  # chain -> eik -> {"name", "file"} of its KZP file

    for m in kzp.read_members(zip_path):
        stats["files"] += 1
        if m.retailer_eik in config.exclude_eiks:
            stats["files_excluded"] += 1
            continue
        chain, cname = resolver.resolve(m.retailer_eik, m.retailer_name)
        res = validate_member(m.data, loose)
        stats["rows"] += len(res.rows)
        entity_files.setdefault(chain, {})[m.retailer_eik] = {"name": m.retailer_name, "file": m.file_name}
        for (ekatte, skey, store_name, is_online, code, name, category, regular, promo,
             pack, unit_qty, total, qunit, basis, _ean, line_no) in res.rows:
            g = groups.get(category)
            if g is None:
                continue
            c = per_group[g.slug]
            c["rows"] += 1
            if is_online or ekatte is None:
                c["dropped_online_or_no_ekatte"] += 1
                continue
            if ekatte not in cities:
                c["dropped_unknown_ekatte"] += 1
                continue
            nk = (g.slug, name)
            ok = name_ok.get(nk)
            if ok is None:
                ok = name_ok[nk] = name_passes(g, name)
            if not ok:
                c["dropped_name_rule"] += 1
                continue
            ov = overrides.get((m.retailer_eik, code)) or overrides.get((chain, code))
            if ov is not None and ov.group in (None, g.slug):
                if ov.qty is None:
                    c["dropped_override_exclude"] += 1
                    continue
                q = Qty(ov.qty, ov.unit, ov.pack, "override")
                c["size_override"] += 1
            else:
                qk = (g.slug, name, pack, total, qunit)
                if qk not in qty_cache:
                    qty_cache[qk] = resolve_quantity(g, name, (pack, unit_qty, total, qunit, basis))
                q = qty_cache[qk]
            if q is None or q.unit != g.unit:
                c["dropped_unit"] += 1
                continue
            if not _in_range(g, q.total):
                c["dropped_size"] += 1
                continue
            eff = promo if promo is not None else regular
            up = eff / q.total
            if (g.min_unit_price is not None and up < g.min_unit_price) or \
                    (g.max_unit_price is not None and up > g.max_unit_price):
                c["dropped_unit_price_bounds"] += 1
                continue
            c["kept"] += 1
            store = (m.retailer_eik, skey)
            chain_names.setdefault(chain, cname)
            chain_eiks[chain].add(m.retailer_eik)
            chain_city_stores[chain][ekatte].add(store)
            for area in (ekatte, NATIONAL):
                key = (chain, g.slug, area, m.retailer_eik, code)
                a = agg.get(key)
                if a is None:
                    a = agg[key] = ArticleAgg(name=name, code=code, qty=q.total, pack=q.pack_count, eik=m.retailer_eik)
                a.add(store, eff, regular, promo is not None, store_name, ekatte, line_no)

    review = review_articles(agg, decisions, config, per_group)
    grouped: dict[tuple[str, str, str], list[ArticleAgg]] = defaultdict(list)
    for (chain, gslug, area, _eik, _code), a in agg.items():
        grouped[(chain, gslug, area)].append(a)
    units = {g.slug: g.unit for g in config.groups}
    snaps: dict[str, dict] = {}
    for chain in sorted(chain_names):
        city_stores = chain_city_stores[chain]
        all_stores = set().union(*city_stores.values())
        snaps[chain] = {"chain": chain, "name": chain_names[chain], "data_date": date.isoformat(),
                        "eiks": sorted(chain_eiks[chain]), "stores": len(all_stores),
                        "entities": {e: entity_files[chain][e] for e in sorted(chain_eiks[chain])},
                        "cities": {ek: len(s) for ek, s in sorted(city_stores.items())}, "groups": {},
                        "review": review.get(chain, [])}
    for (chain, gslug, area) in sorted(grouped):
        snaps[chain]["groups"].setdefault(gslug, {})[area] = _snapshot_entry(grouped[(chain, gslug, area)], units[gslug])
    stats_out = {k: v for k, v in sorted(stats.items())}
    stats_out["groups"] = {k: dict(sorted(v.items())) for k, v in sorted(per_group.items())}
    return DayResult(date, snaps, stats_out)


def review_articles(agg: dict[tuple, ArticleAgg], decisions: dict[tuple[str, str, str], Decision],
                    config: Config, per_group: dict[str, Counter]) -> dict[str, list[dict]]:
    """Find outliers for the review queue; remove rejected and held articles from ``agg`` (every area).

    Outliers are judged on the article's national (lowest) unit price against the median of
    all articles of the group nationally. Returns {chain: [review item, ...]} for the queue.
    """
    national: dict[str, list[tuple]] = defaultdict(list)
    areas: dict[tuple, list[tuple]] = defaultdict(list)
    for key in agg:
        chain, gslug, area, eik, code = key
        areas[(chain, gslug, eik, code)].append(key)
        if area == NATIONAL:
            national[gslug].append(key)
    groups = {g.slug: g for g in config.groups}
    out: dict[str, list[dict]] = defaultdict(list)
    for gslug, keys in sorted(national.items()):
        median = statistics.median(agg[k].unit_price for k in keys)
        for key in sorted(keys):
            chain, _, _, eik, code = key
            a = agg[key]
            d = decisions.get((chain, gslug, code))
            article_keys = areas[(chain, gslug, eik, code)]
            if d is not None and d.decision == "rejected":
                for k in article_keys:
                    del agg[k]
                per_group[gslug]["review_rejected"] += 1
                continue
            if len(keys) < REVIEW_MIN_ARTICLES or median <= 0:
                continue
            found = review_reason(a.unit_price, median, d)
            if found is None:
                continue
            reason, held = found
            if held:
                for k in article_keys:
                    del agg[k]
            per_group[gslug]["review_held" if held else "review_flagged"] += 1
            g = groups[gslug]
            out[chain].append({
                "group": gslug, "group_name": g.name, "unit_label": g.unit_label, **a.offer(g.unit),
                "median_unit_price": num(q4(median)), "ratio": num((a.unit_price / median).quantize(Decimal("0.01"))),
                "reason": reason, "held": held, "cities": len(article_keys) - 1,
                "approved_unit_price": num(d.unit_price) if d is not None and d.unit_price is not None else None,
            })
    return out


# ------------------------------------------------------------------ JSON output helpers
def dumps(obj: Any, depth: int) -> str:
    """Pretty-print the first ``depth`` levels (one entry per line, diff-friendly), compact below."""
    def enc(o, level):
        if level >= depth or not isinstance(o, (dict, list)) or not o:
            return json.dumps(o, ensure_ascii=False, separators=(",", ":"))
        pad, inner = "  " * level, "  " * (level + 1)
        if isinstance(o, dict):
            items = [f"{inner}{json.dumps(k, ensure_ascii=False)}: {enc(v, level + 1)}" for k, v in o.items()]
            return "{\n" + ",\n".join(items) + "\n" + pad + "}"
        return "[\n" + ",\n".join(f"{inner}{enc(v, level + 1)}" for v in o) + "\n" + pad + "]"
    return enc(obj, 0) + "\n"


def write_if_changed(path: Path, text: str) -> bool:
    data = text.encode("utf-8")
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)
    return True


# files in the output dir written by other commands (`eu`, `europe`); publish_dir carries them over unchanged
FOREIGN_FILES = ("eu.json", "europe.json")


def publish_dir(out: Path, files: dict[str, str]) -> int:
    """Make ``out`` contain exactly ``files`` (relative POSIX path -> text) plus FOREIGN_FILES, all at once.

    The new tree is built next to ``out`` and swapped in with two renames, so readers never see
    index.json from one run and group/history files from another. Nothing is touched when the
    content is identical. Returns the number of files added, changed or removed.
    """
    tmp, old = out.with_name(f".{out.name}.tmp"), out.with_name(f".{out.name}.old")
    if not out.exists() and old.exists():  # an earlier run stopped between the two renames
        old.rename(out)
    existing = {p.relative_to(out).as_posix(): p for p in out.rglob("*") if p.is_file()} if out.exists() else {}
    files = dict(files)
    for rel in FOREIGN_FILES:
        if rel in existing and rel not in files:
            files[rel] = existing[rel].read_text(encoding="utf-8")
    changed = sum(1 for rel, text in files.items()
                  if rel not in existing or existing[rel].read_bytes() != text.encode("utf-8"))
    changed += len(set(existing) - set(files))
    if not changed:
        return 0
    for d in (tmp, old):
        if d.exists():
            shutil.rmtree(d)
    for rel, text in sorted(files.items()):
        p = tmp / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(text.encode("utf-8"))
    if out.exists():
        out.rename(old)
    tmp.rename(out)
    shutil.rmtree(old, ignore_errors=True)
    return changed


# ------------------------------------------------------------------ history (change-only CSV)
HISTORY_HEADER = "date,area,chain,unit_price"
COVERAGE_HEADER = "date,chains"


def fmt_price(x: float) -> str:
    return format(Decimal(str(x)).quantize(FOUR_DP), "f").rstrip("0").rstrip(".")


def read_coverage(path: Path) -> dict[str, list[str]]:
    if not path.exists():
        return {}
    out = {}
    with open(path, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            out[r["date"]] = r["chains"].split()
    return dict(sorted(out.items()))


def write_coverage(path: Path, cov: dict[str, list[str]]) -> None:
    lines = [COVERAGE_HEADER] + [f"{d},{' '.join(sorted(c))}" for d, c in sorted(cov.items())]
    write_if_changed(path, "\n".join(lines) + "\n")


def read_history(path: Path) -> list[tuple[str, str, str, str]]:
    if not path.exists():
        return []
    with open(path, encoding="utf-8", newline="") as fh:
        rd = csv.reader(fh)
        next(rd, None)
        return [tuple(r) for r in rd if r]


def history_changes(rows: list[tuple], date: str, reporting: set[str],
                    values: dict[tuple[str, str], str]) -> list[tuple]:
    """Rows to append for ``date``: changed/new values and removals ('' value) for reporting chains."""
    last: dict[tuple[str, str], str] = {}
    for d, area, chain, v in rows:
        if d < date:
            last[(area, chain)] = v
    out = []
    for key in sorted(set(values) | {k for k, v in last.items() if k[1] in reporting and v != ""}):
        new = values.get(key, "")
        if key[1] not in reporting:
            continue
        if last.get(key, "") != new:
            out.append((date, key[0], key[1], new))
    return out


def history_docs(slug: str, unit: str, rows: list[tuple], coverage: dict[str, list[str]], upto: str) -> dict[str, dict]:
    """Contract history files for one group: area ('BG' or EKATTE) -> document.

    Daily cheapest unit price per chain over the last HISTORY_DAYS reported dates, rebuilt from the
    change rows. null = the chain did not report that day (so a stale chain never sets ``min``).
    Areas without any value in the window get no document.
    """
    dates = [d for d in coverage if d <= upto][-HISTORY_DAYS:]
    rows = sorted(rows, key=lambda r: r[0])
    current: dict[tuple[str, str], str] = {}
    series: dict[tuple[str, str], list] = {}
    i = 0
    for di, d in enumerate(dates):
        while i < len(rows) and rows[i][0] <= d:
            _, area, chain, v = rows[i]
            current[(area, chain)] = v
            i += 1
        rep = set(coverage[d])
        for key, v in current.items():
            if v == "" or key[1] not in rep:
                continue
            series.setdefault(key, [None] * len(dates))[di] = float(v)
    areas: dict[str, dict[str, list]] = defaultdict(dict)
    for (area, chain), vals in sorted(series.items()):
        areas[area][chain] = vals
    out = {}
    for area, chains in sorted(areas.items()):
        mins = []
        for di in range(len(dates)):
            vs = [v[di] for v in chains.values() if v[di] is not None]
            mins.append(min(vs) if vs else None)
        out[area] = {"contract_version": CONTRACT_VERSION, "slug": slug, "unit": unit, "dates": dates,
                     "min": mins, "chains": chains}
    return out


def history_file(slug: str, area: str) -> str:
    return f"history/{slug}/{'national' if area == NATIONAL else area}.json"


# ------------------------------------------------------------------ site generator
@dataclass
class Paths:
    out: Path       # apps/web/public/data
    state: Path     # data  (state/ and history/ live below it)
    config: Path    # config/tracked_groups.json
    seeds: Path     # database/seeds
    overrides: Path | None = None  # config/size_overrides.json (optional)
    reviews: Path | None = None    # config/review_decisions.json (optional; written by the admin page)
    baskets: Path | None = None    # config/baskets.json (optional)

    @property
    def kzp_dir(self) -> Path:  # cached kolkostruva.bg compare pages, one file per big city
        return self.state / "state" / "kzp"

    @property
    def kzp_accounts(self) -> Path:  # KZP entity name -> kolkostruva.bg account id
        return self.state / "state" / "kzp_accounts.json"

    @property
    def chains_dir(self) -> Path:
        return self.state / "state" / "chains"

    @property
    def meta(self) -> Path:
        return self.state / "state" / "meta.json"

    @property
    def history_dir(self) -> Path:
        return self.state / "history"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ------------------------------------------------------------------ baskets + KZP-site cross-check
# The 10 biggest cities by population (NSI), EKATTE: the site has a page for each and the data job
# compares them with kolkostruva.bg. Keep in sync with apps/web/src/lib/sources.ts (BIG_CITIES).
BIG_CITIES = ("68134", "56784", "10135", "07079", "63427", "68850", "56722", "67338", "72624", "83510")
KZP_DAY_COLUMNS = ("today", "yesterday")


@dataclass(frozen=True)
class Basket:
    slug: str
    name: str
    description: str
    groups: tuple[str, ...]


def load_baskets(path: Path | None, group_slugs: list[str]) -> list[Basket]:
    """config/baskets.json; "groups": "all" = every tracked group. Missing file -> no baskets."""
    if path is None or not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for b in raw.get("baskets", []):
        groups = list(group_slugs) if b.get("groups") == "all" else list(b.get("groups") or [])
        unknown = [g for g in groups if g not in group_slugs]
        if not b.get("slug") or not b.get("name") or not groups or unknown or len(set(groups)) != len(groups):
            raise ValueError(f"basket {b.get('slug')!r}: needs slug, name and known, unique groups (unknown: {unknown})")
        out.append(Basket(b["slug"], b["name"], b.get("description", ""), tuple(groups)))
    if len({b.slug for b in out}) != len(out):
        raise ValueError("duplicate basket slug")
    return out


def kzp_column(pairs: list[tuple[float, dict]]) -> tuple[str, int]:
    """Which KZP day column ("today"/"yesterday") holds the prices of our data date.

    ``pairs``: (our chain's lowest pack price, that chain's KZP row) for the same group and city.
    The column that agrees exactly more often wins (ties: today). Returns (column, matches).
    """
    hits = {c: sum(1 for ours, row in pairs if row.get(c) is not None and abs(row[c] - ours) < 0.005)
            for c in KZP_DAY_COLUMNS}
    col = "today" if hits["today"] >= hits["yesterday"] else "yesterday"
    return col, hits[col]


def compare_status(ours: float | None, theirs: float | None) -> str:
    if ours is None:
        return "no_ours"
    if theirs is None:
        return "no_kzp"
    if abs(ours - theirs) < 0.005:
        return "same"
    return "kzp_lower" if theirs < ours else "ours_lower"


class SiteGenerator:
    def __init__(self, paths: Paths, now: dt.datetime | None = None,
                 kzp_fetcher: kzpsite.Fetcher | None = None, kzp_pause: float = kzpsite.PAUSE_SECONDS):
        """``kzp_fetcher``: reads one kolkostruva.bg compare page; None = no network (cached pages only)."""
        self.paths = paths
        self.kzp_fetcher = kzp_fetcher
        self.kzp_pause = kzp_pause
        self.config = load_config(paths.config)
        self.cities = load_cities(paths.seeds / "ekatte_settlements.csv")
        self.loose = load_loose_categories(paths.seeds / "kzp_categories.csv")
        self.resolver = ChainResolver(paths.seeds / "retailer_brands.csv", self.config.chain_names)
        self.overrides = load_size_overrides(paths.overrides, {g.slug for g in self.config.groups})
        self.decisions = load_review_decisions(paths.reviews, {g.slug for g in self.config.groups})
        self.baskets = load_baskets(paths.baskets, [g.slug for g in self.config.groups])
        self.now = now

    # -- state
    def meta(self) -> dict:
        p = self.paths.meta
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    def last_date(self) -> dt.date | None:
        d = self.meta().get("data_date")
        return dt.date.fromisoformat(d) if d else None

    def load_chain_states(self) -> dict[str, dict]:
        out = {}
        if self.paths.chains_dir.exists():
            for p in sorted(self.paths.chains_dir.glob("*.json")):
                s = json.loads(p.read_text(encoding="utf-8"))
                out[s["chain"]] = s
        return out

    # -- main entry
    def process(self, zip_path: Path, date: dt.date, sha: str | None = None) -> dict:
        """Process one archive for ``date``. Refuses dates older than the newest processed date.

        Order: build every contract file in memory -> publish them in one swap -> only then
        advance the state (chain snapshots, history CSVs, meta). A run that dies half-way
        leaves the previous state, so re-running the same date repairs it.
        """
        last = self.last_date()
        if last and date < last:
            raise SiteGenError(f"refusing {date}: state already contains newer data ({last}). "
                               "History is append-only; rebuild from scratch (delete data/state, data/history) "
                               "and process archives oldest first.")
        sha = sha or sha256_file(zip_path)
        log.info("processing %s (%s)", date, zip_path.name)
        day = aggregate_archive(zip_path, date, self.config, self.cities, self.resolver, self.loose, self.overrides,
                                self.decisions)
        if not day.chains:
            raise SiteGenError(f"{zip_path.name}: no tracked offers at all; archive looks broken")
        meta = self.meta()
        if meta.get("data_date") == date.isoformat() and meta.get("archive_sha256") == sha and meta.get("generated_at"):
            generated_at = meta["generated_at"]
        else:
            now = self.now or dt.datetime.now(SOFIA_TZ)
            generated_at = now.astimezone(SOFIA_TZ).replace(microsecond=0).isoformat()

        # chain states: today's reporters replace their snapshot; others keep theirs until too old
        states = self.load_chain_states()
        states.update(day.chains)
        active = {c: s for c, s in states.items()
                  if 0 <= (date - dt.date.fromisoformat(s["data_date"])).days <= STALE_DAYS}

        if self.kzp_fetcher is not None:
            self.refresh_kzp(date)
        history_csv, coverage, files = self.build_history(date, day.chains)
        files.update(self.build_outputs(date, active, generated_at))
        written = publish_dir(self.paths.out, files)

        for c in sorted(set(states) - set(active)):
            p = self.paths.chains_dir / f"{c}.json"
            if p.exists():
                p.unlink()
                log.info("dropped chain %s (data older than %s days)", c, STALE_DAYS)
        for c, s in day.chains.items():
            write_if_changed(self.paths.chains_dir / f"{c}.json", dumps(s, 3))
        for path, text in history_csv.items():
            write_if_changed(path, text)
        write_coverage(self.paths.history_dir / "coverage.csv", coverage)
        write_if_changed(self.paths.meta, dumps({"data_date": date.isoformat(), "archive_sha256": sha,
                                                 "generated_at": generated_at, "contract_version": CONTRACT_VERSION}, 1))
        return {"date": date.isoformat(), "chains_reported": len(day.chains), "chains_active": len(active),
                "output_files": len(files), "files_written": written, **day.stats}

    # -- contract files
    def build_outputs(self, date: dt.date, active: dict[str, dict], generated_at: str) -> dict[str, str]:
        files: dict[str, str] = {}
        index_groups = []
        for g in self.config.groups:
            doc = self.group_doc(g, date, active)
            files[f"groups/{g.slug}.json"] = dumps(doc, 2)
            nat = doc["national"]
            index_groups.append({
                "slug": g.slug, "name": g.name, "description": g.description, "category": g.category,
                "category_slug": g.category_slug, "kzp_category": g.kzp_category, "unit": g.unit,
                "unit_label": g.unit_label,
                "national": None if nat is None else {
                    "min_unit_price": nat["summary"]["min_unit_price"],
                    "median_unit_price": nat["summary"]["median_unit_price"],
                    "chains": nat["summary"]["chains"], "cities": len(doc["cities"])},
            })
        categories: dict[str, dict] = {}
        for g in self.config.groups:
            categories.setdefault(g.category_slug, {"slug": g.category_slug, "name": g.category, "groups": []})
            categories[g.category_slug]["groups"].append(g.slug)
        city_chains: dict[str, int] = Counter()
        city_stores: dict[str, int] = Counter()
        chains_out = []
        accounts = self.load_kzp_accounts()
        for c, s in active.items():
            for ek, n in s["cities"].items():
                city_chains[ek] += 1
                city_stores[ek] += n
            chains_out.append({"slug": c, "name": s["name"], "data_date": s["data_date"],
                               "stale": s["data_date"] != date.isoformat(), "stores": s["stores"],
                               "cities": len(s["cities"]),
                               "entities": [{"eik": e, "name": ent["name"], "file": ent["file"],
                                             "kzp_account": accounts.get(ent["name"])}
                                            for e, ent in s.get("entities", {}).items()]})
        chains_out.sort(key=lambda x: (-x["stores"], x["slug"]))
        cities_out = [{"ekatte": ek, "slug": self.cities[ek].slug, "name": self.cities[ek].name,
                       "municipality": self.cities[ek].municipality, "region": self.cities[ek].region,
                       "chains": city_chains[ek], "stores": city_stores[ek]}
                      for ek in sorted(city_stores, key=lambda e: (-city_stores[e], e))]
        index = {"contract_version": CONTRACT_VERSION, "generated_at": generated_at, "data_date": date.isoformat(),
                 "source": SOURCE, "groups": index_groups, "categories": list(categories.values()),
                 "cities": cities_out, "chains": chains_out}
        files["index.json"] = dumps(index, 2)
        files["review.json"] = dumps(self.review_doc(date, active, generated_at), 2)
        if self.baskets:
            files["baskets.json"] = dumps(self.basket_doc(date, active, generated_at), 4)
        return files

    # -- KZP site cross-check
    def load_kzp_accounts(self) -> dict[str, str]:
        p = self.paths.kzp_accounts
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    def load_kzp_cache(self, ekatte: str) -> dict:
        p = self.paths.kzp_dir / f"{ekatte}.json"
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    def refresh_kzp(self, date: dt.date) -> None:
        """Read kolkostruva.bg for every big city once per data date and calendar day (cached in state)."""
        now = (self.now or dt.datetime.now(SOFIA_TZ)).astimezone(SOFIA_TZ).replace(microsecond=0)
        sets = {g.slug: g.kzp_category for g in self.config.groups}
        accounts = self.load_kzp_accounts()
        for ek in BIG_CITIES:
            if ek not in self.cities:
                continue
            cache = self.load_kzp_cache(ek)
            if cache.get("data_date") == date.isoformat() and cache.get("fetched_date") == now.date().isoformat():
                continue
            try:
                groups = kzpsite.fetch_city(ek, sets, self.kzp_fetcher, pause=self.kzp_pause)
            except kzpsite.SiteUnavailable as exc:
                log.warning("KZP site cross-check skipped for this run: %s", exc)
                break
            if all(rows is None for rows in groups.values()):  # nothing readable: the site is down for us
                log.warning("KZP site cross-check skipped for this run: no page of city %s could be read", ek)
                break
            write_if_changed(self.paths.kzp_dir / f"{ek}.json", dumps(
                {"city": ek, "data_date": date.isoformat(), "fetched_date": now.date().isoformat(),
                 "fetched_at": now.isoformat(), "groups": groups}, 2))
            for rows in groups.values():
                for r in rows or []:
                    accounts[r["name"]] = r["account"]
        if accounts:
            write_if_changed(self.paths.kzp_accounts, dumps(dict(sorted(accounts.items())), 1))

    def basket_doc(self, date: dt.date, active: dict[str, dict], generated_at: str) -> dict:
        """baskets.json: each basket in each big city, priced with our data and with kolkostruva.bg."""
        d = date.isoformat()
        groups = {g.slug: g for g in self.config.groups}
        by_entity = {ent["name"]: (c, eik) for c, s in active.items() for eik, ent in s.get("entities", {}).items()}
        cities_out = {}
        for ek in BIG_CITIES:
            if ek not in self.cities:
                continue
            ours: dict[str, dict[str, dict]] = defaultdict(dict)  # group -> fresh chain -> cheapest pack
            for c, s in active.items():
                if s["data_date"] != d:
                    continue  # stale chains never set the lowest price
                for slug, areas in s["groups"].items():
                    e = areas.get(ek)
                    if e and e.get("min_pack"):
                        ours[slug][c] = e["min_pack"]
            cache = self.load_kzp_cache(ek)
            kgroups = cache.get("groups", {}) if cache.get("data_date") == d else {}
            pairs = [(ours[slug][hit[0]]["price"], r) for slug, rows in kgroups.items() for r in rows or []
                     if (hit := by_entity.get(r["name"])) and hit[0] in ours.get(slug, {})]
            col, matches = kzp_column(pairs) if pairs else (None, 0)
            baskets_out = {}
            for b in self.baskets:
                items = []
                chain_total: dict[str, float] = defaultdict(float)
                chain_items: Counter = Counter()
                for slug in b.groups:
                    g = groups[slug]
                    cand = ours.get(slug, {})
                    for c, mp in cand.items():
                        chain_total[c] += mp["price"]
                        chain_items[c] += 1
                    best = min(cand.items(), key=lambda kv: (kv[1]["price"], kv[0])) if cand else None
                    theirs = None
                    priced = [r for r in kgroups.get(slug) or [] if col and r.get(col) is not None]
                    if priced:
                        r = min(priced, key=lambda r: (r[col], r["pos"]))
                        hit = by_entity.get(r["name"])
                        theirs = {"name": r["name"], "chain": hit[0] if hit else None, "eik": hit[1] if hit else None,
                                  "account": r["account"], "price": r[col],
                                  "promo": bool(r.get("promo_today")) if col == "today" else None}
                    items.append({"group": slug, "name": g.name, "unit_label": g.unit_label, "kzp_category": g.kzp_category,
                                  "ours": {"chain": best[0], **best[1]} if best else None, "kzp": theirs,
                                  "status": compare_status(best[1]["price"] if best else None,
                                                           theirs["price"] if theirs else None)})
                both = [i for i in items if i["ours"] and i["kzp"]]
                n = len(items)
                baskets_out[b.slug] = {
                    "items": items,
                    "ours_total": round(sum(i["ours"]["price"] for i in items if i["ours"]), 2),
                    "ours_items": sum(1 for i in items if i["ours"]),
                    "compared_items": len(both),
                    "compared_ours_total": round(sum(i["ours"]["price"] for i in both), 2),
                    "compared_kzp_total": round(sum(i["kzp"]["price"] for i in both), 2),
                    "same_items": sum(1 for i in both if i["status"] == "same"),
                    # chains with the whole basket first (cheapest first), then partial ones by coverage
                    "chains": sorted(({"chain": c, "total": round(t, 2), "items": chain_items[c], "complete": chain_items[c] == n}
                                      for c, t in chain_total.items()),
                                     key=lambda x: (not x["complete"], -x["items"], x["total"], x["chain"])),
                }
            cities_out[ek] = {
                "kzp": None if not kgroups else {"fetched_at": cache.get("fetched_at"), "column": col,
                                                 "chain_prices_compared": len(pairs), "chain_prices_matched": matches},
                "baskets": baskets_out,
            }
        return {"contract_version": CONTRACT_VERSION, "generated_at": generated_at, "data_date": d,
                "baskets": [{"slug": b.slug, "name": b.name, "description": b.description, "groups": list(b.groups)}
                            for b in self.baskets],
                "cities": cities_out}

    def review_doc(self, date: dt.date, active: dict[str, dict], generated_at: str) -> dict:
        """Articles held back for the admin (/admin), minus those decided since their chain last reported."""
        items = []
        for c, s in sorted(active.items()):
            for it in s.get("review", []):
                d = self.decisions.get((c, it["group"], it["code"]))
                if d is not None and (d.decision == "rejected" or (
                        d.unit_price is not None and num(d.unit_price) == it["unit_price"])):
                    continue
                items.append({"id": f"{c}|{it['group']}|{it['code']}", "chain": c, "chain_name": s["name"],
                              "data_date": s["data_date"], **it})
        items.sort(key=lambda x: (not x["held"], x["group"], x["ratio"], x["chain"], x["code"]))
        return {"contract_version": CONTRACT_VERSION, "generated_at": generated_at, "data_date": date.isoformat(),
                "thresholds": {"low": num(REVIEW_LOW), "high": num(REVIEW_HIGH), "hold_low": num(REVIEW_HOLD_LOW),
                               "hold_high": num(REVIEW_HOLD_HIGH), "drift": num(REVIEW_DRIFT),
                               "min_articles": REVIEW_MIN_ARTICLES},
                "items": items}

    def group_doc(self, g: Group, date: dt.date, active: dict[str, dict]) -> dict:
        areas: dict[str, list[dict]] = defaultdict(list)
        for c, s in sorted(active.items()):
            for area, e in s["groups"].get(g.slug, {}).items():
                areas[area].append({"chain": c, "data_date": s["data_date"],
                                    "stale": s["data_date"] != date.isoformat(), **e})

        def entry(chains: list[dict]) -> dict:
            # only chains that reported for data_date set the summary; stale ones are listed after them
            ups = sorted(u for ch in chains if not ch["stale"] for u in ch["unit_prices"])
            chains = sorted(chains, key=lambda ch: (ch["stale"], ch["min_unit_price"], ch["chain"]))
            return {"summary": {"min_unit_price": ups[0] if ups else None,
                                "median_unit_price": num(statistics.median(ups)) if ups else None,
                                "max_unit_price": ups[-1] if ups else None,
                                "chains": sum(1 for ch in chains if not ch["stale"]), "offers": len(ups)},
                    "chains": [{k: v for k, v in ch.items() if k not in ("unit_prices", "min_pack")} for ch in chains]}

        cities = {a: entry(areas[a]) for a in sorted(areas) if a != NATIONAL}
        return {"contract_version": CONTRACT_VERSION, "slug": g.slug, "name": g.name, "unit": g.unit,
                "unit_label": g.unit_label, "data_date": date.isoformat(),
                "national": entry(areas[NATIONAL]) if areas.get(NATIONAL) else None, "cities": cities}

    # -- history
    def build_history(self, date: dt.date, reported: dict[str, dict]
                      ) -> tuple[dict[Path, str], dict[str, list[str]], dict[str, str]]:
        """New history CSV texts, coverage and contract history files (nothing is written here)."""
        d = date.isoformat()
        hdir = self.paths.history_dir
        coverage = read_coverage(hdir / "coverage.csv")
        coverage[d] = sorted(reported)
        reporting = set(reported)
        csv_texts: dict[Path, str] = {}
        files: dict[str, str] = {}
        for g in self.config.groups:
            path = hdir / f"{g.slug}.csv"
            rows = [r for r in read_history(path) if r[0] < d]  # re-run of the same date replaces its rows
            values = {(area, c): fmt_price(e["min_unit_price"])
                      for c, s in reported.items() for area, e in s["groups"].get(g.slug, {}).items()}
            rows += history_changes(rows, d, reporting, values)
            csv_texts[path] = HISTORY_HEADER + "\n" + "".join(",".join(r) + "\n" for r in rows)
            for area, doc in history_docs(g.slug, g.unit, rows, coverage, d).items():
                files[history_file(g.slug, area)] = dumps(doc, 2)
        return csv_texts, coverage, files


def archives_in_dir(directory: Path) -> list[tuple[dt.date, Path]]:
    """Local archives named 'YYYY-MM-DD.zip' or 'YYYY-MM-DD_<sha>.zip', oldest first (one per date)."""
    found: dict[dt.date, Path] = {}
    for p in sorted(directory.glob("*.zip")):
        m = re.match(r"^(\d{4}-\d{2}-\d{2})(?:_[0-9a-f]+)?\.zip$", p.name)
        if m:
            found.setdefault(dt.date.fromisoformat(m.group(1)), p)
    return sorted(found.items())


def pending(dates: Iterable[dt.date], last: dt.date | None) -> list[dt.date]:
    return sorted(d for d in dates if last is None or d > last)
