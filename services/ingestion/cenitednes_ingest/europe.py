"""Shop prices of our tracked product groups in other European countries -> apps/web/public/data/europe.json.

- Croatia: the chains' official daily price lists (sources/hrprices.py), one Zagreb store per chain, rules
  in config/hr_groups.json.
- Serbia: the chains' official price lists (sources/rsprices.py), today Lidl, one Belgrade store, rules in
  config/rs_groups.json; dinars converted to euros at the National Bank of Serbia's middle rate of the day.
- Romania: Lidl Romania's published daily national price list (sources/roprices.py, a PDF), rules in
  config/ro_groups.json; lei converted to euros at the European Central Bank's reference rate.

For each chain we match its articles to our groups and keep the cheapest matching article per group, with
the official file as the proof link.

Robustness: a chain (or country) whose file cannot be found, downloaded or parsed keeps its previous block
(with its own, older date) instead of failing the job; the file is rewritten only when the data changed.
"""

from __future__ import annotations

import datetime as dt
import logging
import statistics
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from .sources import hrprices as hr
from .sources import roprices as ro
from .sources import rsprices as rs

log = logging.getLogger(__name__)

# an article below this share of the group's Bulgarian national median is treated as a data error (wrongly
# declared pack size, per-piece price of a weighed item ...) and skipped. Bulgaria is the reference because
# the foreign matches themselves can be noisy; no plausible EU shelf price is 5x below the Bulgarian median.
FLOOR_SHARE = 0.2

HR_META = {
    "code": "HR",
    "name": "Хърватия",
    "city": "Загреб",
    "source": {
        "name": "Официални дневни ценови листи на веригите (задължителни в Хърватия от 2025 г.)",
        "url": "https://mingo.gov.hr/",
    },
    "method": "По един магазин на верига в Загреб; за всеки продукт — най-евтиният подходящ артикул на веригата, "
              "сравнен по цена за кг / л / брой.",
}


RS_META = {
    "code": "RS",
    "name": "Сърбия",
    "city": "Белград",
    "source": {
        "name": "Официални ценови листи на веригите (задължителни в Сърбия от 1 септември 2026 г.)",
        "url": "https://data.gov.rs/",
    },
    "method": "Един магазин на Lidl в Белград; за всеки продукт — най-евтиният подходящ артикул, сравнен по цена за "
              "кг / л / брой. Цените са в динари и са превърнати в евро по официалния курс на Народната банка на Сърбия.",
}


RO_META = {
    "code": "RO",
    "name": "Румъния",
    "city": "цялата страна",
    "source": {
        "name": "Дневният ценоразпис, който Lidl Румъния публикува на сайта си (еднакъв за всички магазини)",
        "url": "https://www.lidl.ro/c/preturile-la-zi/s10019622",
    },
    "method": "Националните цени на Lidl в Румъния; за всеки продукт — най-евтиният подходящ артикул, сравнен по цена за "
              "кг / л / брой. Цените са в леи и са превърнати в евро по референтния курс на Европейската централна банка.",
}


@dataclass
class EuropeResult:
    doc: dict
    failed: list[str] = field(default_factory=list)


def _offer(chain: str, m: dict) -> dict:
    return {"chain": chain, "name": m["name"], "brand": m["brand"] or None, "ean": m["ean"] or None,
            "price": round(m["price"], 2), "regular_price": round(m["regular"], 2), "promo": bool(m["promo"]),
            "qty": round(m["qty"], 4), "unit_price": round(m["unit_price"], 4)}


def _country_groups(per_chain: dict[str, dict[str, list[dict]]], units: dict[str, str],
                    reference: dict[str, float]) -> dict[str, dict]:
    """per_chain: chain -> group -> matches (sorted); reference: group -> Bulgarian national median.
    Returns group -> {unit, offers, min, median}."""
    out: dict[str, dict] = {}
    for slug, unit in units.items():
        floor = reference.get(slug, 0) * FLOOR_SHARE
        offers = []
        for chain, groups in sorted(per_chain.items()):
            ok = [m for m in groups.get(slug, []) if m["unit_price"] >= floor]
            if ok:
                offers.append({**_offer(chain, ok[0]), "matches": len(ok)})
        if not offers:
            continue
        offers.sort(key=lambda o: (o["unit_price"], o["chain"]))
        prices = [o["unit_price"] for o in offers]
        out[slug] = {"unit": unit, "offers": offers, "min_unit_price": prices[0],
                     "median_unit_price": round(statistics.median(prices), 4)}
    return out


