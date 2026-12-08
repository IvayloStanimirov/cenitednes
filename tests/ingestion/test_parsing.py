from decimal import Decimal

import pytest

from cenitednes_ingest.csvparse import parse_line, repair_fully_quoted
from cenitednes_ingest.normalise import clean_product_name, global_ean13, normalise_ekatte, parse_price, parse_quantity
from cenitednes_ingest.validate import validate_member

HEADER = '"Населено място","Търговски обект","Наименование на продукта","Код на продукта","Категория","Цена на дребно","Цена в промоция"'


# ---------------------------------------------------------------- csv
def test_parse_quoted():
    assert parse_line('"68134","Ф01 - УЛ. ОБОРИЩЕ №72","МЛЯКО 1 Л","001102","6","1.78","1.60"') == [
        "68134", "Ф01 - УЛ. ОБОРИЩЕ №72", "МЛЯКО 1 Л", "001102", "6", "1.78", "1.60"]


def test_parse_unquoted_with_quoted_comma_field():
    line = '68134,"Кауфланд София-Младост -  rp.София,ул. Филип Аврамов 3",Народен Салам 750 гр SB,00010195,27,5.19,0'
    assert parse_line(line)[1] == "Кауфланд София-Младост -  rp.София,ул. Филип Аврамов 3"
    assert len(parse_line(line)) == 7


def test_parse_stray_quote_lidl():
    line = '"61056","126 - Равда/м. Чатал Тепе","Aptamil;" Мляко за бебета Ces.Biotic","7209812","65","25.50",""'
    f = parse_line(line)
    assert len(f) == 7
    assert f[2] == 'Aptamil;" Мляко за бебета Ces.Biotic'
    assert f[6] == ""


def test_repair_lidl_unescaped_quotes():
    line = '"67338","110 - Сливен/бул. Ст. Стамболов 10","Simid хляб ;"Енергия;"","7204212","3","1.32",""'
    assert len(parse_line(line)) != 7
    f = repair_fully_quoted(line, 7)
    assert f == ["67338", "110 - Сливен/бул. Ст. Стамболов 10", 'Simid хляб ;"Енергия;"', "7204212", "3", "1.32", ""]


def test_clean_product_name():
    assert clean_product_name('Био Каша ;"Лека нощ;"  с грис') == 'Био Каша "Лека нощ" с грис'


def test_parse_trailing_empty_unquoted():
    assert parse_line('"068134","Алекс фиш","Скумрия","10751","29","7,06",') == [
        "068134", "Алекс фиш", "Скумрия", "10751", "29", "7,06", ""]


def test_parse_escaped_quotes_and_spaces_after_comma():
    assert parse_line('"a", "b ""x"" c", "d"') == ["a", 'b "x" c', "d"]


# ---------------------------------------------------------------- prices
@pytest.mark.parametrize("raw,value,excess", [
    ("1.29", "1.2900", False), ("7,72", "7.7200", False), ("6.030000", "6.0300", False),
    ("1.8900000000000001", "1.8900", False), ("0.671", "0.6710", True), ("11.165", "11.1650", True),
])
def test_parse_price(raw, value, excess):
    p = parse_price(raw)
    assert p.value == Decimal(value)
    assert p.excess_precision is excess


@pytest.mark.parametrize("raw", ["", " ", "1.2.3", "1,2,3", "1.234,5", "abc", "-1"])
def test_parse_price_invalid(raw):
    assert parse_price(raw) is None


# ---------------------------------------------------------------- ekatte / ean
@pytest.mark.parametrize("raw,exp", [("68134", "68134"), ("7079", "07079"), ("151", "00151"),
                                     ("068134", "68134"), ("--", None), ("1234567", None)])
def test_ekatte(raw, exp):
    assert normalise_ekatte(raw) == exp


def test_ean():
    assert global_ean13("3800008906116") == "3800008906116"
    assert global_ean13("3800008906117") is None  # bad checksum
    assert global_ean13("2000000000008") is None  # in-store prefix
    assert global_ean13("00010195") is None  # 8-digit internal code


# ---------------------------------------------------------------- quantities
@pytest.mark.parametrize("name,pack,unit_qty,unit", [
    ("Кисело мляко 3,6% 400г", 1, "0.4", "kg"),
    ("К. мляко 400 гр. 3,6%", 1, "0.4", "kg"),
    ("Кисело мляко 3,6% 0.4kg", 1, "0.4", "kg"),
    ("МЛЯКО ПРЯСНО MEGGLE 3.2% 1 Л UHT", 1, "1", "l"),
    ("ИЗВОРНА ВОДА РОСА 1.5Л", 1, "1.5", "l"),
    ("Минерална вода 6x1.5л", 6, "1.5", "l"),
    ("Вода Банкя 6 х 1,5 л", 6, "1.5", "l"),
    ("РАКИЯ КАРНОБАТ СПЕЦИАЛНА 0,700L", 1, "0.7", "l"),
    ("Яйца M 10 бр.", 1, "10", "pc"),
    ("КРАВЕ МАСЛО 125 ГР ЛЕСИДРЕН", 1, "0.125", "kg"),
    ("Паста за зъби 75мл", 1, "0.075", "l"),
])
def test_quantity(name, pack, unit_qty, unit):
    q = parse_quantity(name)
    assert q is not None, name
    assert (q.pack_count, q.unit_qty, q.unit) == (pack, Decimal(unit_qty), unit)


@pytest.mark.parametrize("name", ["Кисело краве мляко 3,6% XXL", "ДОМАТИ ЧЕРВЕНИ", "Шоколад 80% какао"])
def test_quantity_absent(name):
    assert parse_quantity(name) is None


# ---------------------------------------------------------------- validation
def _file(*rows: str) -> bytes:
    return ("﻿" + HEADER + "\n" + "\n".join(rows) + "\n").encode()


def test_validate_rules():
    data = _file(
        '"68134","Магазин 1","Мляко 1 л","1","6","1.29",""',
        '"68134","Магазин 1","Мляко 1 л","1","6","1.29",""',          # exact duplicate
        '"68134","Магазин 1","Сирене 400 г","2","9","3.20","3.50"',   # promo not lower -> ignored
        '"68134","Магазин 1","Домати","3","54","2.10","0"',            # promo 0 = none; loose -> per kg
        '"68134","Магазин 1","Хляб","4","1","0",""',                   # zero price -> rejected
        '"7079","Магазин 2","Олио 1 л","5","42","1,59","1,49"',        # comma decimals, short ekatte
        '"x","y"',                                                     # bad column count
    )
    res = validate_member(data, loose_categories={54})
    assert res.lines == 7
    assert len(res.rows) == 4
    assert res.counts["DUPLICATE_ROW"] == 1
    assert res.counts["PROMO_NOT_LOWER"] == 1
    assert res.counts["PRICE_ZERO"] == 1
    assert res.counts["BAD_COLUMN_COUNT"] == 1
    tomatoes = next(r for r in res.rows if r[4] == "3")
    # (ekatte, store_key, store, online, code, name, category, regular, promo, pack, unit_qty, total, unit, basis, ean)
    assert tomatoes[8] is None and tomatoes[12] == "kg" and tomatoes[13] == "category_loose"
    oil = next(r for r in res.rows if r[4] == "5")
    assert oil[0] == "07079" and oil[7] == Decimal("1.59") and oil[8] == Decimal("1.49")
