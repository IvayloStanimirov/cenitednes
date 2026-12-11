"use client";

// „Тогава и сега“: inflation since the start of the year read as money — what 10 € of a product then
// costs today, in Bulgaria and at the EU average. Labelled bars from zero against the 10 € row, and the
// difference in euros next to each bar, because changes within one year are often only a few cents.
import { useState } from "react";
import { formatPrice } from "@/lib/format";
import { Pills } from "./Pills";

export interface ThenNowItem {
  code: string;
  label: string;
  /** what 10 € of `since` costs at the last month; null when the series is missing */
  bg: number | null;
  eu: number | null;
}

const BASE = 10;

function diffText(d: number): string {
  if (Math.abs(d) < 0.005) return "без промяна";
  return `${d > 0 ? "+" : "−"}${formatPrice(Math.abs(d))}`;
}

function Row({
  name,
  value,
  max,
  color,
  strong,
  diff,
}: {
  name: string;
  value: number;
  max: number;
  color: string;
  strong?: boolean;
  diff?: number;
}) {
  return (
    <li className="grid grid-cols-[minmax(6.5rem,30%)_1fr] items-center gap-3">
      <span className={strong ? "font-bold" : ""}>{name}</span>
      <span className="relative flex items-center gap-2">
        <span aria-hidden="true" className="h-8 rounded-r-lg" style={{ width: `${(value / max) * 66}%`, background: color }} />
        <span className={`tabular whitespace-nowrap ${strong ? "text-xl font-bold" : "font-semibold"}`}>{formatPrice(value)}</span>
        {diff !== undefined && (
          <span className={`tabular text-sm whitespace-nowrap ${diff >= 0.005 ? "text-up" : diff <= -0.005 ? "text-primary" : "text-muted"}`}>
            ({diffText(diff)})
          </span>
        )}
      </span>
    </li>
  );
}

export function ThenAndNow({ items, sinceLabel, nowLabel }: { items: ThenNowItem[]; sinceLabel: string; nowLabel: string }) {
  const [code, setCode] = useState(items[0]!.code);
  const it = items.find((i) => i.code === code) ?? items[0]!;
  const max = Math.max(BASE, it.bg ?? 0, it.eu ?? 0);
  const extra = it.bg !== null ? it.bg - BASE : null;

  return (
    <div className="space-y-4">
      <Pills label="Продукт" options={items.map((i) => ({ value: i.code, label: i.label }))} value={code} onChange={setCode} />

      {it.bg !== null && extra !== null && (
        <p className="text-lg" aria-live="polite">
          {it.label}: каквото през {sinceLabel} сте купували за <strong>{formatPrice(BASE)}</strong>, през {nowLabel} струва{" "}
          <strong className={`tabular ${extra > 0 ? "text-up" : "text-primary"}`}>{formatPrice(it.bg)}</strong>
          {extra >= 0.005 ? <> — с {formatPrice(extra)} повече.</> : extra <= -0.005 ? <> — с {formatPrice(-extra)} по-малко.</> : " — без промяна."}
        </p>
      )}

      <ul className="space-y-2" aria-label={`${it.label}: цена на същото количество`}>
        <Row name={`През ${sinceLabel}`} value={BASE} max={max} color="#b8c2bd" />
        {it.bg !== null && <Row name="Днес в България" value={it.bg} max={max} color="#166534" strong diff={it.bg - BASE} />}
        {it.eu !== null && <Row name="Днес средно в ЕС" value={it.eu} max={max} color="#257de0" diff={it.eu - BASE} />}
      </ul>
      <p className="text-sm text-muted">
        Изчислено от официалната инфлация (ХИПЦ на Евростат): същото количество, по цените през {nowLabel}.
      </p>
    </div>
  );
}
