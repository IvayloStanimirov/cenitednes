"use client";

// „Една и съща кошница“: the price level (EU = 100) read as euros — what a basket that costs 100 € at the
// EU average costs in each country. One bar per country, cheapest first, every bar labelled with its
// amount; Bulgaria in green #166534, the EU average in dark ink, the others neutral grey (no categorical
// palette needed).
import { useState } from "react";
import { Pills } from "./Pills";

export interface BasketCategory {
  code: string;
  /** short label for the choice button */
  label: string;
  values: Record<string, number>;
}

const EU_CODE = "EU27_2020";

function euros(v: number): string {
  return `${Math.round(v)} €`;
}

export function BasketCompare({
  categories,
  countries,
  year,
}: {
  categories: BasketCategory[];
  countries: { code: string; name: string }[];
  year: string;
}) {
  const [code, setCode] = useState(categories[0]!.code);
  const cat = categories.find((c) => c.code === code) ?? categories[0]!;
  const rows = [
    ...countries
      .filter((c) => c.code !== EU_CODE && cat.values[c.code] !== undefined)
      .map((c) => ({ code: c.code, name: c.name, v: cat.values[c.code]! })),
    { code: EU_CODE, name: "Средно в ЕС", v: 100 },
  ].sort((a, b) => a.v - b.v);
  const max = Math.max(...rows.map((r) => r.v));
  const bg = cat.values.BG;
  const rank = bg === undefined ? null : rows.filter((r) => r.code !== EU_CODE && r.v < bg).length + 1;
  const total = rows.filter((r) => r.code !== EU_CODE).length;

  return (
    <div className="space-y-4">
      <Pills label="Какво има в кошницата" options={categories.map((c) => ({ value: c.code, label: c.label }))} value={code} onChange={setCode} />

      {bg !== undefined && (
        <p className="text-lg" aria-live="polite">
          {cat.label}: каквото средно в ЕС струва <strong>100 €</strong>, в България струва{" "}
          <strong className={`tabular ${bg > 100 ? "text-up" : "text-primary"}`}>{euros(bg)}</strong>
          {rank === 1 ? " — най-евтино от всички." : rank === total ? " — най-скъпо от всички." : "."}
        </p>
      )}

      <ul className="space-y-2" aria-label={`Цена на кошницата по държави, ${year}`}>
        {rows.map((r) => {
          const isBg = r.code === "BG";
          const isEu = r.code === EU_CODE;
          return (
            <li key={r.code} className="grid grid-cols-[minmax(6.5rem,30%)_1fr] items-center gap-3">
              <span className={isBg || isEu ? "font-bold" : ""}>{r.name}</span>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-7 rounded-r-lg"
                  style={{
                    width: `${Math.max(4, (r.v / max) * 80)}%`,
                    background: isBg ? "#166534" : isEu ? "#18211d" : "#b8c2bd",
                  }}
                />
                <span className={`tabular whitespace-nowrap ${isBg ? "text-lg font-bold" : "font-semibold"}`}>{euros(r.v)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">
        Едни и същи продукти, по цените през {year}. Източник: Евростат (ценови равнища, ЕС = 100).
      </p>
    </div>
  );
}