def build_croatia(previous: dict | None, rules: list[hr.HrRule], today: dt.date, reference: dict[str, float],
                  get: Callable[[str], str] = hr._get_text,
                  sleep: Callable[[float], None] = time.sleep) -> tuple[dict, list[str]]:
    prev_chains = {c["chain"]: c for c in (previous or {}).get("chains", [])}
    prev_groups = (previous or {}).get("groups", {})

    def konzum() -> hr.StoreFile | None:
        for d in (today, today - dt.timedelta(days=1)):
            sf = hr.find_konzum(d.isoformat(), get)
            if sf:
                return sf
        return None

    finders: dict[str, Callable[[], hr.StoreFile | None]] = {
        "lidl": lambda: hr.find_lidl(get),
        "kaufland": lambda: hr.find_kaufland(get),
        "konzum": konzum,
    }
    chains: list[dict] = []
    matches: dict[str, dict[str, list[dict]]] = {}
    kept: list[str] = []
    failed: list[str] = []
    for chain, find in finders.items():
        try:
            sf = find()
            if sf is None:
                raise ValueError("no Zagreb price list found")
            articles = hr.PARSERS[chain](get(sf.url))
            if len(articles) < 500:
                raise ValueError(f"only {len(articles)} articles")
            matches[chain] = {r.slug: hr.match(articles, r) for r in rules}
            chains.append({"chain": chain, "name": hr.CHAIN_NAMES[chain], "store": sf.store, "url": sf.url,
                           "date": sf.date, "articles": len(articles)})
        except Exception as exc:  # one chain never stops the others
            log.warning("HR %s failed: %s", chain, exc)
            failed.append(f"HR:{chain}")
            if chain in prev_chains:
                chains.append(prev_chains[chain])
                kept.append(chain)
        sleep(hr.PAUSE_SECONDS)

    groups = _finish_groups(_country_groups(matches, {r.slug: r.unit for r in rules}, reference), kept, prev_groups, rules)
    dates = sorted(c["date"] for c in chains if c.get("date"))
    doc = {**HR_META, "date": dates[-1] if dates else None, "chains": chains, "groups": dict(sorted(groups.items()))}
    return doc, failed


def _finish_groups(groups: dict[str, dict], kept: list[str], prev_groups: dict, rules: list[hr.HrRule]) -> dict[str, dict]:
    """Carry the previous offers of chains that could not be read today; add notes; recompute min/median."""
    for chain in kept:  # carry the old offers of a chain whose list could not be read today
        for slug, g in prev_groups.items():
            old = [o for o in g.get("offers", []) if o["chain"] == chain]
            if not old:
                continue
            tgt = groups.setdefault(slug, {"unit": g["unit"], "offers": []})
            tgt["offers"] = sorted(tgt["offers"] + old, key=lambda o: (o["unit_price"], o["chain"]))
    notes = {r.slug: r.note for r in rules if r.note}
    for slug, g in groups.items():
        if slug in notes:
            g["note"] = notes[slug]  # what the Croatian product is when it differs from ours
        prices = [o["unit_price"] for o in g["offers"]]
        g["min_unit_price"] = prices[0]
        g["median_unit_price"] = round(statistics.median(prices), 4)
    return groups


def build_serbia(previous: dict | None, rules: list[hr.HrRule], today: dt.date, reference: dict[str, float],
                 get: Callable[[str], str] = rs._get_text,
                 get_bytes: Callable[[str], bytes] = rs._get_bytes) -> tuple[dict | None, list[str]]:
    """Serbia today: Lidl only. On any failure the previous Serbian block is kept as it was."""
    try:
        url = rs.find_lidl(get)
        store = rs.parse_stores(get_bytes(url))
        if len(store.articles) < 500:
            raise ValueError(f"only {len(store.articles)} articles")
        rate = rs.eur_rate(today, get)
        if rate is None:
            raise ValueError("no NBS euro rate")
        arts = [rs.to_eur(a, rate[0]) for a in store.articles]
        matches = {"lidl": {r.slug: hr.match(arts, r) for r in rules}}
        chains = [{"chain": "lidl", "name": "Lidl", "store": store.label, "url": url, "date": store.date,
                   "articles": len(arts)}]
        groups = _finish_groups(_country_groups(matches, {r.slug: r.unit for r in rules}, reference), [], {}, rules)
    except Exception as exc:  # never fails the job
        log.warning("RS lidl failed: %s", exc)
        return previous, ["RS:lidl"]
    doc = {**RS_META, "date": store.date, "currency": {"code": "RSD", "per_eur": round(rate[0], 4), "date": rate[1],
                                                       "source": "Народна банка на Сърбия, среден курс"},
           "chains": chains, "groups": dict(sorted(groups.items()))}
    return doc, []


