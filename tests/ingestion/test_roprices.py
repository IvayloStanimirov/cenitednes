"""Shop prices abroad: Lidl Romania's daily price list (PDF) -> the RO block of europe.json."""
import datetime as dt
import json
from pathlib import Path

from cenitednes_ingest import europe
from cenitednes_ingest.sources import hrprices as hr
from cenitednes_ingest.sources import roprices as ro

ROOT = Path(__file__).resolve().parents[2]
RULES = hr.load_rules(ROOT / "config" / "ro_groups.json")
RULE = {r.slug: r for r in RULES}
URL = "https://www.lidl.ro/explore/assets/webPriceData/ro/preturiZilniceLidl.pdf"

ROWS = [  # name, pack size, category, price in lei — as in the real list
    ("Denumire comerciala", "Gramaj", "Categorie", "Pret vanzare"),
    ("Banane", "per kg", "Legume si Fructe", "6,99"),
    ("Baby banane", "per kg", "Legume si Fructe", "13,99"),
    ("Tastino Franzela alba feliata", "400g", "Paine si patiserie", "2,65"),
    ("- 10 Oua M Sol", "10buc", "Oua", "10,99"),
    ("Pilos Lapte de consum 3,5% ESL", "1l", "Lactate", "5,29"),
    ("Pilos Lapte batut 2%", "1kg", "Lactate", "5,39"),
    ("Floralys Hartie ig. 100% cel. 2 str.", "8x200Foi", "Hartie igienica si servetele", "10,99"),
    ("Pilos Unt 65%", "200g", "Ulei, unt, margarina", "6,19"),
    ("Pilos Unt german 82% grasime", "250g", "Ulei, unt, margarina", "7,99"),
    ("Solevita Suc de portocale", "1l", "Bauturi", "5,99"),
]
ECB = ("KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\n"
       "EXR.D.RON.EUR.SP00.A,D,RON,EUR,SP00,A,2026-12-10,5.3502\n"
       "EXR.D.RON.EUR.SP00.A,D,RON,EUR,SP00,A,2026-12-11,5.3491\n")


def _pdf(rows: list[tuple[str, str, str, str]], copies: int = 1) -> bytes:
    """A real one-column-per-field PDF like Lidl's: text placed at fixed x positions, many rows per page."""
    lines = [r for r in rows[:1]] + [r for r in rows[1:] for _ in range(copies)]
    pages, per_page = [], 60
    for i in range(0, len(lines), per_page):
        ops = ["BT", "/F1 8 Tf"]
        for j, row in enumerate(lines[i:i + per_page]):
            y = 800 - j * 12
            for x, text in zip((20, 260, 330, 500), row):
                safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                ops.append(f"1 0 0 1 {x} {y} Tm ({safe}) Tj")
        ops.append("ET")
        pages.append("\n".join(ops).encode("latin-1"))
    objs: list[bytes] = []
    n = len(pages)
    kids = " ".join(f"{4 + 2 * k} 0 R" for k in range(n))
    objs.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {n} >>".encode())
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    for k, content in enumerate(pages):
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> "
                    f"/Contents {5 + 2 * k} 0 R >>".encode())
        objs.append(f"<< /Length {len(content)} >>\nstream\n".encode() + content + b"\nendstream")
    objs.append(b"<< /CreationDate (D:20261211063000+02'00') >>")
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R /Info {len(objs)} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def test_parse_line():
    a = ro.parse_line("Banane                                per kg      Legume si Fructe        6,99")
    assert a.name == "Banane" and a.base == "kg" and a.qty == 1.0 and a.unit_price == 6.99
    b = ro.parse_line("- 10 Oua M Sol                         10buc       Oua                     10,99")
    assert b.name == "10 Oua M Sol 10buc" and b.base == "kom" and b.price == 10.99
    c = ro.parse_line("Ulei floarea-soarelui 5 l              5l          Ulei, unt, margarina    1.039,99")
    assert c.name == "Ulei floarea-soarelui 5 l 5l" and c.price == 1039.99
    assert ro.parse_line("Denumire comerciala     Gramaj     Categorie     Pret vanzare") is None
    assert ro.parse_line("Pagina 1 din 35") is None


