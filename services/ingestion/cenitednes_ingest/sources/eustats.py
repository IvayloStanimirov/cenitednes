"""Official EU statistics behind „Защо цените са такива?“ (/zashto): Bulgaria next to five EU countries.

Sources (both free, no key):
- Eurostat dissemination API (JSON-stat 2.0):
  * prc_hicp_minr — HICP by ECOICOP ver.2 item, monthly index 2015=100 (food inflation per product type);
  * prc_ppp_ind   — price level indices, EU27 = 100 (how expensive food is compared with the EU average).
- European Commission agri-food data portal (https://agridata.ec.europa.eu, API api.tech.ec.europa.eu/agrifood):
  producer ("farm-gate") and market prices per member state: raw milk, eggs, broilers, pigs, milling wheat,
  sunflower seed / crude sunflower oil, and fruit & vegetable prices along the supply chain
  (farm-gate -> packing station -> retail buying -> retail selling).

Everything is reduced to monthly values (weekly prices are averaged per month) in EUR per kg. The EC
endpoint is sometimes "SUSPENDED" for minutes; requests are retried and a failed section keeps the values of
the previous run (see ``build_eu``).
"""

from __future__ import annotations

import datetime as dt
import json
import logging
import re
import statistics
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Callable
from urllib.parse import urlencode

from . import kzp

log = logging.getLogger(__name__)

EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
AGRI = "https://api.tech.ec.europa.eu/agrifood/api/"
MAX_BYTES = 60 * 1024 * 1024
PAUSE_SECONDS = 1.5

COUNTRIES = ("BG", "DE", "ES", "IT", "HR", "RO")
EU = "EU27_2020"
COUNTRY_NAMES = {"BG": "България", "DE": "Германия", "ES": "Испания", "IT": "Италия", "HR": "Хърватия",
                 "RO": "Румъния", EU: "ЕС (средно)"}

HICP_SINCE = "2019-01"
FARM_SINCE = dt.date(2022, 1, 1)


@dataclass(frozen=True)
class HicpItem:
    code: str          # ECOICOP ver.2 (coicop18) code
    name: str
    groups: tuple[str, ...] = ()


# product types followed on /zashto, each with the tracked groups it explains
HICP_ITEMS: tuple[HicpItem, ...] = (
    HicpItem("CP011", "Храни (общо)"),
    HicpItem("CP011131", "Хляб", ("byal-hlyab", "tipov-hlyab")),
    HicpItem("CP01112", "Брашно", ("brashno-tip-500",)),
    HicpItem("CP01115", "Макаронени изделия", ("makaroni",)),
    HicpItem("CP01111", "Зърнени храни и ориз", ("oriz",)),
    HicpItem("CP011222", "Свинско месо", ("svinska-pleshka", "svinski-vrat")),
    HicpItem("CP011224", "Птиче месо", ("tsyalo-pile", "pileshko-file")),
    HicpItem("CP01122", "Прясно месо (общо)", ("kayma",)),
    HicpItem("CP01125", "Месни продукти", ("krenvirshi", "kolbasi-presni")),
    HicpItem("CP0113", "Риба и морски храни", ("zamrazena-riba",)),
    HicpItem("CP01141", "Прясно мляко", ("prasno-mlyako",)),
    HicpItem("CP01146", "Кисело мляко", ("kiselo-mlyako",)),
    HicpItem("CP01145", "Сирена", ("sirene-nasipno", "sirene-paketirano", "kashkaval-paketiran")),
    HicpItem("CP01148", "Яйца", ("yaytsa-m", "yaytsa-l")),
    HicpItem("CP01152", "Масло", ("krave-maslo",)),
    HicpItem("CP01151", "Олио и растителни масла", ("olio",)),
    HicpItem("CP01163", "Ябълки и други плодове", ("yabalki",)),
    HicpItem("CP01162", "Цитрусови плодове", ("portokali",)),
    HicpItem("CP01161", "Банани и тропически плодове", ("banani",)),
    HicpItem("CP01172", "Домати, краставици и др.", ("domati", "krastavitsi")),
    HicpItem("CP01174", "Лук, моркови и др.", ("luk", "morkovi")),
    HicpItem("CP011751", "Картофи", ("kartofi",)),
    HicpItem("CP01176", "Бобови храни", ("bob", "leshta")),
    HicpItem("CP01179", "Зеленчукови консерви", ("konservirani-domati", "lyutenitsa")),
    HicpItem("CP01181", "Захар", ("byala-zahar",)),
    HicpItem("CP01193", "Сол, подправки и сосове", ("sol",)),
    HicpItem("CP01192", "Бебешки храни", ("adaptirano-mlyako",)),
    HicpItem("CP01220", "Кафе", ("mlyano-kafe",)),
    HicpItem("CP01250", "Вода", ("mineralna-voda",)),
)

