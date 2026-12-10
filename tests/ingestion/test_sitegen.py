"""Tests for the static-site generator (cenitednes_ingest.sitegen)."""

import csv
import datetime as dt
import hashlib
import json
import zipfile
from decimal import Decimal
from pathlib import Path

import pytest

from cenitednes_ingest import sitegen
from cenitednes_ingest.normalise import parse_quantity
from cenitednes_ingest.sitegen import (
    Group, history_changes, history_docs, load_config, load_size_overrides, name_passes, publish_dir, qty_label,
    resolve_quantity, slugify, transliterate,
)

REPO = Path(__file__).resolve().parents[2]
SEEDS = REPO / "database" / "seeds"
HEADER = '"Населено място","Търговски обект","Наименование на продукта","Код на продукта","Категория","Цена на дребно","Цена в промоция"'
LIDL, KAUFLAND, DUTY_FREE = "131071587", "131129282", "206865244"
SOFIA, PLOVDIV = "68134", "56784"


def parsed(name: str) -> tuple:
    q = parse_quantity(name)
    return (q.pack_count, q.unit_qty, q.total, q.unit, "parsed_name") if q else (None, None, None, None, None)


def group(**kw) -> Group:
    base = dict(slug="g", name="G", description="", category="C", category_slug="c", kzp_category=1, unit="kg")
    base.update(kw)
    return Group(**base)


# ------------------------------------------------------------------ transliteration
@pytest.mark.parametrize("text,slug", [
    ("Прясно мляко", "pryasno-mlyako"), ("София", "sofia"), ("Щастливеца", "shtastlivetsa"),
    ("Жанет", "zhanet"), ("Хасково", "haskovo"), ("Ючбунар", "yuchbunar"), ("Черноморец", "chernomorets"),
    ("Тоалетна хартия", "toaletna-hartia"), ("T Market", "t-market"), ("Абсолют+", "absolyut"),
    ("Яйца M", "yaytsa-m"), ("Брашно тип 500", "brashno-tip-500"), ("Ъгъл", "agal"),
])
def test_slugify(text, slug):
    assert slugify(text) == slug


def test_transliterate_word_final_ia_only():
    assert transliterate("България") == "balgaria"
    assert transliterate("Ияна") == "iyana"


def test_city_slugs_unique_and_most_populous_plain():
    cities = sitegen.load_cities(SEEDS / "ekatte_settlements.csv")
    assert cities[SOFIA].slug == "sofia"
    assert cities["72624"].slug == "dobrich"           # the city
    assert cities["21539"].slug == "dobrich-hkv09"     # a village with the same name
    slugs = [c.slug for c in cities.values()]
    assert len(slugs) == len(set(slugs))


def test_every_city_has_a_region():
    cities = sitegen.load_cities(SEEDS / "ekatte_settlements.csv")
    assert {c.municipality[:3] for c in cities.values()} == set(sitegen.REGIONS)
    assert cities[SOFIA].region == "София (столица)"
    assert cities["72624"].region == "Добрич" and cities["21539"].region == "Хасково"
    samokov = next(c for c in cities.values() if c.name == "Самоков" and c.municipality.startswith("SFO"))
    assert samokov.region == "София (област)"


def test_chain_resolver_merges_brands():
    r = sitegen.ChainResolver(SEEDS / "retailer_brands.csv", {"130007884": "BILLA"})
    assert r.resolve("206255903", "ФАНТАСТИКО (ФАНТАСТИКО ГРУП ООД)") == ("fantastico", "Фантастико")
    assert r.resolve("831556063", "ФАНТАСТИКО (ДАР Г.Н.)") == ("fantastico", "Фантастико")
    assert r.resolve("204096886", "Хипермаркет Жанет (Жанет Свиленград ООД)")[0] == "zhanet"
    assert r.resolve("130007884", "Билла (Билла България ЕООД)") == ("billa", "BILLA")
    assert r.resolve("999999999", "МАГАЗИНИ БИЛЯНА (ЕРАГОН ООД)") == ("magazini-bilyana", "Магазини Биляна")


# ------------------------------------------------------------------ real config sanity
def test_real_config_is_consistent_with_seeds():
    cfg = load_config(REPO / "config" / "tracked_groups.json")
    assert len(cfg.groups) == 41
    with open(SEEDS / "kzp_categories.csv", encoding="utf-8") as fh:
        cats = {int(r["id"]): r for r in csv.DictReader(fh)}
    for g in cfg.groups:
        # group/category slugs are curated URL keys (contract example: prasno-mlyako), not derived
        assert g.slug == slugify(g.slug) and g.category_slug == slugify(g.category_slug)
        assert g.unit == cats[g.kzp_category]["reference_unit"], g.slug
        assert g.category == cats[g.kzp_category]["public_group"], g.slug
    assert len({g.slug for g in cfg.groups}) == 41
    assert DUTY_FREE in cfg.exclude_eiks