def build_romania(previous: dict | None, rules: list[hr.HrRule], today: dt.date, reference: dict[str, float],
                  get: Callable[[str], str] = ro._get_text,
                  get_bytes: Callable[[str], bytes] = ro._get_bytes) -> tuple[dict | None, list[str]]:
    """Romania today: Lidl's national list. On any failure the previous Romanian block is kept as it was."""
    try:
        url = ro.find_lidl(get)
        lst = ro.parse_pdf(get_bytes(url))
        if len(lst.articles) < 500:
            raise ValueError(f"only {len(lst.articles)} articles")
        day = lst.date or today.isoformat()
        rate = ro.eur_rate(dt.date.fromisoformat(day), get)
        if rate is None:
            raise ValueError("no ECB lei rate")
        arts = [ro.to_eur(a, rate[0]) for a in lst.articles]
        matches = {"lidl": {r.slug: hr.match(arts, r) for r in rules}}
        chains = [{"chain": "lidl", "name": "Lidl", "store": ro.STORE, "url": url, "date": day, "articles": len(arts)}]
        groups = _finish_groups(_country_groups(matches, {r.slug: r.unit for r in rules}, reference), [], {}, rules)
    except Exception as exc:  # never fails the job
        log.warning("RO lidl failed: %s", exc)
        return previous, ["RO:lidl"]
    doc = {**RO_META, "date": day, "currency": {"code": "RON", "per_eur": round(rate[0], 4), "date": rate[1],
                                                "source": "Европейска централна банка, референтен курс"},
           "chains": chains, "groups": dict(sorted(groups.items()))}
    return doc, []


def build_europe(previous: dict | None, generated_at: str, rules_path: Path, today: dt.date, reference: dict[str, float],
                 get: Callable[[str], str] = hr._get_text,
                 sleep: Callable[[float], None] = time.sleep,
                 rs_rules_path: Path | None = None,
                 rs_get: Callable[[str], str] = rs._get_text,
                 rs_get_bytes: Callable[[str], bytes] = rs._get_bytes,
                 ro_rules_path: Path | None = None,
                 ro_get: Callable[[str], str] = ro._get_text,
                 ro_get_bytes: Callable[[str], bytes] = ro._get_bytes) -> EuropeResult:
    """rules_path: config/hr_groups.json; rs_rules_path / ro_rules_path default to rs_groups.json /
    ro_groups.json next to it (a country is skipped when its file does not exist)."""
    prev_countries = {c["code"]: c for c in (previous or {}).get("countries", [])}
    rules = hr.load_rules(rules_path)
    hr_doc, failed = build_croatia(prev_countries.get("HR"), rules, today, reference, get, sleep)
    countries = [hr_doc] if hr_doc["chains"] else ([prev_countries["HR"]] if "HR" in prev_countries else [])
    rs_path = rs_rules_path or rules_path.with_name("rs_groups.json")
    if rs_path.exists():
        rs_doc, rs_failed = build_serbia(prev_countries.get("RS"), hr.load_rules(rs_path), today, reference,
                                         rs_get, rs_get_bytes)
        failed += rs_failed
        if rs_doc:
            countries.append(rs_doc)
    ro_path = ro_rules_path or rules_path.with_name("ro_groups.json")
    if ro_path.exists():
        ro_doc, ro_failed = build_romania(prev_countries.get("RO"), hr.load_rules(ro_path), today, reference,
                                          ro_get, ro_get_bytes)
        failed += ro_failed
        if ro_doc:
            countries.append(ro_doc)
    return EuropeResult({"generated_at": generated_at, "countries": countries}, failed)


def reference_medians(index: dict | None) -> dict[str, float]:
    """Bulgarian national median unit price per group, from the site's index.json."""
    return {g["slug"]: g["national"]["median_unit_price"] for g in (index or {}).get("groups", [])
            if g.get("national") and g["national"].get("median_unit_price")}


def same_data(a: dict | None, b: dict) -> bool:
    if a is None:
        return False
    return {k: v for k, v in a.items() if k != "generated_at"} == {k: v for k, v in b.items() if k != "generated_at"}
