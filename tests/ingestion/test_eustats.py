"""EU statistics for /zashto: JSON-stat decoding, price parsing, monthly averages, fallbacks."""

import datetime as dt

import pytest

from cenitednes_ingest.sources import eustats as e


def jsonstat(dims: dict[str, list[str]], values: dict[int, float]) -> dict:
    return {"id": list(dims), "size": [len(v) for v in dims.values()],
            "dimension": {d: {"category": {"index": {c: i for i, c in enumerate(cs)}}} for d, cs in dims.items()},
            "value": {str(k): v for k, v in values.items()}}


def test_jsonstat_rows_decodes_row_major_index():
    doc = jsonstat({"geo": ["BG", "DE"], "time": ["2026-09", "2026-10"]}, {0: 1.0, 1: 2.0, 3: 4.0})
    rows = e.jsonstat_rows(doc)
    assert rows == [{"geo": "BG", "time": "2026-09", "value": 1.0}, {"geo": "BG", "time": "2026-10", "value": 2.0},
                    {"geo": "DE", "time": "2026-10", "value": 4.0}]


@pytest.mark.parametrize("text,expected", [("€44.09", 44.09), ("€178,00", 178.0), ("€1,440.00", 1440.0),
                                           (12.5, 12.5), ("", None), (None, None)])
def test_parse_price(text, expected):
    assert e.parse_price(text) == expected


def test_monthly_averages_weeks():
    pts = [(dt.date(2026, 11, 2), 1.0), (dt.date(2026, 11, 9), 2.0), (dt.date(2026, 10, 5), 4.0)]
    assert e.monthly(pts) == [["2026-10", 4.0], ["2026-11", 1.5]]


def fake_fetch(responses: dict[str, object]):
    calls = []

    def fetch(url: str):
        calls.append(url)
        for key, doc in responses.items():
            if key in url:
                if isinstance(doc, Exception):
                    raise doc
                return doc
        return {"code": "303001", "description": "SUSPENDED"}
    fetch.calls = calls
    return fetch


def test_get_agri_retries_while_suspended_then_gives_up():
    slept = []
    with pytest.raises(e.Unavailable):
        e.get_agri("rawMilk/prices", {}, fake_fetch({}), tries=3, sleep=slept.append)
    assert len(slept) == 2


def test_farm_item_converts_to_eur_per_kg_and_filters():
    rows = [
        {"memberStateCode": "BG", "product": "Raw milk", "price": "€44.00", "beginDate": "01/11/2026"},
        {"memberStateCode": "BG", "product": "Organic raw milk", "price": "€68.00", "beginDate": "01/11/2026"},
        {"memberStateCode": "DE", "product": "Raw milk", "price": "€46.00", "beginDate": "01/11/2026"},
        {"memberStateCode": "FR", "product": "Raw milk", "price": "€50.00", "beginDate": "01/11/2026"},
    ]
    item = next(i for i in e.FARM_ITEMS if i.key == "raw-milk")
    f = e.farm_item(item, fake_fetch({"rawMilk": rows}), sleep=lambda s: None)
    assert f["series"] == {"BG": [["2026-11", 0.44]], "DE": [["2026-11", 0.46]]}
    assert "prasno-mlyako" in f["groups"]


def test_build_eu_keeps_previous_sections_when_sources_fail():
    previous = {"hicp": {"items": ["old"]}, "pli": {"year": "2023"},
                "farm": [{"key": "raw-milk", "series": {"BG": [["2026-01", 0.4]]}}], "supply_chain": [{"key": "apples"}]}
    pli_doc = jsonstat({"na_item": ["PLI_EU27_2020"], "ppp_cat": ["A010101"], "geo": ["BG", "DE"], "time": ["2024"]},
                       {0: 87.1, 1: 102.9})
    fetch = fake_fetch({"prc_hicp_minr": OSError("down"), "prc_ppp_ind": pli_doc})
    res = e.build_eu(previous, "2026-12-11T10:00:00+02:00", fetch, today=dt.date(2026, 12, 11), sleep=lambda s: None)
    doc = res.doc
    assert doc["hicp"] == {"items": ["old"]}                      # kept
    assert doc["pli"]["year"] == "2024"                           # refreshed
    assert doc["pli"]["categories"][0]["values"] == {"BG": 87.1, "DE": 102.9}
    assert [f["key"] for f in doc["farm"]] == ["raw-milk"]        # only the one we had before
    assert doc["supply_chain"] == [{"key": "apples"}]
    assert "hicp" in res.failed and "farm:eggs" in res.failed
    assert [c["code"] for c in doc["countries"]] == ["BG", "DE", "ES", "IT", "HR", "RO", "EU27_2020"]


def test_same_data_ignores_generated_at():
    a = {"generated_at": "x", "pli": 1}
    assert e.same_data(a, {"generated_at": "y", "pli": 1})
    assert not e.same_data(a, {"generated_at": "y", "pli": 2})
    assert not e.same_data(None, a)


def test_hicp_items_map_only_tracked_groups():
    import json
    from pathlib import Path
    cfg = json.loads((Path(__file__).resolve().parents[2] / "config" / "tracked_groups.json").read_text(encoding="utf-8"))
    slugs = {g["slug"] for g in (cfg["groups"] if isinstance(cfg, dict) else cfg)}
    used = {s for it in e.HICP_ITEMS for s in it.groups} | {s for it in e.FARM_ITEMS for s in it.groups} \
        | {s for it in e.SUPPLY_ITEMS for s in it[3]}
    assert used <= slugs, used - slugs


def test_site_publish_keeps_eu_json(tmp_path):
    from cenitednes_ingest import sitegen
    out = tmp_path / "data"
    out.mkdir()
    (out / "eu.json").write_text('{"x": 1}', encoding="utf-8")
    (out / "old.json").write_text("{}", encoding="utf-8")
    sitegen.publish_dir(out, {"index.json": "{}"})
    assert sorted(p.name for p in out.iterdir()) == ["eu.json", "index.json"]
    assert (out / "eu.json").read_text(encoding="utf-8") == '{"x": 1}'