# ------------------------------------------------------------------ curation
def test_name_rules_exclude_biscuits_in_butter_and_fat_band():
    cfg = {g.slug: g for g in load_config(REPO / "config" / "tracked_groups.json").groups}
    butter, milk, eggs_m = cfg["krave-maslo"], cfg["prasno-mlyako"], cfg["yaytsa-m"]
    assert not name_passes(butter, "*Булгарче С Масло 250гр")
    assert not name_passes(butter, "КРАВЕ МАСЛО 125Г ХРАНИНВЕСТ СМЕС 51%")
    assert name_passes(butter, "KLC Масло 82% 250гр.")
    assert not name_passes(milk, "Прясно мляко 1.5% 1л")
    assert not name_passes(milk, "Маджаров Прясно мляко без лакт.3,6% 1л")
    assert name_passes(milk, "Прясно Мляко Грош Uht 3.2% 1 Л.")
    assert not name_passes(eggs_m, "ЯЙЦА КУТИЯ XL 6 бр")
    assert not name_passes(eggs_m, "ЯЙЦА L КУТИЯ 10БР")
    assert name_passes(eggs_m, "ЯЙЦА М КУТИЯ 10БР")


def test_size_band_drops_wholesale_and_wrong_size():
    cfg = {g.slug: g for g in load_config(REPO / "config" / "tracked_groups.json").groups}
    sugar, milk = cfg["byala-zahar"], cfg["prasno-mlyako"]
    q = resolve_quantity(sugar, "10Х1КГ БЯЛА КРИСТ.ЗАХАР СЛАДЕЯ", parsed("10Х1КГ БЯЛА КРИСТ.ЗАХАР СЛАДЕЯ"))
    assert q.total == 10 and not sitegen._in_range(sugar, q.total)
    q = resolve_quantity(milk, "ПРЯСНО МЛЯКО ВЕРЕЯ 3% 2л.", parsed("ПРЯСНО МЛЯКО ВЕРЕЯ 3% 2л."))
    assert q.total == 2 and not sitegen._in_range(milk, q.total)


@pytest.mark.parametrize("name,kw,total,basis", [
    ("Жълтуша Сирене краве вакуум ~400 г", {}, Decimal(1), "approx_weight_per_kg"),
    ("КИСЕЛО МЛЯКО 3,6% 400+100 ГР ОПИЦВЕТ", {}, Decimal("0.5"), "sum"),
    ("МАСЛО ПРЕЗИДЕНТ 0.250 ГР", {}, Decimal("0.25"), "scaled_x1000"),
    ("Bebelan Lacta 3 Мляко за деца 1-3г.400гр", {"min_total_qty": Decimal("0.3")}, Decimal("0.4"), "alternative"),
    ("ЕЛИАЗ ХЛЯБ БЯЛ НАРЯЗАН ЗАРЯ 0.830", {}, Decimal("0.83"), "bare_decimal_kg"),
    ("Kaufland Саяна Краве сирене кофа 8 кг.", {"qty_mode": "per_kg"}, Decimal(1), "per_kg"),
    ("КАЙМА ЛУКСА 70-30 кг.", {"qty_mode": "per_kg"}, Decimal(1), "per_kg"),
    ("СВ.ВРАТ БЕЗ.КОСТ БОНИ 500ГР", {"qty_mode": "per_kg"}, Decimal("0.5"), "parsed_name"),
])
def test_resolve_quantity_kg(name, kw, total, basis):
    q = resolve_quantity(group(**kw), name, parsed(name))
    assert (q.total, q.basis) == (total, basis)


@pytest.mark.parametrize("name,unit,total,basis", [
    ("Домлян Масло от краве мляко125г", "kg", Decimal("0.125"), "name_glued"),
    ("Aptamil 1 Адапт.мляко 0-6 м400г Pronutra", "kg", Decimal("0.4"), "name_glued"),
    ("KLC.Краве мляко. UHT.3,5%.1л.", "l", Decimal(1), "name_glued"),
    ("Яйца МИЗИЯ подови М10 бр", "pc", Decimal(10), "name_glued"),
    ("Emeka Paradise Т.хартия,целул.3пл.8 бр.", "pc", Decimal(8), "name_glued"),
    ("КАШКАВАЛ ОТ КРАВЕ МЛЯКО ТРАКИЙКА ЗА КГ", "kg", Decimal(1), "named_per_kg"),
    ("*Кашкавал РАФТИС вак.кг", "kg", Decimal(1), "named_per_kg"),
    ("**КАШКАВАЛ ВИТОША ЕЛЕНА РАЗФ./ КГ", "kg", Decimal(1), "named_per_kg"),
])
def test_resolve_quantity_reads_glued_sizes_and_per_kg_names(name, unit, total, basis):
    q = resolve_quantity(group(unit=unit), name, parsed(name))
    assert (q.total, q.unit, q.basis) == (total, unit, basis)


