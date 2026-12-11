// Pure helpers for eu.json (EU statistics on /zashto and the product pages).
import type { EuFarmItem, EuFile, EuHicpItem, EuSeries } from "./types";

export const BG = "BG";
export const EU = "EU27_2020";
/** values older than this (in months before the newest month of the series) are not shown */
export const MAX_AGE_MONTHS = 6;

const MONTHS = ["яну", "фев", "мар", "апр", "май", "юни", "юли", "авг", "сеп", "окт", "ное", "дек"];
const MONTHS_LONG = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];

/** "2026-10" -> "окт 2026" */
export function monthShort(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** "2026-10" -> "октомври 2026" */
export function monthLong(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS_LONG[Number(m) - 1] ?? m} ${y}`;
}

function monthIndex(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return (y ?? 0) * 12 + ((m ?? 1) - 1);
}

export function shiftMonth(ym: string, delta: number): string {
  const i = monthIndex(ym) + delta;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Newest month present in any country of a series map. */
export function newestMonth(series: EuSeries): string | null {
  let best: string | null = null;
  for (const pts of Object.values(series)) {
    const last = pts[pts.length - 1]?.[0];
    if (last && (!best || last > best)) best = last;
  }
  return best;
}

/** Latest value of one country, unless it is more than MAX_AGE_MONTHS older than `ref`. */
export function latest(points: [string, number][] | undefined, ref?: string | null): { month: string; value: number } | null {
  const last = points?.[points.length - 1];
  if (!last) return null;
  if (ref && monthIndex(ref) - monthIndex(last[0]) > MAX_AGE_MONTHS) return null;
  return { month: last[0], value: last[1] };
}

function valueAt(points: [string, number][], ym: string): number | null {
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]!;
    if (p[0] === ym) return p[1];
    if (p[0] < ym) break;
  }
  return null;
}

/** % change from `from` to the last point (null when either is missing). */
export function changeSince(points: [string, number][] | undefined, from: string): number | null {
  if (!points?.length) return null;
  const a = valueAt(points, from);
  const b = points[points.length - 1]![1];
  return a ? ((b - a) / a) * 100 : null;
}

/** Year-on-year % change of the last point. */
export function annualChange(points: [string, number][] | undefined): { month: string; pct: number } | null {
  const last = points?.[points.length - 1];
  if (!last) return null;
  const prev = valueAt(points!, shiftMonth(last[0], -12));
  return prev ? { month: last[0], pct: ((last[1] - prev) / prev) * 100 } : null;
}

/** Monthly year-on-year % changes, from `since` on. */
export function annualSeries(points: [string, number][] | undefined, since: string): [string, number][] {
  if (!points) return [];
  const byMonth = new Map(points);
  const out: [string, number][] = [];
  for (const [ym, v] of points) {
    if (ym < since) continue;
    const prev = byMonth.get(shiftMonth(ym, -12));
    if (prev) out.push([ym, Math.round(((v - prev) / prev) * 1000) / 10]);
  }
  return out;
}

export function hicpForGroup(eu: EuFile | null, slug: string): EuHicpItem | null {
  return eu?.hicp?.items.find((i) => i.groups.includes(slug)) ?? null;
}

export function farmForGroup(eu: EuFile | null, slug: string): EuFarmItem[] {
  return eu?.farm.filter((f) => f.groups.includes(slug)) ?? [];
}

export function countryNames(eu: EuFile): Record<string, string> {
  return Object.fromEntries(eu.countries.map((c) => [c.code, c.name]));
}

/** "+12,3 %" / "−4,0 %" */
export function formatPct(pct: number | null | undefined, digits = 1): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  const s = Math.abs(pct).toLocaleString("bg-BG", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${s} %`;
}