PLI_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("A010101", "Храни (общо)"),
    ("A01010101", "Хляб и зърнени храни"),
    ("A01010102", "Месо"),
    ("A01010103", "Риба"),
    ("A01010104", "Мляко, сирене и яйца"),
    ("A01010105", "Масла и мазнини"),
    ("A01010106", "Плодове и зеленчуци"),
    ("A01010199", "Други храни (захар, сосове…)"),
    ("A010102", "Безалкохолни напитки"),
)


@dataclass(frozen=True)
class FarmItem:
    key: str
    name: str                 # what the price is for
    stage: str                # who sells at that price, in Bulgarian
    path: str                 # agri-food API path
    params: dict
    match: Callable[[dict], bool]
    factor: float             # API unit -> EUR per kg
    groups: tuple[str, ...]
    note: str = ""


def _eq(**kv) -> Callable[[dict], bool]:
    return lambda r: all(r.get(k) == v for k, v in kv.items())


FARM_ITEMS: tuple[FarmItem, ...] = (
    FarmItem("raw-milk", "Сурово краве мляко", "изкупна цена от фермера", "rawMilk/prices", {},
             _eq(product="Raw milk"), 0.01,
             ("prasno-mlyako", "kiselo-mlyako", "sirene-nasipno", "sirene-paketirano", "kashkaval-paketiran", "krave-maslo"),
             "За 1 кг сирене са нужни около 6–8 кг мляко, за 1 кг масло — около 20 кг."),
    FarmItem("eggs", "Яйца (подово отглеждане)", "цена от фермата", "poultry/egg/prices", {},
             _eq(farmingMethod="Barn"), 0.01, ("yaytsa-m", "yaytsa-l"),
             "1 кг ≈ 17 яйца размер M."),
    FarmItem("broiler", "Цяло пиле (65 %)", "цена от кланицата", "poultry/prices", {},
             lambda r: str(r.get("productName", "")).startswith("Whole broiler") and r.get("priceType") == "Selling price",
             0.01, ("tsyalo-pile", "pileshko-file")),
    FarmItem("pig", "Свинско (кланични трупове, клас E)", "цена от кланицата", "pigmeat/prices", {},
             lambda r: r.get("pigClass") == "E" and "KG" in str(r.get("unit", "")).upper(), 0.01,
             ("svinska-pleshka", "svinski-vrat", "kayma")),
    FarmItem("wheat", "Мелничарска пшеница", "цена на борсата / от склад", "cereal/prices",
             {}, lambda r: r.get("productName") == "Milling wheat", 0.001,
             ("brashno-tip-500", "byal-hlyab", "tipov-hlyab", "makaroni"),
             "От 1 кг пшеница стават около 0,75 кг бяло брашно."),
    FarmItem("sunflower", "Слънчогледово семе", "цена от производителя", "oilseeds/prices", {},
             lambda r: r.get("product") == "Sunflower seed" and r.get("market") == "National Average", 0.001, ("olio",),
             "От 1 кг семе стават около 0,4 кг олио."),
    FarmItem("crude-sunflower-oil", "Сурово слънчогледово масло", "цена от маслобойната", "oilseeds/prices", {},
             lambda r: r.get("product") == "Crude sunflower oil" and r.get("market") == "National Average", 0.001,
             ("olio",), "Нерафинирано, в цистерна — преди рафиниране, бутилиране и ДДС."),
)

# fruit & vegetables: the same product at each step of the supply chain
SUPPLY_STAGES = (("Farmgate price", "от фермера"), ("Ex-packaging station price", "след сортиране и пакетиране"),
                 ("Retail buying price", "магазинът купува"), ("Retail selling price", "магазинът продава"))