@pytest.mark.parametrize("name,unit", [
    ("ЯЙЦА L10 ПОДОВО ОТГЛЕЖДАНЕ ДОНЧЕВО", "pc"),       # L10 is not a unit: left to an override
    ("Vereya Прясно мляко 3%", "l"),                    # no size at all
    ("Сирене400г промо800г", "kg"),                     # two glued sizes: ambiguous
    ("ДОМАТИ НА КУБЧЕТА МИСОТА 425МЛ", "kg"),           # ml in a kg group: never converted
])
def test_resolve_quantity_leaves_unknown_sizes_unknown(name, unit):
    q = resolve_quantity(group(unit=unit), name, parsed(name))
    assert q is None or q.unit != unit


def test_resolve_quantity_litres_and_multipack():
    import re
    water = group(unit="l", multipack_re=re.compile("стек|6\\s*бр", re.I), multipack_count=6)
    q = resolve_quantity(water, "Минерална Вода Банкя 1. 5 Л.", parsed("Минерална Вода Банкя 1. 5 Л."))
    assert q.total == Decimal("1.5")
    q = resolve_quantity(water, "ВОДА МИНЕРАЛНА МУЛТИПАК 6 БР Х 1.5 Л", parsed("ВОДА МИНЕРАЛНА МУЛТИПАК 6 БР Х 1.5 Л"))
    assert (q.total, q.pack_count) == (Decimal(9), 6)
    q = resolve_quantity(water, "Velingrad Минерална вода 6x1,5l", parsed("Velingrad Минерална вода 6x1,5l"))
    assert (q.total, q.pack_count) == (Decimal(9), 6)
    assert resolve_quantity(water, "Вода без количество", parsed("Вода без количество")) is None


def test_qty_label():
    assert qty_label(Decimal("0.4"), "kg") == "400 г"
    assert qty_label(Decimal("1.5"), "l") == "1,5 л"
    assert qty_label(Decimal("0.5"), "l") == "500 мл"
    assert qty_label(Decimal(10), "pc") == "10 бр."
    assert qty_label(Decimal(9), "l", 6) == "6 × 1,5 л"


# ------------------------------------------------------------------ history encoding
def test_history_changes_only_and_removal():
    rows = [("2026-12-04", SOFIA, "lidl", "1.29"), ("2026-12-04", SOFIA, "kaufland", "1.22")]
    # Lidl reports unchanged, Kaufland does not report -> nothing to write
    assert history_changes(rows, "2026-12-05", {"lidl"}, {(SOFIA, "lidl"): "1.29"}) == []
    # Lidl changes price and drops the group in Plovdiv where it never was -> one row
    assert history_changes(rows, "2026-12-05", {"lidl"}, {(SOFIA, "lidl"): "1.25"}) == [
        ("2026-12-05", SOFIA, "lidl", "1.25")]
    # Kaufland reports but no longer has the group in Sofia -> removal marker
    assert history_changes(rows, "2026-12-05", {"kaufland"}, {}) == [("2026-12-05", SOFIA, "kaufland", "")]


def test_history_docs_nulls_for_missing_reports():
    rows = [("2026-12-04", SOFIA, "lidl", "1.29"), ("2026-12-04", SOFIA, "kaufland", "1.22"),
            ("2026-12-04", "BG", "lidl", "1.2"), ("2026-12-06", SOFIA, "lidl", "1.25"),
            ("2026-12-07", SOFIA, "kaufland", "")]
    cov = {"2026-12-04": ["kaufland", "lidl"], "2026-12-05": ["lidl"], "2026-12-06": ["kaufland", "lidl"],
           "2026-12-07": ["kaufland", "lidl"]}
    docs = history_docs("x", "l", rows, cov, "2026-12-07")
    assert set(docs) == {SOFIA, "BG"}  # areas without values get no file
    sofia = docs[SOFIA]
    assert sofia["contract_version"] == 2 and sofia["slug"] == "x" and sofia["unit"] == "l"
    assert sofia["dates"] == list(cov)
    assert sofia["chains"]["lidl"] == [1.29, 1.29, 1.25, 1.25]
    assert sofia["chains"]["kaufland"] == [1.22, None, 1.22, None]
    assert sofia["min"] == [1.22, 1.29, 1.22, 1.25]  # 12-05: Kaufland did not report, it cannot set the min
    assert docs["BG"]["chains"] == {"lidl": [1.2, 1.2, 1.2, 1.2]}
    assert sitegen.history_file("x", "BG") == "history/x/national.json"
    assert sitegen.history_file("x", SOFIA) == "history/x/68134.json"


# ------------------------------------------------------------------ end to end on synthetic archives
CONFIG = {
    "exclude_retailers": [{"eik": DUTY_FREE, "name": "Duty free", "reason": "duty free"}],
    "chains": {},
    "groups": [{
        "slug": "prasno-mlyako", "name": "Прясно мляко", "description": "Прясно мляко 2–3,6 %, 1 л",
        "category": "Млечни продукти", "category_slug": "mlechni-produkti", "kzp_category": 6, "unit": "l",
        "min_total_qty": 1, "max_total_qty": 1, "pct_range": [2, 3.7], "exclude_name_regex": "козе",
    }],
}


