"""Collector for the KZP 'Колко струва' open-data daily archives (brief §5.1).

Discovery does not rely on a hard-coded URL: it scrapes the /opendata listing for
links to daily ZIPs and only falls back to the known URL pattern if the listing
cannot be parsed.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import logging
import re
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from urllib.parse import urljoin

log = logging.getLogger(__name__)

SOURCE_CODE = "kzp_opendata"
BASE_URL = "https://kolkostruva.bg/"
LISTING_URL = urljoin(BASE_URL, "opendata")
FALLBACK_PATTERN = urljoin(BASE_URL, "opendata_files/{date}.zip")
USER_AGENT = "cenitednes-ingest/0.1 (+independent price comparison; contact via site)"

# Safety limits for untrusted archives (brief §14.3)
MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024
MAX_MEMBERS = 1000
MAX_MEMBER_BYTES = 120 * 1024 * 1024  # KZP limit is ~60 MB per file
MAX_TOTAL_UNCOMPRESSED = 1024 * 1024 * 1024
MAX_RATIO = 200  # compressed -> uncompressed; real files are ~10-30x

_LINK_RE = re.compile(r'href="([^"]*?(\d{4}-\d{2}-\d{2})\.zip)"', re.IGNORECASE)
_MEMBER_RE = re.compile(r"^(?P<name>.*)_(?P<eik>\d{9,13})\.csv$", re.IGNORECASE)


@dataclass(frozen=True)
class ArchiveRef:
    date: dt.date
    url: str


@dataclass(frozen=True)
class Member:
    file_name: str
    retailer_name: str
    retailer_eik: str
    data: bytes


def _get(url: str, timeout: int = 60, max_bytes: int = MAX_DOWNLOAD_BYTES) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        length = resp.headers.get("Content-Length")
        if length and int(length) > max_bytes:
            raise ValueError(f"{url}: Content-Length {length} exceeds limit")
        chunks, total = [], 0
        while chunk := resp.read(1 << 20):
            total += len(chunk)
            if total > max_bytes:
                raise ValueError(f"{url}: download exceeds {max_bytes} bytes")
            chunks.append(chunk)
        return b"".join(chunks)


def with_retries(fn, *args, attempts: int = 4, base_delay: float = 5.0, **kwargs):
    for attempt in range(1, attempts + 1):
        try:
            return fn(*args, **kwargs)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            if isinstance(exc, urllib.error.HTTPError) and exc.code == 404:
                raise
            if attempt == attempts:
                raise
            delay = base_delay * 2 ** (attempt - 1)
            log.warning("attempt %s/%s failed (%s); retrying in %.0fs", attempt, attempts, exc, delay)
            time.sleep(delay)


def list_archives() -> list[ArchiveRef]:
    """All daily archives currently offered, newest first."""
    html = with_retries(_get, LISTING_URL, max_bytes=5 * 1024 * 1024).decode("utf-8", "replace")
    refs = {}
    for href, date_s in _LINK_RE.findall(html):
        try:
            d = dt.date.fromisoformat(date_s)
        except ValueError:
            continue
        refs[d] = ArchiveRef(d, urljoin(LISTING_URL, href))
    if not refs:
        log.warning("no archive links found on %s; listing format may have changed", LISTING_URL)
    return sorted(refs.values(), key=lambda r: r.date, reverse=True)


def archive_for(date: dt.date) -> ArchiveRef:
    try:
        for ref in list_archives():
            if ref.date == date:
                return ref
    except Exception as exc:  # listing down -> fall back to the URL pattern
        log.warning("listing unavailable (%s); using URL pattern", exc)
    return ArchiveRef(date, FALLBACK_PATTERN.format(date=date.isoformat()))


def download(ref: ArchiveRef, raw_dir: Path) -> tuple[Path, str, int]:
    """Download and archive the original bytes. Returns (path, sha256, size)."""
    data = with_retries(_get, ref.url, timeout=300)
    if not data.startswith(b"PK"):
        raise ValueError(f"{ref.url}: not a ZIP file")
    sha = hashlib.sha256(data).hexdigest()
    raw_dir.mkdir(parents=True, exist_ok=True)
    path = raw_dir / f"{ref.date.isoformat()}_{sha[:12]}.zip"
    if not path.exists():
        tmp = path.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(path)
    return path, sha, len(data)


def read_members(zip_path: Path):
    """Yield validated CSV members from an archive, guarding against zip bombs and path tricks."""
    with zipfile.ZipFile(zip_path) as zf:
        infos = zf.infolist()
        if len(infos) > MAX_MEMBERS:
            raise ValueError(f"{zip_path.name}: {len(infos)} members exceeds limit")
        total = 0
        for info in infos:
            if info.is_dir():
                continue
            p = PurePosixPath(info.filename.replace("\\", "/"))
            if p.is_absolute() or ".." in p.parts:
                raise ValueError(f"unsafe member path {info.filename!r}")
            if info.file_size > MAX_MEMBER_BYTES:
                raise ValueError(f"{info.filename}: {info.file_size} bytes exceeds member limit")
            if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
                raise ValueError(f"{info.filename}: suspicious compression ratio")
            total += info.file_size
            if total > MAX_TOTAL_UNCOMPRESSED:
                raise ValueError("archive uncompressed size exceeds limit")
        for info in infos:
            if info.is_dir() or not info.filename.lower().endswith(".csv"):
                continue
            name = PurePosixPath(info.filename).name
            m = _MEMBER_RE.match(name)
            if not m:
                log.warning("skipping member with unexpected name %r", name)
                continue
            with zf.open(info) as fh:
                data = fh.read(MAX_MEMBER_BYTES + 1)
            if len(data) > MAX_MEMBER_BYTES:
                raise ValueError(f"{name}: actual size exceeds member limit")
            yield Member(name, m["name"].strip(), m["eik"], data)