def test_parse_pdf_reads_every_row_and_the_date():
    lst = ro.parse_pdf(_pdf(ROWS))
    assert lst.date == "2026-12-11"
    assert [a.name for a in lst.articles][:3] == ["Banane", "Baby banane", "Tastino Franzela alba feliata 400g"]
    assert len(lst.articles) == len(ROWS) - 1


def test_rules_match_romanian_names():
    arts = [ro.to_eur(a, 5.3491) for a in ro.parse_pdf(_pdf(ROWS)).articles]
    assert [m["name"] for m in hr.match(arts, RULE["banani"])] == ["Banane"]  # not the baby bananas
    assert round(hr.match(arts, RULE["byal-hlyab"])[0]["unit_price"], 2) == 1.24
    assert hr.match(arts, RULE["yaytsa-m"])[0]["qty"] == 10
    assert hr.match(arts, RULE["toaletna-hartiya"])[0]["qty"] == 8
    assert [m["name"] for m in hr.match(arts, RULE["prasno-mlyako"])] == ["Pilos Lapte de consum 3,5% ESL 1l"]
    assert [m["name"] for m in hr.match(arts, RULE["krave-maslo"])] == ["Pilos Unt german 82% grasime 250g"]
    assert hr.match(arts, RULE["portokali"]) == []  # orange juice is not oranges


def test_rules_only_use_tracked_groups():
    tracked = {g["slug"] for g in json.loads((ROOT / "config" / "tracked_groups.json").read_text(encoding="utf-8"))["groups"]}
    assert {r.slug for r in RULES} <= tracked


def test_ecb_rate_takes_the_newest_day_up_to_the_list_date():
    assert ro.parse_rates(ECB) == {"2026-12-10": 5.3502, "2026-12-11": 5.3491}
    assert ro.eur_rate(dt.date(2026, 12, 13), lambda u: ECB) == (5.3491, "2026-12-11")
    assert ro.eur_rate(dt.date(2026, 12, 10), lambda u: ECB) == (5.3502, "2026-12-10")
    assert ro.eur_rate(dt.date(2026, 12, 9), lambda u: ECB) is None


def test_find_lidl_reads_the_link_and_falls_back():
    page = f'<a href="/explore/assets/webPriceData/ro/preturiZilniceLidl.pdf">Descarca</a>'
    assert ro.find_lidl(lambda u: page) == URL

    def broken(u: str) -> str:
        raise OSError("down")
    assert ro.find_lidl(broken) == ro.FALLBACK_URL


def _fakes(data: bytes, broken: bool = False):
    def get(u: str) -> str:
        if u == ro.PAGE:
            return f'<a href="{URL}">Descarca</a>'
        if "ecb.europa.eu" in u:
            return ECB
        raise OSError(f"unexpected {u}")

    def get_bytes(u: str) -> bytes:
        if broken:
            raise OSError("down")
        assert u == URL
        return data
    return get, get_bytes


def test_build_romania_end_to_end_and_fallback():
    get, get_bytes = _fakes(_pdf(ROWS, copies=60))
    ref = {"banani": 1.5, "byal-hlyab": 1.62}
    doc, failed = europe.build_romania(None, RULES, dt.date(2026, 12, 13), ref, get, get_bytes)
    assert failed == [] and doc["code"] == "RO" and doc["date"] == "2026-12-11"
    assert doc["currency"] == {"code": "RON", "per_eur": 5.3491, "date": "2026-12-11",
                               "source": "Европейска централна банка, референтен курс"}
    assert doc["chains"][0]["chain"] == "lidl" and doc["chains"][0]["url"] == URL
    assert doc["groups"]["banani"]["min_unit_price"] == round(6.99 / 5.3491, 4)

    # the file cannot be downloaded: the previous Romanian block stays as it was
    get2, get_bytes2 = _fakes(b"", broken=True)
    again, failed2 = europe.build_romania(doc, RULES, dt.date(2026, 12, 14), ref, get2, get_bytes2)
    assert failed2 == ["RO:lidl"] and again == doc


def test_too_small_file_is_rejected():
    get, get_bytes = _fakes(_pdf(ROWS))
    doc, failed = europe.build_romania(None, RULES, dt.date(2026, 12, 13), {}, get, get_bytes)
    assert doc is None and failed == ["RO:lidl"]