SUPPLY_ITEMS: tuple[tuple[str, str, tuple[str, ...], tuple[str, ...]], ...] = (
    # key, name, variety names (first match per country wins), our groups
    ("tomatoes", "Домати", ("Tomatoes - Round", "Tomatoes - All types and varieties"), ("domati",)),
    ("cucumbers", "Краставици", ("Cucumbers - All types and varieties", "Cucumbers - Smooth varieties"), ("krastavitsi",)),
    ("apples", "Ябълки", ("Apples - National weighted average of all types and varieties", "Apples - All types and varieties"),
     ("yabalki",)),
    ("potatoes", "Картофи", ("Potatoes - All types and varieties", "Potatoes - Ware potatoes"), ("kartofi",)),
    ("onions", "Лук", ("Onions - All types and varieties", "Onions - Yellow"), ("luk",)),
    ("carrots", "Моркови", ("Carrots - All types and varieties",), ("morkovi",)),
    ("oranges", "Портокали", ("Oranges - All types and varieties", "Oranges - Navel"), ("portokali",)),
)


class Unavailable(Exception):
    """A source answered, but not with data (e.g. the EC endpoint is "SUSPENDED")."""


# -- fetching ---------------------------------------------------------------------------------------------
def _get_json(url: str, attempts: int = 4) -> object:
    """GET + parse JSON; any network-level failure (incl. a cut-off chunked response) is retried."""
    import http.client
    import time
    for attempt in range(1, attempts + 1):
        try:
            data = kzp._get(url, timeout=120, max_bytes=MAX_BYTES)
            return json.loads(data.decode("utf-8"))
        except (OSError, http.client.HTTPException, ValueError) as exc:
            if getattr(exc, "code", None) in (400, 404) or attempt == attempts:
                raise
            log.warning("GET %s failed (%s); retry %s/%s", url[:120], exc, attempt, attempts)
            time.sleep(10.0 * attempt)
    raise AssertionError("unreachable")


def get_agri(path: str, params: dict, fetch: Callable[[str], object] = _get_json, tries: int = 4,
             sleep: Callable[[float], None] | None = None) -> list[dict]:
    """GET an agri-food endpoint; retries while it answers with a status object instead of a list."""
    import time
    sleep = sleep or time.sleep
    url = AGRI + path + ("?" + urlencode(params, safe=",/") if params else "")
    last = None
    for attempt in range(1, tries + 1):
        doc = fetch(url)
        if isinstance(doc, list):
            return doc
        last = doc
        if attempt < tries:
            log.warning("agri-food API not ready (%s); retry %s/%s", str(doc)[:120], attempt, tries)
            sleep(15.0 * attempt)
    raise Unavailable(f"{path}: {str(last)[:200]}")


def jsonstat_rows(doc: dict) -> list[dict]:
    """Flatten a JSON-stat 2.0 dataset into one dict per value: {dimension: category code, ..., "value": v}."""
    ids, sizes, dims = doc["id"], doc["size"], doc["dimension"]
    codes = []
    for d in ids:
        index = dims[d]["category"]["index"]
        codes.append(sorted(index, key=index.get) if isinstance(index, dict) else list(index))
    out = []
    values = doc.get("value") or {}
    items = values.items() if isinstance(values, dict) else enumerate(values)
    for flat, v in items:
        if v is None:
            continue
        r, row = int(flat), {}
        for k in range(len(ids) - 1, -1, -1):
            row[ids[k]] = codes[k][r % sizes[k]]
            r //= sizes[k]
        row["value"] = v
        out.append(row)
    return out


def eurostat_url(dataset: str, params: list[tuple[str, str]]) -> str:
    return EUROSTAT + dataset + "?" + urlencode(params)


# -- parsing helpers --------------------------------------------------------------------------------------
_NUM = re.compile(r"-?[\d.,]+")


def parse_price(text: object) -> float | None:
    """'€44.09' / '€178,00' / '€1,440.00' / 44.09 -> float."""
    if isinstance(text, (int, float)):
        return float(text)
    m = _NUM.search(str(text or ""))
    if not m:
        return None
    s = m.group(0)
    if "," in s and "." in s:
        s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def parse_date(text: str) -> dt.date | None:
    try:
        d, m, y = (int(x) for x in str(text).split("/"))
        return dt.date(y, m, d)
    except (ValueError, TypeError):
        return None


