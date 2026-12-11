"""Shop prices abroad: Serbian official price lists (Lidl Srbija) -> the RS block of europe.json."""
import datetime as dt
import json
from pathlib import Path

from cenitednes_ingest import europe
from cenitednes_ingest.sources import hrprices as hr
from cenitednes_ingest.sources import rsprices as rs

ROOT = Path(__file__).resolve().parents[2]
RULES = hr.load_rules(ROOT / "config" / "rs_groups.json")
RULE = {r.slug: r for r in RULES}

HEAD = ("Broj prodavnice;Naziv proizvoda;Robna marka;Barkod proizvoda;Jedinica mere;Datum cenovnika;Redovna cena;"
        "Cena po jedinici mere;Snižena cena;Datum početka sniženja;Datum kraja sniženja;Stopa PDV\n")
STORE_101 = "====== FILIJALA: 101  Zrenjanin - Pere Dobrinovića , Pere Dobrinovića 37 , Zrenjanin ======;;;';;;;;;;;\n"
STORE_105 = "====== FILIJALA: 105  Beograd - Kneza Višeslava , Kneza Višeslava 61v , Beograd ======;;;';;;;;;;;\n"
ROWS_105 = (
    "105;Hleb beli MK10 500g;RM NIJE DEFINISANA;'0000020991098;kg;10-12-2026;62,99;125,98;;;;10\n"
    "105;Šargarepa, rinfuz 1kg;RM NIJE DEFINISANA;'0000000000001;kom.;10-12-2026;69,99;69,99;;;;10\n"
    "105;Celo pile MK12,46 ca. 1,78 kg;Sveže meso;'0000000000002;kom.;10-12-2026;299,99;299,99;219,99;09-12-2026;16-12-2026;10\n"
    "105;Suncokretovo ulje MK15 1l;Vita D'or;'0000000000003;kom.;10-12-2026;179,99;179,99;149,99;01-11-2026;05-11-2026;20\n"
    "105;Jaja iz podnog uzgoja M 10/1 MK20 10kom.;Sveža jaja;'0000000000004;kom.;10-12-2026;179,99;18,00;;;;10\n"
    "105;100% sok od pomorandže MK6 1l;Solevita;'0000000000005;kom.;10-12-2026;179,99;179,99;;;;20\n"
)
ROWS_101 = "101;Hleb beli MK10 500g;RM NIJE DEFINISANA;'0000020991098;kg;10-12-2026;62,99;125,98;;;;10\n"
NBS = """<table><tr>
  <td>EUR</td>
  <td>978</td>
      <td>&#x415;&#x41C;&#x423;</td>
  <td>1</td>
          <td>117,7042</td>
</tr></table>"""


def _file(rows_105: str = ROWS_105, copies: int = 1) -> bytes:
    # the real file mixes Windows-1250 lines (the header) with UTF-8 lines (the articles)
    return (HEAD.encode("cp1250") + STORE_101.encode("utf-8") + ROWS_101.encode("utf-8")
            + STORE_105.encode("utf-8") + (rows_105 * copies).encode("utf-8"))


def test_decode_lines_mixes_encodings_and_composes_accents():
    lines = rs.decode_lines("Snižena".encode("cp1250") + b"\n" + "šećer".encode("utf-8"))
    assert lines == ["Snižena", "šećer"]


def test_parse_stores_picks_the_largest_belgrade_store():
    st = rs.parse_stores(_file())
    assert st.number == "105" and st.label == "Kneza Višeslava 61v, Beograd" and st.date == "2026-12-10"
    by = {a.name: a for a in st.articles}
    bread = by["Hleb beli MK10 500g"]
    assert bread.base == "kg" and bread.qty == 0.5 and bread.brand == "" and bread.ean == "0000020991098"
    chicken = by["Celo pile MK12,46 ca. 1,78 kg"]  # weighed: the price is per kg, the promo is running
    assert chicken.promo and chicken.price == 219.99 and chicken.base == "kg" and chicken.qty == 1.0
    oil = by["Suncokretovo ulje MK15 1l"]  # the promo ended in November
    assert not oil.promo and oil.price == 179.99 and oil.base == "kom"


