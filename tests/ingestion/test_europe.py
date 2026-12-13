"""Shop prices abroad: Croatian official price lists -> europe.json."""
import datetime as dt
import json
from pathlib import Path

import pytest

from cenitednes_ingest import europe
from cenitednes_ingest.sitegen import FOREIGN_FILES
from cenitednes_ingest.sources import hrprices as hr

ROOT = Path(__file__).resolve().parents[2]
RULES = hr.load_rules(ROOT / "config" / "hr_groups.json")
RULE = {r.slug: r for r in RULES}
NO_RS = ROOT / "config" / "does-not-exist.json"  # Croatia-only runs (Serbia: test_rsprices.py, Romania: test_roprices.py)

LIDL_HEAD = ("NAZIV_ROBE;SIFRA_ROBE;MARKA_ROBE;NETO_KOLICINA;JEDINICA_MJERE;MALOPRODAJNA_CIJENA_ROBE;"
             "MPC_ZA_VRIJEME_POSEBNOG_OBLIKA_PRODAJE;NAJNIZA_CIJENA_U_POSLJ_30_DANA;CIJENA_ZA_JEDINICIN_MJERE_ROBE;"
             "BARKOD_ROBE;EAN_BARKOD_ROBE;BAZNA_CIJENA_ROBE\n")
LIDL = LIDL_HEAD + (
    "Mrkva rinfuza;82755;;1;kg (1kg);0,49;;;0,49;;;MPC na 2.5.2025: 0,79€\n"
    "Suncokretovo ulje;1;Vitasia;0,92;ml (1 L);1,49;;;1,62;123;123;\n"
    "Jaja, razred M, 10kom.;2;;0,6;kom (1 kom);2,69;2,39;2,69;0,24;456;456;\n"
)
KAUF_HEAD = ("naziv proizvoda\tšifra proizvoda\tmarka proizvoda\tneto količina(KG)\tjedinica mjere\tmaloprod.cijena(EUR)\t"
             "akc.cijena, A=akcija\tkol.jed.mj.\tjed.mj. (1 KOM/L/KG)\tcijena jed.mj.(EUR)\tMPC poseb.oblik prod\t"
             "Najniža MPC u 30dana\tSidrena cijena\tbarkod\tkategorija proizvoda\n")
KAUF = KAUF_HEAD + (
    "PIK Kobasica Roštiljska 460g\t00010465\tPIK\t0.460\tKOM\t       4,19\tA\t1\tKG\t9,109\t       4,19\t5,29\t\t3850139171587\tHRANA\n"
    "Krastavac\t09700739\t#\t1\tKG\t       1,59\t\t1.000\t\t\t\t\t\t2832561000000\tHRANA\n"
    "Toco jabuka mrkva 1 l\t1\t#\t1\tL\t       0,99\t\t1\tL\t0,99\t\t\t\t1\tHRANA\n"
    "Mrkva_OC\t2\t#\t1\tKG\t       0,89\t\t1\tKG\t0,89\t\t\t\t2\tHRANA\n"
)
KONZ_HEAD = ("NAZIV PROIZVODA;ŠIFRA PROIZVODA;MARKA PROIZVODA;NETO KOLIČINA;JEDINICA MJERE;MALOPRODAJNA CIJENA;"
             "POSEBAN OBLIK PRODAJE;CIJENA ZA JEDINICU MJERE;BARKOD;EAN BARKOD;BAZNA CIJENA\n")
KONZ = KONZ_HEAD + (
    "MRKVA;01401501;;1.00 kg;kg;0.89;NE;0.89;3850334173126;3850334173126;0.79\n"
    "ULJE SUNCOKRET K PLUS 1L;1;K PLUS;1.00 l;ko;1.49;NE;1.49;1;1;1.49\n"
    "JAJA SVJEŽA GASTRO M 10/1;2;;0.60 kg;ko;1.39;NE;1.39;2;2;1.39\n"
    "MLIJEKO ČOKOLADNO 'ZB 200ML VINDIJA;3;Z BREGOV;0.20 l;ko;1.19;NE;5.95;3;3;0.99\n"
)