def make_archive(path: Path, members: dict[str, list[tuple]]) -> Path:
    with zipfile.ZipFile(path, "w") as zf:
        for fname, rows in members.items():
            lines = [HEADER] + [",".join(f'"{v}"' for v in r) for r in rows]
            zf.writestr(fname, "\n".join(lines) + "\n")
    return path


def day1(tmp: Path) -> Path:
    return make_archive(tmp / "2026-12-04.zip", {
        f"Лидл България_{LIDL}.csv": [
            (SOFIA, "Лидл София 1", "Прясно мляко 3% 1 л", "L1", "6", "1.29", ""),
            (SOFIA, "Лидл София 2", "Прясно мляко 3% 1 л", "L1", "6", "1.35", "1.19"),
            (SOFIA, "Лидл София 2", "Прясно мляко 3% 2 л", "L2", "6", "2.10", ""),        # wrong size
            (SOFIA, "Лидл София 2", "Козе прясно мляко 3% 1 л", "L3", "6", "0.50", ""),   # excluded by name
            (PLOVDIV, "Лидл Пловдив", "Прясно мляко 3% 1 л", "L1", "6", "1.39", ""),
            (SOFIA, "Лидл София 1", "Кисело мляко 2% 400 г", "L9", "7", "0.80", ""),     # untracked group
        ],
        f"Кауфланд България_{KAUFLAND}.csv": [
            (SOFIA, "Кауфланд София", "KLC Прясно мляко 3% 1л", "K1", "6", "1.22", ""),
            (SOFIA, "Кауфланд онлайн магазин", "KLC Прясно мляко 3% 1л", "K1", "6", "0.10", ""),  # online
        ],
        f"Дюфри_{DUTY_FREE}.csv": [(SOFIA, "Летище", "Прясно мляко 3% 1 л", "D1", "6", "0.20", "")],
    })


def day2(tmp: Path) -> Path:  # Kaufland does not report
    return make_archive(tmp / "2026-12-05.zip", {
        f"Лидл България_{LIDL}.csv": [
            (SOFIA, "Лидл София 1", "Прясно мляко 3% 1 л", "L1", "6", "1.25", ""),
            (SOFIA, "Лидл София 2", "Прясно мляко 3% 1 л", "L1", "6", "1.35", "1.19"),
            (PLOVDIV, "Лидл Пловдив", "Прясно мляко 3% 1 л", "L1", "6", "1.39", ""),
        ],
    })


@pytest.fixture()
def gen(tmp_path):
    cfg = tmp_path / "tracked_groups.json"
    cfg.write_text(json.dumps(CONFIG, ensure_ascii=False), encoding="utf-8")
    paths = sitegen.Paths(out=tmp_path / "out", state=tmp_path / "data", config=cfg, seeds=SEEDS)
    return sitegen.SiteGenerator(paths, now=dt.datetime(2026, 12, 8, 13, 35, tzinfo=sitegen.SOFIA_TZ))


def tree_hash(*dirs: Path) -> dict[str, str]:
    return {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for d in dirs for p in sorted(d.rglob("*")) if p.is_file()}


