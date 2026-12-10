import datetime as dt
import json
from pathlib import Path

import pytest

from cenitednes_ingest import sitegen
from cenitednes_ingest.sources import kzpsite
from cenitednes_ingest.sources.kzpsite import KzpRow

from test_sitegen import CONFIG, KAUFLAND, LIDL, SEEDS, SOFIA, make_archive

FIXTURE = Path(__file__).parent / "fixtures" / "kzp_compare_sofia_6.html"


def test_parse_real_compare_page():
    rows = kzpsite.parse_compare(FIXTURE.read_text(encoding="utf-8"))
    assert len(rows) == 16
    assert rows[0] == KzpRow(pos=1, account="100", name="КОМЕ СВА (КОМЕ ООД)", today=0.79, yesterday=0.79, promo_today=True)
    billa = next(r for r in rows if r.account == "5")
    assert billa.name == "Билла (Билла България ЕООД)" and billa.yesterday == 1.34 and billa.today == 1.29
    assert [r.pos for r in rows] == list(range(1, 17))


def test_fetch_city_marks_failed_pages_and_trips_after_three():
    calls = []

    def flaky(city, kzp_set):
        calls.append(kzp_set)
        if kzp_set == 2:
            raise OSError("boom")
        return [KzpRow(1, "9", "X", 1.0, 1.0, False)]

    out = kzpsite.fetch_city("68134", {"a": 1, "b": 2, "c": 3}, flaky, pause=0)
    assert out["b"] is None and out["a"][0]["account"] == "9" and out["c"][0]["today"] == 1.0

    def down(city, kzp_set):
        raise OSError("down")

    with pytest.raises(kzpsite.SiteUnavailable):
        kzpsite.fetch_city("68134", {f"g{i}": i for i in range(10)}, down, pause=0)


def test_kzp_column_prefers_matching_day():
    pairs = [(1.0, {"today": 0.9, "yesterday": 1.0}), (2.0, {"today": 2.0, "yesterday": 2.0}),
             (3.0, {"today": 2.5, "yesterday": 3.0})]
    assert sitegen.kzp_column(pairs) == ("yesterday", 3)
    assert sitegen.kzp_column([(1.0, {"today": 1.0, "yesterday": 1.0})]) == ("today", 1)


# ------------------------------------------------------------------ end to end: provenance + baskets
def basket_gen(tmp_path, fetcher):
    cfg = tmp_path / "tracked_groups.json"
    cfg.write_text(json.dumps(CONFIG, ensure_ascii=False), encoding="utf-8")
    baskets = tmp_path / "baskets.json"
    baskets.write_text(json.dumps({"baskets": [{"slug": "malka", "name": "Малка", "groups": ["prasno-mlyako"]},
                                               {"slug": "golyama", "name": "Голяма", "groups": "all"}]}), encoding="utf-8")
    paths = sitegen.Paths(out=tmp_path / "out", state=tmp_path / "data", config=cfg, seeds=SEEDS, baskets=baskets)
    return sitegen.SiteGenerator(paths, now=dt.datetime(2026, 12, 4, 14, 0, tzinfo=sitegen.SOFIA_TZ),
                                 kzp_fetcher=fetcher, kzp_pause=0)


def archive(tmp_path):
    return make_archive(tmp_path / "2026-12-04.zip", {
        f"Лидл България_{LIDL}.csv": [
            (SOFIA, "Лидл София 1", "Прясно мляко 3% 1 л", "L1", "6", "1.29", ""),
            (SOFIA, "Лидл София 2", "Прясно мляко 3% 1 л", "L1", "6", "1.35", "1.19"),
        ],
        f"Кауфланд България_{KAUFLAND}.csv": [(SOFIA, "Кауфланд Люлин", "KLC Прясно мляко 3% 1л", "K1", "6", "1.22", "")],
    })