def test_parsers_map_columns():
    lidl = hr.parse_lidl(LIDL)
    assert lidl[0].name == "Mrkva rinfuza" and lidl[0].price == 0.49 and lidl[0].base == "kg"
    eggs = lidl[2]
    assert eggs.promo and eggs.price == 2.39 and eggs.regular == 2.69
    kauf = hr.parse_kaufland(KAUF)
    assert kauf[0].promo and kauf[0].price == 4.19 and kauf[0].qty == 0.46
    assert not kauf[1].promo and kauf[1].price == 1.59
    konz = hr.parse_konzum(KONZ)
    assert konz[0].qty == 1.0 and konz[0].base == "kg"
    assert konz[3].qty == pytest.approx(0.2) and konz[3].base == "l"


def test_num_handles_both_decimal_styles():
    assert hr.num("1.234,56") == 1234.56
    assert hr.num("1,234.56") == 1234.56
    assert hr.num("       4,19") == 4.19
    assert hr.num("A") is None and hr.num("") is None


def test_rules_skip_juice_gastro_and_use_name_quantity():
    kauf = hr.parse_kaufland(KAUF)
    assert [m["name"] for m in hr.match(kauf, RULE["morkovi"])] == ["Mrkva_OC"]  # not "Toco jabuka mrkva 1 l"
    konz = hr.parse_konzum(KONZ)
    assert hr.match(konz, RULE["yaytsa-m"]) == []                              # catering pack skipped
    lidl = hr.match(hr.parse_lidl(LIDL), RULE["yaytsa-m"])
    assert lidl[0]["unit_price"] == pytest.approx(0.239) and lidl[0]["qty"] == 10
    oil = hr.match(hr.parse_lidl(LIDL), RULE["olio"])
    assert oil[0]["unit_price"] == pytest.approx(1.49 / 0.92, abs=1e-3)


def test_approximate_weight_keeps_per_kg_price():
    a = hr.HrArticle("KPur.Pile svježe cca 1,6 kg_OC", "", "1", "", 3.09, 3.09, False, 1.0, "kg", 3.09)
    assert hr.unit_price(a, RULE["tsyalo-pile"]) == (3.09, 1.0)


def test_rules_only_use_tracked_groups():
    tracked = {g["slug"] for g in json.loads((ROOT / "config" / "tracked_groups.json").read_text(encoding="utf-8"))["groups"]}
    assert {r.slug for r in RULES} <= tracked


def _fake_get(files: dict[str, str], broken: set[str] = frozenset()):
    lidl_url = "https://www.lidl.hr/explore/assets/webPriceData/hr/Supermarket_1_Zagreb_cjenik_20261211_0715.csv"
    kauf_path = "/akcije-novosti/popis-mpc.assetSearch.id=assetList_1.json"
    konz_url = "https://d2.cloudfront.net/20261211-1,SUPERMARKET,ILICA 1 10000 ZAGREB,MAXI-0001,ROBA,1,20261211_0526.CSV"
    pages = {
        "https://www.lidl.hr/c/cijene/s10073252": f'<a href="{lidl_url}">x</a>',
        lidl_url: files["lidl"],
        "https://www.kaufland.hr/akcije-novosti/popis-mpc.html": f'<div data-props="{{&#34;dataUrlAssets&#34;:&#34;{kauf_path}&#34;}}">',
        "https://www.kaufland.hr" + kauf_path: json.dumps([{"label": "Hipermarket_Zagreb_1_cjenik_20261211_0730.csv",
                                                           "path": "/a/Hipermarket_Zagreb_1.csv"}]),
        "https://www.kaufland.hr/a/Hipermarket_Zagreb_1.csv": files["kaufland"],
        "https://www.konzum.hr/cjenici?date=2026-12-11&page=1": f'<a href="{konz_url}">x</a>',
        konz_url: files["konzum"],
    }

    def get(url: str) -> str:
        if any(b in url for b in broken):
            raise OSError("down")
        for k, v in pages.items():
            if url == k or url.replace("%20", " ") == k:
                return v
        raise OSError(f"unexpected {url}")
    return get


