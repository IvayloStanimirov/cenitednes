"use client";

// Price level of food categories, EU27 = 100: one row per category, Bulgaria as the emphasised dot
// (labelled), the other countries as grey dots with their code; hovering a row (or focusing it) lists
// every country. Full values in the table below. Bulgaria green #166534 (≥ 3:1 on white); others are
// a neutral grey, so the chart needs no categorical palette.
import { useId, useState } from "react";

export interface PliRow {
  code: string;
  name: string;
  values: Record<string, number>;
}

const BG_COLOR = "#166534";
const OTHER = "#8b9690";

export function PriceLevelChart({
  rows,
  countries,
  year,
}: {
  rows: PliRow[];
  countries: { code: string; name: string }[];
  year: string;
}) {
  const uid = useId();
  const [hover, setHover] = useState<string | null>(null);
  const others = countries.filter((c) => c.code !== "BG" && c.code !== "EU27_2020");
  const all = rows.flatMap((r) => Object.values(r.values));
  const lo = Math.min(50, Math.floor(Math.min(...all) / 10) * 10);
  const hi = Math.max(140, Math.ceil(Math.max(...all) / 10) * 10);
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += hi - lo > 100 ? 25 : 10) ticks.push(t);
  const fmt = (v: number) => Math.round(v).toString();

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Легенда">
        <li className="flex items-center gap-2">
          <span className="inline-block size-3.5 rounded-full ring-2 ring-white" style={{ background: BG_COLOR }} aria-hidden="true" />
          <span className="font-semibold">България</span>
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full" style={{ background: OTHER }} aria-hidden="true" />
          {others.map((c) => c.name).join(", ")} (посочете ред)
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block h-3.5 w-0.5 bg-ink" aria-hidden="true" />
          ЕС = 100
        </li>
      </ul>

      <figure className="m-0" aria-labelledby={`${uid}-cap`}>
        <figcaption id={`${uid}-cap`} className="sr-only">
          Ценово равнище на храните спрямо средното за ЕС (= 100) през {year}. Стойностите са в таблицата по-долу.
        </figcaption>
        <div className="relative ml-[min(40%,11rem)] mb-1 h-5 text-xs text-muted" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="tabular absolute -translate-x-1/2" style={{ left: `${pos(t)}%` }}>
              {t}
            </span>
          ))}
        </div>
        <ul className="space-y-0">
          {rows.map((r) => {
            const bg = r.values.BG;
            const active = hover === r.code;
            const sorted = countries
              .filter((c) => r.values[c.code] !== undefined)
              .sort((a, b) => r.values[b.code]! - r.values[a.code]!);
            return (
              <li
                key={r.code}
                tabIndex={0}
                onPointerEnter={() => setHover(r.code)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(r.code)}
                onBlur={() => setHover(null)}
                className={`relative grid grid-cols-[min(40%,11rem)_1fr] items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-accent ${active ? "bg-bg2" : ""}`}
              >
                <span className={`py-2.5 pr-3 text-sm leading-tight ${r.code === "A010101" ? "font-bold" : ""}`}>{r.name}</span>
                <span className="relative h-11" aria-hidden="true">
                  {ticks.map((t) => (
                    <span key={t} className={`absolute inset-y-0 w-px ${t === 100 ? "bg-ink" : "bg-line"}`} style={{ left: `${pos(t)}%` }} />
                  ))}
                  {others.map((c) => {
                    const v = r.values[c.code];
                    return v === undefined ? null : (
                      <span
                        key={c.code}
                        className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                        style={{ left: `${pos(v)}%`, background: OTHER }}
                      />
                    );
                  })}
                  {bg !== undefined && (
                    <>
                      <span
                        className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                        style={{ left: `${pos(bg)}%`, background: BG_COLOR }}
                      />
                      <span
                        className="tabular absolute top-0 -translate-x-1/2 text-xs font-bold text-ink"
                        style={{ left: `${pos(bg)}%` }}
                      >
                        {fmt(bg)}
                      </span>
                    </>
                  )}
                </span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-full right-0 z-10 w-56 rounded-md border border-line bg-bg p-2 text-sm shadow-lg"
                  >
                    <span className="mb-1 block font-semibold">{r.name}</span>
                    {sorted.map((c) => (
                      <span key={c.code} className={`flex justify-between gap-2 ${c.code === "BG" ? "font-bold" : ""}`}>
                        <span>{c.name}</span>
                        <span className="tabular">{fmt(r.values[c.code]!)}</span>
                      </span>
                    ))}
                  </span>
                )}
                <span className="sr-only">
                  {r.name}: {sorted.map((c) => `${c.name} ${fmt(r.values[c.code]!)}`).join(", ")}.
                </span>
              </li>
            );
          })}
        </ul>
      </figure>

      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline">Таблица с всички стойности</summary>
        <div className="overflow-x-auto" role="region" aria-label="Ценово равнище по държави" tabIndex={0}>
          <table className="w-full min-w-[30rem] border-collapse text-left text-sm">
            <caption className="py-2 text-left text-muted">Ценово равнище през {year}, ЕС = 100. Под 100 = по-евтино от средното за ЕС.</caption>
            <thead>
              <tr className="border-b-2 border-ink/70">
                <th scope="col" className="py-1.5 pr-3">Категория</th>
                {countries
                  .filter((c) => c.code !== "EU27_2020")
                  .map((c) => (
                    <th key={c.code} scope="col" className={`py-1.5 pr-3 text-right ${c.code === "BG" ? "text-primary" : ""}`}>
                      {c.name}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-3 font-normal">{r.name}</th>
                  {countries
                    .filter((c) => c.code !== "EU27_2020")
                    .map((c) => (
                      <td key={c.code} className={`tabular py-1.5 pr-3 text-right ${c.code === "BG" ? "font-bold" : ""}`}>
                        {r.values[c.code] !== undefined ? fmt(r.values[c.code]!) : "—"}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