def test_offers_carry_their_source_and_index_lists_entities(tmp_path):
    gen = basket_gen(tmp_path, None)
    gen.process(archive(tmp_path), dt.date(2026, 12, 4))
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    lidl = doc["cities"][SOFIA]["chains"][0]
    assert lidl["offers"][0]["source"] == {"eik": LIDL, "store": "Лидл София 2", "ekatte": SOFIA, "line": 3}
    assert "min_pack" not in lidl and "unit_prices" not in lidl
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    ents = {c["slug"]: c["entities"] for c in index["chains"]}
    assert ents["lidl"] == [{"eik": LIDL, "name": "Лидл България", "file": f"Лидл България_{LIDL}.csv", "kzp_account": None}]


def test_baskets_compare_with_kzp_site(tmp_path):
    seen = []

    def fake(city, kzp_set):
        seen.append((city, kzp_set))
        if city != SOFIA:
            return []
        return [KzpRow(1, "12", "Кауфланд България", today=1.10, yesterday=1.22, promo_today=True),
                KzpRow(2, "2", "Лидл България", today=1.19, yesterday=1.19, promo_today=False)]

    gen = basket_gen(tmp_path, fake)
    gen.process(archive(tmp_path), dt.date(2026, 12, 4))
    assert (SOFIA, 6) in seen and len(seen) == len(sitegen.BIG_CITIES)  # one group, every big city
    doc = json.loads((tmp_path / "out" / "baskets.json").read_text(encoding="utf-8"))
    assert [b["slug"] for b in doc["baskets"]] == ["malka", "golyama"]
    sofia = doc["cities"][SOFIA]
    # our Kaufland 1.22 and Lidl 1.19 match the "yesterday" column twice, "today" once -> yesterday
    assert sofia["kzp"]["column"] == "yesterday" and sofia["kzp"]["chain_prices_matched"] == 2
    item = sofia["baskets"]["malka"]["items"][0]
    assert item["ours"]["chain"] == "lidl" and item["ours"]["price"] == 1.19
    assert item["ours"]["source"]["store"] == "Лидл София 2"
    assert item["kzp"] == {"name": "Лидл България", "chain": "lidl", "eik": LIDL, "account": "2", "price": 1.19, "promo": None}
    assert item["status"] == "same"
    b = sofia["baskets"]["malka"]
    assert b["ours_total"] == 1.19 and b["compared_kzp_total"] == 1.19 and b["same_items"] == 1
    assert [c["chain"] for c in b["chains"]] == ["lidl", "kaufland"] and b["chains"][0]["complete"]
    accounts = json.loads((tmp_path / "data" / "state" / "kzp_accounts.json").read_text(encoding="utf-8"))
    assert accounts == {"Кауфланд България": "12", "Лидл България": "2"}
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    assert {c["slug"]: c["entities"][0]["kzp_account"] for c in index["chains"]} == {"lidl": "2", "kaufland": "12"}

    # a re-run of the same date on the same day reuses the cached pages
    seen.clear()
    gen.process(archive(tmp_path), dt.date(2026, 12, 4))
    assert seen == []


def test_kzp_site_down_does_not_break_the_run(tmp_path):
    def down(city, kzp_set):
        raise OSError("down")

    gen = basket_gen(tmp_path, down)
    gen.process(archive(tmp_path), dt.date(2026, 12, 4))
    doc = json.loads((tmp_path / "out" / "baskets.json").read_text(encoding="utf-8"))
    sofia = doc["cities"][SOFIA]
    assert sofia["kzp"] is None and sofia["baskets"]["malka"]["items"][0]["status"] == "no_kzp"
    assert sofia["baskets"]["malka"]["ours_total"] == 1.19


def test_real_baskets_config_is_valid():
    cfg = sitegen.load_config(sitegen.Path(__file__).resolve().parents[2] / "config" / "tracked_groups.json")
    baskets = sitegen.load_baskets(Path(__file__).resolve().parents[2] / "config" / "baskets.json",
                                   [g.slug for g in cfg.groups])
    assert [b.slug for b in baskets] == ["malka", "golyama"] and len(baskets[1].groups) == len(cfg.groups)