def _big(text: str) -> str:  # the builder rejects lists with fewer than 500 articles
    head, *rows = text.splitlines(keepends=True)
    return head + "".join(rows * 200)


def test_build_europe_end_to_end_and_fallback():
    files = {"lidl": _big(LIDL), "kaufland": _big(KAUF), "konzum": _big(KONZ)}
    ref = {"morkovi": 0.975, "olio": 2.04, "yaytsa-m": 0.265, "krastavitsi": 2.55}
    res = europe.build_europe(None, "t", ROOT / "config" / "hr_groups.json", dt.date(2026, 12, 11), ref,
                              get=_fake_get(files), sleep=lambda s: None, rs_rules_path=NO_RS, ro_rules_path=NO_RS)
    assert res.failed == []
    hrc = res.doc["countries"][0]
    assert hrc["code"] == "HR" and hrc["date"] == "2026-12-11"
    assert [c["chain"] for c in hrc["chains"]] == ["lidl", "kaufland", "konzum"]
    carrots = hrc["groups"]["morkovi"]
    assert [o["chain"] for o in carrots["offers"]] == ["lidl", "kaufland", "konzum"]
    assert carrots["min_unit_price"] == 0.49 and carrots["median_unit_price"] == 0.89
    assert hrc["chains"][0]["url"].endswith(".csv")

    # next day Lidl is down: its block and offers are carried over, the others are fresh
    again = europe.build_europe(res.doc, "t2", ROOT / "config" / "hr_groups.json", dt.date(2026, 12, 11), ref,
                                get=_fake_get(files, broken={"lidl.hr"}), sleep=lambda s: None,
                                rs_rules_path=NO_RS, ro_rules_path=NO_RS)
    assert again.failed == ["HR:lidl"]
    hr2 = again.doc["countries"][0]
    assert {c["chain"] for c in hr2["chains"]} == {"lidl", "kaufland", "konzum"}
    assert hr2["groups"]["morkovi"]["offers"][0]["chain"] == "lidl"
    assert europe.same_data(res.doc, again.doc)


def test_floor_drops_data_errors_against_bulgarian_median():
    m = {"kaufland": {"morkovi": [{"name": "x", "brand": "", "ean": "", "price": 0.05, "regular": 0.05, "promo": False,
                                   "qty": 1.0, "unit_price": 0.05},
                                  {"name": "Mrkva", "brand": "", "ean": "", "price": 0.89, "regular": 0.89, "promo": False,
                                   "qty": 1.0, "unit_price": 0.89}]}}
    out = europe._country_groups(m, {"morkovi": "kg"}, {"morkovi": 0.975})
    assert out["morkovi"]["offers"][0]["unit_price"] == 0.89 and out["morkovi"]["offers"][0]["matches"] == 1


def test_reference_medians_and_foreign_file():
    idx = {"groups": [{"slug": "a", "national": {"median_unit_price": 1.5}}, {"slug": "b", "national": None}]}
    assert europe.reference_medians(idx) == {"a": 1.5}
    assert "europe.json" in FOREIGN_FILES


def test_store_label():
    assert hr.store_label("66089976432_Supermarket_269_Ulica Julija Knifera_10_10020_Zagreb_cjenik robe_1_20261211_0715") \
        == "Ulica Julija Knifera 10, 10020 Zagreb"
    assert hr.store_label("47432874968_Hipermarket_Antuna_Soljana_43_Zagreb_5630_cjenik robe_1_20261211_0730") \
        == "Antuna Soljana 43 Zagreb"


def test_declared_unit_price_wins_over_a_disagreeing_quantity():
    a = hr.HrArticle("Svježe mlijeko 3,2% m.m.", "", "1", "", 0.99, 0.99, False, 1.03, "l", 0.99)
    assert hr.unit_price(a, RULE["prasno-mlyako"]) == (0.99, 1.0)
