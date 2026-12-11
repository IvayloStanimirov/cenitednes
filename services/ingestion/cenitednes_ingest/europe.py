"""Shop prices of our tracked product groups in other EU countries -> apps/web/public/data/europe.json.

Today: Croatia, from the chains' official daily price lists (see sources/hrprices.py). For each chain we
read one Zagreb store, match its articles to our groups with config/hr_groups.json and keep the cheapest
matching article per group, with the official file as the proof link.

Robustness: a chain whose file cannot be found, downloaded or parsed keeps its previous block (with its
own, older date) instead of failing the job; the file is rewritten only when the data changed.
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

    groups = _country_groups(matches, {r.slug: r.unit for r in rules}, reference)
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

    dates = sorted(c["date"] for c in chains if c.get("date"))
    doc = {**HR_META, "date": dates[-1] if dates else None, "chains": chains, "groups": dict(sorted(groups.items()))}
    return doc, failed


def build_europe(previous: dict | None, generated_at: str, rules_path: Path, today: dt.date, reference: dict[str, float],
                 get: Callable[[str], str] = hr._get_text,
                 sleep: Callable[[float], None] = time.sleep) -> EuropeResult:
    prev_countries = {c["code"]: c for c in (previous or {}).get("countries", [])}
    rules = hr.load_rules(rules_path)
    hr_doc, failed = build_croatia(prev_countries.get("HR"), rules, today, reference, get, sleep)
    countries = [hr_doc] if hr_doc["chains"] else ([prev_countries["HR"]] if "HR" in prev_countries else [])
    return EuropeResult({"generated_at": generated_at, "countries": countries}, failed)


def reference_medians(index: dict | None) -> dict[str, float]:
    """Bulgarian national median unit price per group, from the site's index.json."""
    return {g["slug"]: g["national"]["median_unit_price"] for g in (index or {}).get("groups", [])
            if g.get("national") and g["national"].get("median_unit_price")}


def same_data(a: dict | None, b: dict) -> bool:
    if a is None:
        return False
    return {k: v for k, v in a.items() if k != "generated_at"} == {k: v for k, v in b.items() if k != "generated_at"}
