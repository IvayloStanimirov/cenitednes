"use client";

// „Тогава и сега“: cumulative inflation since a fixed month read as money — what 10 € of a product then
// costs today, in Bulgaria and at the EU average. Two labelled bars against a 10 € reference line, so
// the size of the rise is visible without reading a percentage.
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

function Row({ name, value, max, color, strong }: { name: string; value: number; max: number; color: string; strong?: boolean }) {
  return (
    <li className="grid grid-cols-[minmax(6.5rem,30%)_1fr] items-center gap-3">
      <span className={strong ? "font-bold" : ""}>{name}</span>
      <span className="relative flex items-center gap-2">
        <span aria-hidden="true" className="h-8 rounded-r-lg" style={{ width: `${(value / max) * 78}%`, background: color }} />
        <span className={`tabular whitespace-nowrap ${strong ? "text-xl font-bold" : "font-semibold"}`}>{formatPrice(value)}</span>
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
          {extra > 0.05 ? <> — с {formatPrice(extra)} повече.</> : extra < -0.05 ? <> — с {formatPrice(-extra)} по-малко.</> : "."}
        </p>
      )}

      <ul className="space-y-2" aria-label={`${it.label}: цена на същото количество`}>
        <Row name={`През ${sinceLabel}`} value={BASE} max={max} color="#b8c2bd" />
        {it.bg !== null && <Row name="Днес в България" value={it.bg} max={max} color="#166534" strong />}
        {it.eu !== null && <Row name="Днес средно в ЕС" value={it.eu} max={max} color="#257de0" />}
      </ul>
      <p className="text-sm text-muted">
        Изчислено от официалната инфлация (ХИПЦ на Евростат): същото количество, по цените през {nowLabel}.
      </p>
    </div>
  );
}