def test_aggregation(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    sofia = doc["cities"][SOFIA]
    assert [c["chain"] for c in sofia["chains"]] == ["lidl", "kaufland"]  # sorted by min unit price
    lidl = sofia["chains"][0]
    assert lidl["stores"] == 2 and lidl["min_unit_price"] == 1.19 and not lidl["stale"]
    assert lidl["offers"] == [{"name": "Прясно мляко 3% 1 л", "code": "L1", "qty": 1.0, "qty_label": "1 л",
                               "price": 1.19, "regular_price": 1.35, "promo": True, "unit_price": 1.19,
                               "price_min": 1.19, "price_max": 1.29, "stores": 2,
                               "source": {"eik": LIDL, "store": "Лидл София 2", "ekatte": SOFIA, "line": 3}}]
    assert sofia["summary"] == {"min_unit_price": 1.19, "median_unit_price": 1.205, "max_unit_price": 1.22,
                                "chains": 2, "offers": 2}
    nat = doc["national"]
    assert nat["chains"][0]["chain"] == "lidl" and nat["chains"][0]["offers"][0]["stores"] == 3
    assert nat["chains"][0]["offers"][0]["price_max"] == 1.39
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    assert index["data_date"] == "2026-12-04" and index["generated_at"] == "2026-12-08T13:35:00+02:00"
    assert [c["slug"] for c in index["chains"]] == ["lidl", "kaufland"]  # duty free excluded
    assert index["cities"][0] == {"ekatte": SOFIA, "slug": "sofia", "name": "София", "municipality": "SOF46",
                                  "region": "София (столица)", "chains": 2, "stores": 3}
    assert index["contract_version"] == doc["contract_version"] == 2
    assert all(o["regular_price"] is not None for ch in sofia["chains"] for o in ch["offers"])
    assert index["groups"][0]["national"] == {"min_unit_price": 1.19, "median_unit_price": 1.205, "chains": 2,
                                              "cities": 2}


def test_stale_chain_and_history(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    gen.process(day2(tmp_path), dt.date(2026, 12, 5))
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    kauf = next(c for c in doc["cities"][SOFIA]["chains"] if c["chain"] == "kaufland")
    assert kauf["stale"] is True and kauf["data_date"] == "2026-12-04" and kauf["min_unit_price"] == 1.22
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    assert {c["slug"]: c["stale"] for c in index["chains"]} == {"lidl": False, "kaufland": True}

    csv_text = (tmp_path / "data" / "history" / "prasno-mlyako.csv").read_text(encoding="utf-8")
    day2_rows = [line for line in csv_text.splitlines() if line.startswith("2026-12-05")]
    assert day2_rows == []  # Lidl's cheapest price did not change (promo 1.19 still the minimum)
    cov = (tmp_path / "data" / "history" / "coverage.csv").read_text(encoding="utf-8").splitlines()
    assert cov == ["date,chains", "2026-12-04,kaufland lidl", "2026-12-05,lidl"]
    hdir = tmp_path / "out" / "history" / "prasno-mlyako"
    assert sorted(p.name for p in hdir.iterdir()) == [f"{PLOVDIV}.json", f"{SOFIA}.json", "national.json"]
    hist = json.loads((hdir / f"{SOFIA}.json").read_text(encoding="utf-8"))
    assert hist["dates"] == ["2026-12-04", "2026-12-05"]
    assert hist["chains"]["kaufland"] == [1.22, None]
    assert hist["chains"]["lidl"] == [1.19, 1.19]
    assert hist["min"] == [1.19, 1.19]


def test_stale_chain_never_sets_the_lowest_price(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    dearer = make_archive(tmp_path / "2026-12-05.zip", {f"Лидл България_{LIDL}.csv": [
        (SOFIA, "Лидл София 1", "Прясно мляко 3% 1 л", "L1", "6", "1.29", "")]})
    gen.process(dearer, dt.date(2026, 12, 5))  # Kaufland (1.22) is now stale and cheaper than Lidl (1.29)
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    sofia = doc["cities"][SOFIA]
    assert [(c["chain"], c["stale"]) for c in sofia["chains"]] == [("lidl", False), ("kaufland", True)]
    assert sofia["summary"] == {"min_unit_price": 1.29, "median_unit_price": 1.29, "max_unit_price": 1.29,
                                "chains": 1, "offers": 1}
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    assert index["groups"][0]["national"]["min_unit_price"] == 1.29
    hist = json.loads((tmp_path / "out" / "history" / "prasno-mlyako" / f"{SOFIA}.json").read_text(encoding="utf-8"))
    assert hist["min"][-1] == 1.29


def test_city_with_only_stale_chains_has_empty_summary(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    gen.process(make_archive(tmp_path / "2026-12-05.zip", {f"Лидл България_{LIDL}.csv": [
        (PLOVDIV, "Лидл Пловдив", "Прясно мляко 3% 1 л", "L1", "6", "1.39", "")]}), dt.date(2026, 12, 5))
    sofia = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))["cities"][SOFIA]
    assert sofia["summary"] == {"min_unit_price": None, "median_unit_price": None, "max_unit_price": None,
                                "chains": 0, "offers": 0}
    assert {c["chain"] for c in sofia["chains"]} == {"kaufland"}  # Lidl reported, no longer has it in Sofia


def test_stale_chain_dropped_after_seven_days(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    gen.process(day2(tmp_path), dt.date(2026, 12, 11))   # 7 days: still shown
    assert (tmp_path / "data" / "state" / "chains" / "kaufland.json").exists()
    gen.process(day2(tmp_path), dt.date(2026, 12, 12))   # 8 days: dropped
    assert not (tmp_path / "data" / "state" / "chains" / "kaufland.json").exists()
    index = json.loads((tmp_path / "out" / "index.json").read_text(encoding="utf-8"))
    assert [c["slug"] for c in index["chains"]] == ["lidl"]


def test_idempotent_rerun_and_older_date_refused(gen, tmp_path):
    a1, a2 = day1(tmp_path), day2(tmp_path)
    gen.process(a1, dt.date(2026, 12, 4))
    gen.process(a2, dt.date(2026, 12, 5))
    before = tree_hash(tmp_path / "out", tmp_path / "data")
    gen.now = dt.datetime(2026, 12, 8, 20, 0, tzinfo=sitegen.SOFIA_TZ)  # later run, same archive
    gen.process(a2, dt.date(2026, 12, 5))
    assert tree_hash(tmp_path / "out", tmp_path / "data") == before
    with pytest.raises(sitegen.SiteGenError, match="newer data"):
        gen.process(a1, dt.date(2026, 12, 4))
    assert tree_hash(tmp_path / "out", tmp_path / "data") == before


def test_outputs_replaced_as_a_whole(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    out = tmp_path / "out"
    (out / "history" / "prasno-mlyako.json").write_text("{}", encoding="utf-8")  # v1 leftover
    gen.process(day2(tmp_path), dt.date(2026, 12, 5))
    assert not (out / "history" / "prasno-mlyako.json").exists()
    assert not (tmp_path / ".out.tmp").exists() and not (tmp_path / ".out.old").exists()
    index = json.loads((out / "index.json").read_text(encoding="utf-8"))
    group_doc = json.loads((out / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    assert index["data_date"] == group_doc["data_date"] == "2026-12-05"


def test_publish_dir_swaps_only_on_change_and_recovers(tmp_path):
    out = tmp_path / "data"
    assert publish_dir(out, {"index.json": "1", "groups/a.json": "a"}) == 2
    stamp = (out / "index.json").stat().st_mtime_ns
    assert publish_dir(out, {"index.json": "1", "groups/a.json": "a"}) == 0
    assert (out / "index.json").stat().st_mtime_ns == stamp
    assert publish_dir(out, {"index.json": "2"}) == 2  # one changed, one removed
    assert sorted(p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()) == ["index.json"]
    out.rename(tmp_path / ".data.old")  # a run died between the two renames
    assert publish_dir(out, {"index.json": "2"}) == 0 and (out / "index.json").read_text() == "2"


# ------------------------------------------------------------------ size overrides
def write_overrides(path: Path, entries: list[dict]) -> Path:
    path.write_text(json.dumps({"version": 1, "overrides": entries}, ensure_ascii=False), encoding="utf-8")
    return path


def test_real_size_overrides_are_valid():
    cfg = load_config(REPO / "config" / "tracked_groups.json")
    raw = json.loads((REPO / "config" / "size_overrides.json").read_text(encoding="utf-8"))
    ov = load_size_overrides(REPO / "config" / "size_overrides.json", {g.slug for g in cfg.groups})
    assert len(ov) == len(raw["overrides"]) > 0
    units = {g.slug: g for g in cfg.groups}
    for e in raw["overrides"]:
        assert e["group"] in units and e["name"] and e["note"], e
        g = units[e["group"]]
        if not e.get("exclude"):
            assert e["unit"] == g.unit and sitegen._in_range(g, Decimal(str(e["qty"]))), e
    lines = (REPO / "config" / "size_overrides.json").read_text(encoding="utf-8").splitlines()
    assert sum(1 for line in lines if line.strip().startswith('{"chain"')) == len(raw["overrides"])  # one per line


@pytest.mark.parametrize("entry,error", [
    ({"code": "1", "qty": 1, "unit": "l", "evidence": "name"}, "chain/eik"),
    ({"chain": "lidl", "eik": "1", "code": "1", "qty": 1, "unit": "l", "evidence": "name"}, "chain/eik"),
    ({"chain": "lidl", "code": "1", "qty": 1, "unit": "lb", "evidence": "name"}, "qty/unit"),
    ({"chain": "lidl", "code": "1", "qty": 0, "unit": "l", "evidence": "name"}, "qty/unit"),
    ({"chain": "lidl", "code": "1", "qty": 1, "unit": "l", "evidence": "guess"}, "evidence"),
    ({"chain": "lidl", "code": "1", "qty": 1, "unit": "l", "evidence": "name", "group": "nope"}, "unknown group"),
    ({"chain": "lidl", "code": "1", "exclude": True, "evidence": "ambiguous"}, "exclusion"),
    ({"chain": "lidl", "code": "1", "qty": 1, "unit": "l", "evidence": "ambiguous"}, "only for exclusions"),
])
def test_size_overrides_validation(tmp_path, entry, error):
    with pytest.raises(ValueError, match=error):
        load_size_overrides(write_overrides(tmp_path / "o.json", [entry]), {"prasno-mlyako"})


def test_size_overrides_duplicates_and_missing_file(tmp_path):
    e = {"chain": "lidl", "code": "1", "qty": 1, "unit": "l", "evidence": "kzp_group"}
    with pytest.raises(ValueError, match="duplicate"):
        load_size_overrides(write_overrides(tmp_path / "o.json", [e, e]))
    assert load_size_overrides(tmp_path / "missing.json") == {}


def test_size_overrides_end_to_end(tmp_path):
    yoghurt = {"slug": "kiselo-mlyako", "name": "Кисело мляко", "description": "", "category": "Млечни продукти",
               "category_slug": "mlechni-produkti", "kzp_category": 7, "unit": "kg"}
    cfg = tmp_path / "tracked_groups.json"
    cfg.write_text(json.dumps({**CONFIG, "groups": CONFIG["groups"] + [yoghurt]}, ensure_ascii=False), encoding="utf-8")
    ov = write_overrides(tmp_path / "size_overrides.json", [
        {"chain": "lidl", "code": "L5", "group": "prasno-mlyako", "qty": 1, "unit": "l", "evidence": "kzp_group"},
        {"chain": "lidl", "code": "L2", "group": "prasno-mlyako", "qty": 1, "unit": "l", "evidence": "name"},
        {"eik": LIDL, "code": "L6", "qty": 2, "unit": "l", "evidence": "name"},
        {"chain": "lidl", "code": "L7", "group": "kiselo-mlyako", "qty": 1, "unit": "l", "evidence": "name"},
        {"chain": "lidl", "code": "L8", "qty": 1, "unit": "l", "evidence": "name"},
        {"chain": "kaufland", "code": "K1", "exclude": True, "evidence": "ambiguous", "note": "unclear"},
    ])
    archive = make_archive(tmp_path / "2026-12-04.zip", {
        f"Лидл България_{LIDL}.csv": [
            (SOFIA, "Лидл София 1", "Vereya Прясно мляко 3%", "L5", "6", "1.09", ""),     # no size -> override 1 l
            (SOFIA, "Лидл София 1", "Прясно мляко 3% 2 л", "L2", "6", "1.15", ""),        # override beats parsing
            (SOFIA, "Лидл София 1", "Прясно мляко 3,2%", "L6", "6", "0.90", ""),          # override 2 l: out of band
            (SOFIA, "Лидл София 1", "Прясно мляко 3%", "L7", "6", "0.80", ""),            # override for another group
            (SOFIA, "Лидл София 1", "Козе прясно мляко 3%", "L8", "6", "0.70", ""),       # name rule still applies
        ],
        f"Кауфланд България_{KAUFLAND}.csv": [(SOFIA, "Кауфланд София", "KLC Прясно мляко 3% 1л", "K1", "6", "1.22", "")],
    })
    paths = sitegen.Paths(out=tmp_path / "out", state=tmp_path / "data", config=cfg, seeds=SEEDS, overrides=ov)
    report = sitegen.SiteGenerator(paths, now=dt.datetime(2026, 12, 8, tzinfo=sitegen.SOFIA_TZ)).process(
        archive, dt.date(2026, 12, 4))
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    chains = doc["cities"][SOFIA]["chains"]
    assert [c["chain"] for c in chains] == ["lidl"]  # Kaufland's only article is excluded
    assert [(o["code"], o["qty"], o["qty_label"], o["unit_price"]) for o in chains[0]["offers"]] == [
        ("L5", 1.0, "1 л", 1.09), ("L2", 1.0, "1 л", 1.15)]
    stats = report["groups"]["prasno-mlyako"]
    assert stats["size_override"] == 3 and stats["dropped_size"] == 1 and stats["dropped_unit"] == 1
    assert stats["dropped_name_rule"] == 1 and stats["dropped_override_exclude"] == 1


def test_history_records_price_change_once(gen, tmp_path):
    gen.process(day1(tmp_path), dt.date(2026, 12, 4))
    changed = make_archive(tmp_path / "2026-12-05.zip", {f"Лидл България_{LIDL}.csv": [
        (SOFIA, "Лидл София 1", "Прясно мляко 3% 1 л", "L1", "6", "1.15", "")]})
    gen.process(changed, dt.date(2026, 12, 5))
    gen.process(changed, dt.date(2026, 12, 5))
    rows = (tmp_path / "data" / "history" / "prasno-mlyako.csv").read_text(encoding="utf-8").splitlines()
    assert [r for r in rows if r.startswith("2026-12-05")] == [
        "2026-12-05,56784,lidl,",  # Lidl reported but no longer has the group in Plovdiv
        "2026-12-05,68134,lidl,1.15",
        "2026-12-05,BG,lidl,1.15",
    ]


# ------------------------------------------------------------------ admin price review
def review_archive(tmp: Path) -> Path:
    normal = [(SOFIA, "Лидл София 1", f"Прясно мляко 3% 1 л вид {i}", f"L{i}", "6", f"1.{20 + i}", "") for i in range(5)]
    return make_archive(tmp / "2026-12-04.zip", {
        f"Лидл България_{LIDL}.csv": normal + [
            (PLOVDIV, "Лидл Пловдив", "Прясно мляко 3% 1 л вид 0", "L0", "6", "1.20", ""),
        ],
        f"Кауфланд България_{KAUFLAND}.csv": [
            (SOFIA, "Кауфланд София", "Прясно мляко 3% 1л евтино", "K1", "6", "0.25", ""),   # < 0.25 x median: held
            (PLOVDIV, "Кауфланд Пловдив", "Прясно мляко 3% 1л евтино", "K1", "6", "0.29", ""),
            (SOFIA, "Кауфланд София", "Прясно мляко 3% 1л скъпо", "K2", "6", "6.50", ""),    # > 5 x median: held
            (SOFIA, "Кауфланд София", "Прясно мляко 3% 1л промо", "K3", "6", "0.40", ""),    # < 0.35 x: flagged
        ],
    })


def run_review(tmp_path: Path, decisions: list[dict] | None) -> tuple[dict, dict, dict]:
    cfg = tmp_path / "tracked_groups.json"
    cfg.write_text(json.dumps(CONFIG, ensure_ascii=False), encoding="utf-8")
    rev = None
    if decisions is not None:
        rev = tmp_path / "review_decisions.json"
        rev.write_text(json.dumps({"version": 1, "decisions": decisions}, ensure_ascii=False), encoding="utf-8")
    paths = sitegen.Paths(out=tmp_path / "out", state=tmp_path / "data", config=cfg, seeds=SEEDS, reviews=rev)
    report = sitegen.SiteGenerator(paths, now=dt.datetime(2026, 12, 8, tzinfo=sitegen.SOFIA_TZ)).process(
        review_archive(tmp_path), dt.date(2026, 12, 4))
    doc = json.loads((tmp_path / "out" / "groups" / "prasno-mlyako.json").read_text(encoding="utf-8"))
    review = json.loads((tmp_path / "out" / "review.json").read_text(encoding="utf-8"))
    return doc, review, report


def codes(doc: dict, ekatte: str) -> set[str]:
    return {o["code"] for ch in doc["cities"].get(ekatte, {}).get("chains", []) for o in ch["offers"]}


def test_outliers_are_held_back_until_reviewed(tmp_path):
    doc, review, report = run_review(tmp_path, None)
    assert "K1" not in codes(doc, SOFIA) and "K2" not in codes(doc, SOFIA) and "K1" not in codes(doc, PLOVDIV)
    assert "K3" in codes(doc, SOFIA)  # flagged only: still shown
    assert doc["national"]["summary"]["min_unit_price"] == 0.4
    items = {i["code"]: i for i in review["items"]}
    assert [i["code"] for i in review["items"]] == ["K1", "K2", "K3"]  # held first
    k1 = items["K1"]
    assert k1["id"] == "kaufland|prasno-mlyako|K1" and k1["chain_name"] == "Kaufland" and k1["reason"] == "low"
    assert k1["held"] and k1["stores"] == 2 and k1["cities"] == 2 and k1["approved_unit_price"] is None
    assert k1["unit_price"] == 0.25 and k1["median_unit_price"] == 1.215 and k1["ratio"] == 0.21
    assert k1["group_name"] == "Прясно мляко"
    assert items["K2"]["reason"] == "high" and items["K2"]["held"]
    assert items["K3"]["reason"] == "low" and not items["K3"]["held"]
    stats = report["groups"]["prasno-mlyako"]
    assert stats["review_held"] == 2 and stats["review_flagged"] == 1


def test_review_decisions_apply(tmp_path):
    doc, review, report = run_review(tmp_path, [
        {"chain": "kaufland", "group": "prasno-mlyako", "code": "K1", "decision": "approved", "unit_price": 0.25},
        {"chain": "kaufland", "group": "prasno-mlyako", "code": "K2", "decision": "rejected"},
        {"chain": "kaufland", "group": "prasno-mlyako", "code": "K3", "decision": "approved", "unit_price": 0.4},
    ])
    assert "K1" in codes(doc, SOFIA) and "K1" in codes(doc, PLOVDIV) and "K2" not in codes(doc, SOFIA)
    assert doc["national"]["summary"]["min_unit_price"] == 0.25
    assert review["items"] == []
    stats = report["groups"]["prasno-mlyako"]
    assert stats["review_rejected"] == 1 and "review_held" not in stats


def test_approved_outlier_is_reviewed_again_after_a_big_change(tmp_path):
    doc, review, _ = run_review(tmp_path, [
        {"chain": "kaufland", "group": "prasno-mlyako", "code": "K1", "decision": "approved", "unit_price": 0.4},
    ])
    assert "K1" not in codes(doc, SOFIA)
    k1 = next(i for i in review["items"] if i["code"] == "K1")
    assert k1["reason"] == "changed" and k1["held"] and k1["approved_unit_price"] == 0.4


def test_rejection_applies_even_to_normal_prices(tmp_path):
    doc, _, _ = run_review(tmp_path, [{"chain": "lidl", "group": "prasno-mlyako", "code": "L0", "decision": "rejected"}])
    assert "L0" not in codes(doc, PLOVDIV) and PLOVDIV not in doc["cities"]


@pytest.mark.parametrize("entry", [
    {"chain": "x", "group": "prasno-mlyako", "code": "1", "decision": "maybe"},
    {"group": "prasno-mlyako", "code": "1", "decision": "approved"},
])
def test_review_decisions_validation(tmp_path, entry):
    p = tmp_path / "r.json"
    p.write_text(json.dumps({"decisions": [entry]}), encoding="utf-8")
    with pytest.raises(ValueError):
        sitegen.load_review_decisions(p)


def test_real_review_decisions_are_valid():
    cfg = sitegen.load_config(REPO / "config" / "tracked_groups.json")
    sitegen.load_review_decisions(REPO / "config" / "review_decisions.json", {g.slug for g in cfg.groups})