def test_rules_match_serbian_names():
    st = rs.parse_stores(_file())
    arts = [rs.to_eur(a, 117.7042) for a in st.articles]
    assert [m["name"] for m in hr.match(arts, RULE["byal-hlyab"])] == ["Hleb beli MK10 500g"]
    assert round(hr.match(arts, RULE["byal-hlyab"])[0]["unit_price"], 2) == 1.07
    assert hr.match(arts, RULE["morkovi"])[0]["qty"] == 1
    assert round(hr.match(arts, RULE["tsyalo-pile"])[0]["unit_price"], 2) == 1.87
    assert hr.match(arts, RULE["yaytsa-m"])[0]["qty"] == 10
    assert hr.match(arts, RULE["portokali"]) == []  # orange juice is not oranges


def test_rules_only_use_tracked_groups():
    tracked = {g["slug"] for g in json.loads((ROOT / "config" / "tracked_groups.json").read_text(encoding="utf-8"))["groups"]}
    assert {r.slug for r in RULES} <= tracked


def test_nbs_rate_and_weekend_fallback():
    assert rs.parse_rate(NBS) == 117.7042
    asked: list[str] = []

    def get(url: str) -> str:
        asked.append(url)
        return NBS if "Date=11.12.2026" in url else "<p>no list</p>"
    assert rs.eur_rate(dt.date(2026, 12, 13), get) == (117.7042, "2026-12-11")
    assert len(asked) == 3


def test_store_label():
    assert rs.store_label("Beograd - Kneza Višeslava , Kneza Višeslava 61v , Beograd") == "Kneza Višeslava 61v, Beograd"


def _fakes(data: bytes, broken: bool = False):
    url = "https://www.lidl.rs/explore/assets/webPriceData/rs/Lidl_cenovnik_proizvoda_po_prodavnicama.csv"

    def get(u: str) -> str:
        if u == rs.HOME:
            return f'<a href="{url}">Cenovnik</a>'
        if "nbs.rs" in u:
            return NBS
        raise OSError(f"unexpected {u}")

    def get_bytes(u: str) -> bytes:
        if broken:
            raise OSError("down")
        assert u == url
        return data
    return get, get_bytes


def test_build_serbia_end_to_end_and_fallback():
    get, get_bytes = _fakes(_file(copies=100))
    ref = {"byal-hlyab": 1.62, "morkovi": 0.975}
    doc, failed = europe.build_serbia(None, RULES, dt.date(2026, 12, 11), ref, get, get_bytes)
    assert failed == [] and doc["code"] == "RS" and doc["date"] == "2026-12-10"
    assert doc["currency"] == {"code": "RSD", "per_eur": 117.7042, "date": "2026-12-11",
                               "source": "Народна банка на Сърбия, среден курс"}
    assert doc["chains"][0]["chain"] == "lidl" and doc["chains"][0]["url"].endswith(".csv")
    bread = doc["groups"]["byal-hlyab"]
    assert bread["offers"][0]["chain"] == "lidl" and bread["min_unit_price"] == 1.0703

    # the file cannot be downloaded: the previous Serbian block stays as it was
    get2, get_bytes2 = _fakes(b"", broken=True)
    again, failed2 = europe.build_serbia(doc, RULES, dt.date(2026, 12, 12), ref, get2, get_bytes2)
    assert failed2 == ["RS:lidl"] and again == doc


def test_too_small_file_is_rejected():
    get, get_bytes = _fakes(_file(copies=1))
    doc, failed = europe.build_serbia(None, RULES, dt.date(2026, 12, 11), {}, get, get_bytes)
    assert doc is None and failed == ["RS:lidl"]
