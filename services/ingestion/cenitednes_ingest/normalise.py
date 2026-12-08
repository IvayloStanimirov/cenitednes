"""Deterministic normalisation rules (brief §11.2). No fuzzy matching here."""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

FOUR_DP = Decimal("0.0001")
_PRICE_RE = re.compile(r"^\d+(?:\.\d+)?$")
_WS_RE = re.compile(r"\s+")


@dataclass(frozen=True)
class Price:
    value: Decimal
    had_comma: bool
    excess_precision: bool  # more than 2 non-zero decimals (KZP rule: max 2)


def parse_price(raw: str) -> Price | None:
    """'1.29', '1,29', '6.030000', '1.8900000000000001' -> Decimal. Empty/invalid -> None."""
    s = raw.strip().replace(" ", "").replace(" ", "")
    if not s:
        return None
    had_comma = "," in s
    if had_comma:
        if "." in s or s.count(",") > 1:
            return None
        s = s.replace(",", ".")
    if not _PRICE_RE.match(s):
        return None
    try:
        d = Decimal(s)
    except InvalidOperation:
        return None
    q = d.quantize(FOUR_DP, rounding=ROUND_HALF_UP)
    excess = q != q.quantize(Decimal("0.01"))
    return Price(q, had_comma, excess)


def normalise_ekatte(raw: str) -> str | None:
    """'68134' -> '68134'; '7079' -> '07079'; '068134' -> '68134'; junk -> None."""
    s = raw.strip()
    if not s.isdigit():
        return None
    if len(s) == 6 and s.startswith("0"):
        s = s[1:]
    if len(s) > 5:
        return None
    return s.zfill(5)


def normalise_space(s: str) -> str:
    return _WS_RE.sub(" ", s).strip()


def clean_product_name(name: str) -> str:
    """Collapse whitespace and undo mangled HTML quotes seen in KZP files: 'Каша ;"Лека нощ;"' -> 'Каша "Лека нощ"'."""
    return normalise_space(name.replace(';"', '"'))


def store_key(name: str) -> str:
    return normalise_space(name).casefold()


_ONLINE_RE = re.compile(r"онлайн|online|\.bg\b|\.бг\b|e-?shop|интернет\s*магазин", re.IGNORECASE)


def looks_online(store_name: str) -> bool:
    return bool(_ONLINE_RE.search(store_name))


def ean13_valid(code: str) -> bool:
    if len(code) != 13 or not code.isdigit():
        return False
    total = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(code[:12]))
    return (10 - total % 10) % 10 == int(code[12])


def global_ean13(code: str) -> str | None:
    """Return a GS1 EAN-13 usable across retailers, else None.

    Prefixes 20-29 are in-store/variable-weight codes and are not global.
    8-digit codes are NOT treated as EAN-8: Kaufland's internal 8-digit codes
    pass the EAN-8 checksum ~10% of the time by chance.
    """
    c = code.strip()
    if ean13_valid(c) and not c.startswith("2") and not c.startswith("0000"):
        return c
    return None


# ------------------------------------------------------------------ quantities
_NUM = r"(\d+(?:[.,]\d+)?)"
_UNITS = {
    "кг": ("kg", Decimal(1)), "kg": ("kg", Decimal(1)), "килограм": ("kg", Decimal(1)),
    "г": ("kg", Decimal("0.001")), "гр": ("kg", Decimal("0.001")), "g": ("kg", Decimal("0.001")),
    "gr": ("kg", Decimal("0.001")), "грама": ("kg", Decimal("0.001")),
    "л": ("l", Decimal(1)), "l": ("l", Decimal(1)), "литър": ("l", Decimal(1)), "lt": ("l", Decimal(1)),
    "мл": ("l", Decimal("0.001")), "ml": ("l", Decimal("0.001")),
    "бр": ("pc", Decimal(1)), "броя": ("pc", Decimal(1)), "pcs": ("pc", Decimal(1)),
}
_UNIT_ALT = "|".join(sorted(map(re.escape, _UNITS), key=len, reverse=True))
# lookarounds instead of \b so that '400г.' '1Л,' '0.5L)' all work, but '500гр' inside words does not
_QTY_RE = re.compile(rf"(?<![\w.,]){_NUM}\s*({_UNIT_ALT})(?![^\W\d_])", re.IGNORECASE)
_MULTI_RE = re.compile(rf"(?<![\w.,])(\d+)\s*[xх×*]\s*{_NUM}\s*({_UNIT_ALT})(?![^\W\d_])", re.IGNORECASE)


@dataclass(frozen=True)
class Quantity:
    pack_count: int
    unit_qty: Decimal  # in reference unit
    unit: str  # kg | l | pc

    @property
    def total(self) -> Decimal:
        return self.unit_qty * self.pack_count


def _to_dec(s: str) -> Decimal:
    return Decimal(s.replace(",", "."))


def parse_quantity(name: str) -> Quantity | None:
    """Extract pack size from a product name. Returns None when not stated or ambiguous.

    'Кисело мляко 3,6% 400г' -> 0.4 kg; 'ВОДА 6x1.5Л' -> 6 x 1.5 l; 'Яйца M 10 бр.' -> 10 pc.
    Percentages are ignored because the unit must directly follow the number.
    """
    m = _MULTI_RE.search(name)
    if m:
        unit, factor = _UNITS[m.group(3).lower()]
        count = int(m.group(1))
        if 1 < count <= 48:
            return Quantity(count, (_to_dec(m.group(2)) * factor).normalize(), unit)
    found = []
    for m in _QTY_RE.finditer(name):
        unit, factor = _UNITS[m.group(2).lower()]
        val = _to_dec(m.group(1)) * factor
        if val > 0:
            found.append((unit, val))
    if not found:
        return None
    # mass/volume beats piece counts ('10 бр. x 50 г' style is rare; prefer measurable unit)
    measurable = [f for f in found if f[0] != "pc"]
    pick = measurable or found
    units = {u for u, _ in pick}
    if len(units) > 1:
        return None
    unit, val = pick[0]
    if unit == "pc":
        return Quantity(1, val, "pc") if val == val.to_integral_value() else None
    return Quantity(1, val.normalize(), unit)