def monthly(points: list[tuple[dt.date, float]]) -> list[list]:
    """Average values per calendar month -> [["YYYY-MM", value], ...] sorted, 4 significant decimals."""
    by: dict[str, list[float]] = defaultdict(list)
    for d, v in points:
        by[f"{d.year:04d}-{d.month:02d}"].append(v)
    return [[m, round(statistics.fmean(vs), 4)] for m, vs in sorted(by.items())]


# -- sections ---------------------------------------------------------------------------------------------
def hicp_section(fetch: Callable[[str], object] = _get_json) -> dict:
    params = [("unit", "I15"), ("sinceTimePeriod", HICP_SINCE)]
    params += [("geo", g) for g in (*COUNTRIES, EU)]
    params += [("coicop18", it.code) for it in HICP_ITEMS]
    rows = jsonstat_rows(fetch(eurostat_url("prc_hicp_minr", params)))  # type: ignore[arg-type]
    series: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for r in rows:
        series[r["coicop18"]][r["geo"]].append([r["time"], round(float(r["value"]), 2)])
    last = max((r["time"] for r in rows), default=None)
    items = []
    for it in HICP_ITEMS:
        s = {g: sorted(v) for g, v in series.get(it.code, {}).items()}
        if s:
            items.append({"code": it.code, "name": it.name, "groups": list(it.groups), "series": s})
    if not items:
        raise Unavailable("prc_hicp_minr: no values")
    return {"source": "Eurostat prc_hicp_minr", "base": "2015=100", "last_period": last, "items": items}


