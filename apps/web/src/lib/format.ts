import type { Unit } from "./types";

const eur = new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" });
const eur3 = new Intl.NumberFormat("bg-BG", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const num = new Intl.NumberFormat("bg-BG");

/** `1,29 €` */
export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return eur.format(value);
}

/** Unit prices below 10 cents keep a third decimal so that e.g. 0,045 €/бр. is not shown as 0,05 €. */
export function formatUnitPrice(value: number | null | undefined, unitLabel: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const f = value < 0.1 ? eur3 : eur;
  return `${f.format(value)}/${unitLabel}`;
}

export function formatNumber(value: number): string {
  return num.format(value);
}

const UNIT_LABELS: Record<Unit, string> = { kg: "кг", l: "л", pc: "бр." };
export function unitLabel(unit: Unit, fromData?: string): string {
  return fromData || UNIT_LABELS[unit] || unit;
}
const UNIT_WORDS: Record<Unit, string> = { kg: "килограм", l: "литър", pc: "брой" };
export function unitWord(unit: Unit): string {
  return UNIT_WORDS[unit] ?? unit;
}

/** `2026-12-07` → `07.12.2026` (no timezone conversion: the date is already a Sofia business day). */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/** `2026-12-07` → `07.12` (chart axis). */
export function formatShortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : iso;
}

/** ISO timestamp with offset → `08.12.2026, 13:35` in Europe/Sofia. */
export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("bg-BG", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}, ${get("hour")}:${get("minute")}`;
}

/** Bulgarian count noun: 1 обект / 2 обекта. */
export function plural(n: number, one: string, many: string): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}
export const storesText = (n: number) => plural(n, "обект", "обекта");
export const chainsText = (n: number) => plural(n, "верига", "вериги");
export const citiesText = (n: number) => plural(n, "населено място", "населени места");
export const offersText = (n: number) => plural(n, "артикул", "артикула");

/** „от 1,16 до 2,04 € в 104 обекта“ or „в 104 обекта“ when every store has the same price. */
export function rangeText(min: number, max: number, stores: number): string {
  if (Math.abs(max - min) < 0.005) return `в ${storesText(stores)}`;
  return `от ${eur.format(min).replace(/\s*€$/, "")} до ${eur.format(max)} в ${storesText(stores)}`;
}

/** How much more expensive `value` is than `base`, as `+12 %`. */
export function percentAbove(value: number, base: number): string | null {
  if (!(base > 0) || value <= base) return null;
  const p = Math.round(((value - base) / base) * 100);
  return p > 0 ? `+${p} %` : null;
}

/** Bulgarian preposition „в“ becomes „във“ before words starting with в/ф: „във Варна“, „в София“. */
export function inPrep(name: string): string {
  return /^[вфВФ]/.test(name.trim()) ? "във" : "в";
}

/** Oblast as shown next to a settlement name: „обл. Варна“, „София-град“, „обл. София“. */
export function regionLabel(region: string | undefined | null): string {
  const r = (region ?? "").trim();
  if (!r) return "";
  if (/^София \(столица\)$/.test(r)) return "София-град";
  const m = /^(.+?) \(област\)$/.exec(r);
  return `обл. ${m ? m[1] : r}`;
}
