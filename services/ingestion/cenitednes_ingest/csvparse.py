"""Tolerant, line-oriented CSV parsing for retailer price files.

The KZP files are nominally RFC 4180, but real submissions contain stray quotes
inside quoted fields (Lidl: ``"Aptamil;" Мляко за бебета"``) and spaces after
delimiters. A strict parser then swallows thousands of following lines into one
field. Records in these files never span physical lines, so we parse each line
on its own and treat a quote as closing a field only when it is followed by
optional spaces and then a comma or the end of the line.
"""

from __future__ import annotations


def parse_line(line: str) -> list[str]:
    fields: list[str] = []
    n = len(line)
    i = 0
    while True:
        j = i
        while j < n and line[j] == " ":
            j += 1
        if j < n and line[j] == '"':
            buf: list[str] = []
            k = j + 1
            while k < n:
                c = line[k]
                if c == '"':
                    if k + 1 < n and line[k + 1] == '"':
                        buf.append('"')
                        k += 2
                        continue
                    m = k + 1
                    while m < n and line[m] == " ":
                        m += 1
                    if m == n or line[m] == ",":
                        break  # real closing quote
                    buf.append('"')  # stray quote: keep it as text
                    k += 1
                    continue
                buf.append(c)
                k += 1
            fields.append("".join(buf))
            m = k + 1
            while m < n and line[m] == " ":
                m += 1
            if m >= n:
                return fields
            i = m + 1  # skip the comma
            if i == n:  # trailing comma -> one more empty field
                fields.append("")
                return fields
        else:
            k = line.find(",", i)
            if k == -1:
                fields.append(line[i:])
                return fields
            fields.append(line[i:k])
            i = k + 1


def repair_fully_quoted(line: str, expected: int) -> list[str] | None:
    """Fallback for lines where every field is quoted but inner quotes are unescaped.

    Lidl publishes names like ``"Simid хляб ;"Енергия;""`` whose trailing ``""``
    reads as an escaped quote and swallows the delimiter. If the line is fully
    quoted, splitting on the literal '","' separator recovers the fields.
    """
    s = line.strip()
    if len(s) < 2 or not (s.startswith('"') and s.endswith('"')):
        return None
    parts = s[1:-1].split('","')
    if len(parts) != expected:
        return None
    return [p.replace('""', '"') if p != '"' else "" for p in parts]


def iter_lines(raw: bytes):
    """Yield (line_no, text) for a whole file's bytes. Strips BOM and CR."""
    text = raw.decode("utf-8", errors="replace")
    if text.startswith("﻿"):
        text = text[1:]
    for no, line in enumerate(text.split("\n"), start=1):
        line = line.rstrip("\r")
        if line.strip():
            yield no, line