def pli_section(fetch: Callable[[str], object] = _get_json, today: dt.date | None = None) -> dict:
    today = today or dt.date.today()
    params = [("na_item", "PLI_EU27_2020"), ("sinceTimePeriod", str(today.year - 4))]
    params += [("geo", g) for g in COUNTRIES] + [("ppp_cat", c) for c, _ in PLI_CATEGORIES]
    rows = jsonstat_rows(fetch(eurostat_url("prc_ppp_ind", params)))  # type: ignore[arg-type]
    by_year: dict[str, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    for r in rows:
        by_year[r["time"]][r["ppp_cat"]][r["geo"]] = round(float(r["value"]), 1)
    # newest year with Bulgaria and most countries present
    years = sorted((y for y, cats in by_year.items() if cats.get("A010101", {}).get("BG") is not None), reverse=True)
    if not years:
        raise Unavailable("prc_ppp_ind: no values")
    year = years[0]
    prev = years[1] if len(years) > 1 else None
    cats = []
    for code, name in PLI_CATEGORIES:
        vals = by_year[year].get(code)
        if vals:
            cats.append({"code": code, "name": name, "values": vals,
                         "previous": by_year[prev].get(code, {}) if prev else {}})
    return {"source": "Eurostat prc_ppp_ind", "year": year, "previous_year": prev, "categories": cats}


def farm_item(item: FarmItem, fetch: Callable[[str], object] = _get_json, since: dt.date = FARM_SINCE,
              sleep: Callable[[float], None] | None = None) -> dict:
    params = {"memberStateCodes": ",".join(COUNTRIES), "beginDate": since.strftime("%d/%m/%Y"), **item.params}
    rows = get_agri(item.path, params, fetch, sleep=sleep)
    points: dict[str, list[tuple[dt.date, float]]] = defaultdict(list)
    for r in rows:
        if r.get("memberStateCode") not in COUNTRIES or not item.match(r):
            continue
        d, p = parse_date(r.get("beginDate")), parse_price(r.get("price"))
        if d and p is not None and p > 0:
            points[r["memberStateCode"]].append((d, p * item.factor))
    series = {g: monthly(pts) for g, pts in sorted(points.items())}
    if "BG" not in series:
        raise Unavailable(f"{item.key}: no Bulgarian values")
    return {"key": item.key, "name": item.name, "stage": item.stage, "groups": list(item.groups), "note": item.note,
            "unit_label": "кг", "series": series}


def supply_chain(fetch: Callable[[str], object] = _get_json, today: dt.date | None = None,
                 sleep: Callable[[float], None] | None = None) -> list[dict]:
    today = today or dt.date.today()
    # one small request per country and year: the combined request is slow and often cut off by the server
    rows: list[dict] = []
    for g in COUNTRIES:
        for y in range(today.year - 2, today.year + 1):
            (sleep or __import__("time").sleep)(PAUSE_SECONDS)  # the endpoint answers 429 to bursts
            try:
                rows += get_agri("fruitAndVegetable/pricesSupplyChain", {"memberStateCodes": g, "years": str(y)},
                                 fetch, tries=2, sleep=sleep)
            except Unavailable as exc:
                log.warning("supply chain %s %s: %s", g, y, exc)
    if not rows:
        raise Unavailable("fruitAndVegetable/pricesSupplyChain: no rows")
    stage_names = dict(SUPPLY_STAGES)
    # (country, variety, stage) -> points
    pts: dict[tuple[str, str, str], list[tuple[dt.date, float]]] = defaultdict(list)
    for r in rows:
        if r.get("memberStateCode") not in COUNTRIES or r.get("productStage") not in stage_names:
            continue
        if "100" not in str(r.get("unit", "")):
            continue
        d, p = parse_date(r.get("beginDate")), parse_price(r.get("price"))
        if d and p is not None and p > 0:
            pts[(r["memberStateCode"], r.get("variety", ""), r["productStage"])].append((d, p / 100))
    out = []
    for key, name, varieties, groups in SUPPLY_ITEMS:
        stages = []
        for stage, stage_bg in SUPPLY_STAGES:
            series = {}
            for g in COUNTRIES:
                for v in varieties:
                    if pts.get((g, v, stage)):
                        series[g] = monthly(pts[(g, v, stage)])
                        break
            if series:
                stages.append({"stage": stage, "name": stage_bg, "series": series})
        if stages:
            out.append({"key": key, "name": name, "groups": list(groups), "stages": stages})
    return out


@dataclass
class EuBuild:
    doc: dict
    failed: list[str] = field(default_factory=list)


def build_eu(previous: dict | None, generated_at: str, fetch: Callable[[str], object] = _get_json,
             today: dt.date | None = None, sleep: Callable[[float], None] | None = None) -> EuBuild:
    """eu.json. Each section that cannot be fetched keeps its content from ``previous`` (if any)."""
    prev = previous or {}
    prev_farm = {f["key"]: f for f in prev.get("farm", [])}
    failed: list[str] = []

    def attempt(name: str, fn, fallback):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001 - one failed source must not break the page or the job
            log.warning("eu: %s failed (%s); keeping the previous values", name, exc)
            failed.append(name)
            return fallback

    hicp = attempt("hicp", lambda: hicp_section(fetch), prev.get("hicp"))
    pli = attempt("pli", lambda: pli_section(fetch, today), prev.get("pli"))
    farm = []
    for it in FARM_ITEMS:
        f = attempt(f"farm:{it.key}", lambda it=it: farm_item(it, fetch, sleep=sleep), prev_farm.get(it.key))
        if f:
            farm.append(f)
    chain = attempt("supply_chain", lambda: supply_chain(fetch, today, sleep=sleep), prev.get("supply_chain") or [])
    doc = {
        "contract_version": 2,
        "generated_at": generated_at,
        "countries": [{"code": c, "name": COUNTRY_NAMES[c]} for c in (*COUNTRIES, EU)],
        "sources": [
            {"name": "Евростат — индекси на потребителските цени (ХИПЦ) и ценови равнища",
             "url": "https://ec.europa.eu/eurostat/web/hicp"},
            {"name": "Европейска комисия — портал за агро-хранителни данни",
             "url": "https://agridata.ec.europa.eu/extensions/DataPortal/home.html"},
        ],
        "hicp": hicp,
        "pli": pli,
        "farm": farm,
        "supply_chain": chain,
    }
    return EuBuild(doc, failed)


def same_data(a: dict | None, b: dict) -> bool:
    """True when nothing but generated_at differs (so an unchanged run does not create a commit)."""
    if not a:
        return False
    strip = lambda d: {k: v for k, v in d.items() if k != "generated_at"}  # noqa: E731
    return strip(a) == strip(b)
