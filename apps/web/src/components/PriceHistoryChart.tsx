"use client";

// Small dependency-free SVG line chart of the cheapest unit price over time.
// - "Най-ниска цена" (cheapest of all chains) is the emphasised line; up to 4 chains are drawn thinner.
// - null = the chain did not report that day → a gap in the line (never carried forward).
// - Identity is never colour-only: legend with names + line styles, hover tooltip with names,
//   and the full data as a table below the chart.
// Palette: categorical slots 1–4 of the dataviz reference palette (validated: adjacent CVD ΔE ≥ 11.8);
// their low contrast on white is relieved by the legend, tooltip and data table.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatDate, formatShortDate, formatUnitPrice, inPrep } from "@/lib/format";
import { NATIONAL_KEY } from "@/lib/config";
import { historyPath, sliceHistory, type HistorySlice } from "@/lib/product";
import type { HistoryFile } from "@/lib/types";
import { useCity } from "./city";
import { getJson } from "./fetch-cache";

const MIN_COLOR = "#166534";
const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600"];
const DASHES = ["", "6 4", "2 3", "8 3 2 3"];

const M = { top: 14, right: 20, bottom: 30, left: 64 };
/** Default drawing width for the static HTML; replaced by the real container width after hydration
 *  so that the axis text stays at its real pixel size on phones. */
const DEFAULT_W = 760;

interface Series {
  id: string;
  name: string;
  values: (number | null)[];
  color: string;
  dash: string;
  width: number;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 0.1;
    min -= d;
    max += d;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v * 10000) / 10000);
  return ticks;
}

/** Path with gaps: a new "M" after every null. */
function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null || v === undefined) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export function PriceHistoryChart({
  unitLabel,
  placeName,
  isNational,
  history,
  slug,
  chains,
  chainNames,
}: {
  unitLabel: string;
  placeName: string;
  isNational: boolean;
  /** history of the selected area (null = no history file for it) */
  history: HistorySlice | null;
  slug: string;
  /** chains drawn in the chart (same for the national view, so colours stay stable) */
  chains: string[];
  chainNames: Record<string, string>;
}) {
  const uid = useId();
  const { dataBase, version } = useCity();
  const [scope, setScope] = useState<"place" | "national">("place");
  // national history is fetched only when the toggle is used
  const [nat, setNat] = useState<{ status: "idle" | "loading" | "ready" | "error"; data: HistorySlice | null }>({
    status: "idle",
    data: null,
  });
  const chooseScope = (val: "place" | "national") => {
    setScope(val);
    if (val !== "national" || nat.status === "loading" || nat.status === "ready") return;
    setNat({ status: "loading", data: null });
    getJson<HistoryFile>(`${dataBase}/${historyPath(slug, NATIONAL_KEY)}?v=${version}`, { allowMissing: true })
      .then((h) => setNat({ status: "ready", data: sliceHistory(h, chains) }))
      .catch(() => setNat({ status: "error", data: null }));
  };
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const [W, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? DEFAULT_W);
      if (w > 0) setW(Math.max(280, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = Math.round(Math.min(320, Math.max(220, W * 0.42)));
  const PW = W - M.left - M.right;
  const PH = H - M.top - M.bottom;

  const showingNational = scope === "national" && !isNational;
  const data = showingNational ? nat.data : history;
  const scopeName = showingNational ? "цяла България" : placeName;

  const series: Series[] = useMemo(() => {
    if (!data) return [];
    // colour follows the chain (alphabetical slot), not its rank
    const chainIds = Object.keys(data.chains).sort();
    return [
      // drawn first (underneath) and wider, so chain lines that coincide with it stay visible on top
      { id: "min", name: "Най-ниска цена (всички вериги)", values: data.min, color: MIN_COLOR, dash: "", width: 5 },
      ...chainIds.map((c, i) => ({
        id: c,
        name: chainNames[c] ?? c,
        values: data.chains[c]!,
        color: SERIES_COLORS[i % SERIES_COLORS.length]!,
        dash: DASHES[i % DASHES.length]!,
        width: 2,
      })),
    ];
  }, [data, chainNames]);

  const header = (
    <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id={`${uid}-h`} className="text-2xl font-bold">
            Как се променя цената
          </h2>
          {!isNational && (
            <fieldset className="flex flex-wrap gap-1 rounded-lg border border-line p-1">
              <legend className="sr-only">Покажи историята за</legend>
              {(
                [
                  ["place", placeName],
                  ["national", "Цяла България"],
                ] as const
              ).map(([val, label]) => (
                <label
                  key={val}
                  className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent ${
                    scope === val ? "bg-primary text-white" : "text-ink hover:bg-bg2"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${uid}-scope`}
                    value={val}
                    checked={scope === val}
                    onChange={() => chooseScope(val)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <p className="text-sm text-muted">
          Най-ниската цена за {unitLabel} по дни {inPrep(scopeName)} {scopeName}. Празно място в линията означава, че веригата не е подала
          данни за този ден.
        </p>
  
    </>
  );

  if (!data || data.dates.length === 0) {
    const loadingNational = showingNational && nat.status === "loading";
    return (
      <section aria-labelledby={`${uid}-h`} className="space-y-3" aria-busy={loadingNational}>
        {header}
        <p role="status" className="rounded-lg border border-line bg-bg2 p-4">
          {loadingNational
            ? "Зареждане на историята за цяла България…"
            : showingNational && nat.status === "error"
              ? "Историята за цяла България не може да се зареди. Опитайте отново."
              : `Все още няма история на цените ${inPrep(scopeName)} ${scopeName}.`}
        </p>
      </section>
    );
  }

  const n = data.dates.length;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null && v !== undefined));
  const ticks = all.length ? niceTicks(Math.min(...all), Math.max(...all)) : [0, 1];
  const y0 = ticks[0]!;
  const y1 = ticks[ticks.length - 1]!;
  const x = (i: number) => M.left + (n === 1 ? PW / 2 : (i / (n - 1)) * PW);
  const y = (v: number) => M.top + PH - ((v - y0) / (y1 - y0 || 1)) * PH;
  const showMarkers = n <= 14;
  const maxTicks = W < 480 ? 4 : 7;
  const xTickIdx =
    n <= maxTicks
      ? data.dates.map((_, i) => i)
      : Array.from({ length: maxTicks }, (_, k) => Math.round((k / (maxTicks - 1)) * (n - 1)));

  const minVals = data.min;
  const firstIdx = minVals.findIndex((v) => v !== null);
  const lastIdx = minVals.length - 1 - [...minVals].reverse().findIndex((v) => v !== null);
  const summary =
    firstIdx >= 0 && firstIdx === lastIdx
      ? `Най-ниската цена за ${unitLabel} ${inPrep(scopeName)} ${scopeName}: ${formatUnitPrice(minVals[firstIdx], unitLabel)} на ${formatDate(data.dates[firstIdx])} (само един ден с данни).`
      : firstIdx >= 0
      ? `Най-ниската цена за ${unitLabel} ${inPrep(scopeName)} ${scopeName}: ${formatUnitPrice(minVals[firstIdx], unitLabel)} на ${formatDate(
          data.dates[firstIdx],
        )} и ${formatUnitPrice(minVals[lastIdx], unitLabel)} на ${formatDate(data.dates[lastIdx])}.`
      : "Няма стойности за периода.";

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = n === 1 ? 0 : Math.round(((px - M.left) / PW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const hoverRows =
    hover === null
      ? []
      : series
          .map((s) => ({ s, v: s.values[hover] ?? null }))
          .sort((a, b) => (a.v ?? Infinity) - (b.v ?? Infinity));
  const tipLeftPct = hover === null ? 0 : (x(hover) / W) * 100;

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-3">
      {header}

      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Легенда">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <svg width="28" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="27" y2="5" stroke={s.color} strokeWidth={Math.min(s.width, 3) + 1} strokeDasharray={s.dash} strokeLinecap="round" />
            </svg>
            <span className={s.id === "min" ? "font-semibold" : ""}>{s.name}</span>
          </li>
        ))}
      </ul>

      <figure ref={boxRef} className="relative m-0 max-w-4xl">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none"
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
        >
          <title id={`${uid}-t`}>{`Графика на цената за ${unitLabel}`}</title>
          <desc id={`${uid}-d`}>{`${summary} Пълните данни са в таблицата под графиката.`}</desc>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth="1" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="12" fill="#66736d" className="tabular">
                {formatUnitPrice(t, unitLabel).replace(/\/.*$/, "")}
              </text>
            </g>
          ))}
          {xTickIdx.map((i) => (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill="#66736d">
              {formatShortDate(data.dates[i]!)}
            </text>
          ))}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + PH} stroke="#66736d" strokeWidth="1" />
          )}
          {series.map((s) => {
            const isolated = s.values
              .map((v, i) => ({ v, i }))
              .filter(({ v, i }) => v !== null && (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null);
            return (
              <g key={s.id}>
                <path
                  d={linePath(s.values, x, y)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeDasharray={s.dash}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {(showMarkers ? s.values.map((v, i) => ({ v, i })).filter(({ v }) => v !== null) : isolated).map(({ v, i }) => (
                  <circle key={i} cx={x(i)} cy={y(v!)} r={s.id === "min" ? 5.5 : 4} fill={s.color} stroke="#fff" strokeWidth="2" />
                ))}
              </g>
            );
          })}
          <rect
            x={M.left}
            y={M.top}
            width={PW}
            height={PH}
            fill="transparent"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hover !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 z-10 w-56 rounded-md border border-line bg-bg p-2 text-sm shadow-lg"
            style={{
              left: `${tipLeftPct}%`,
              transform: tipLeftPct > 55 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
          >
            <p className="mb-1 font-semibold">{formatDate(data.dates[hover])}</p>
            <ul className="space-y-0.5">
              {hoverRows.map(({ s, v }) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    <span className={s.id === "min" ? "font-semibold" : ""}>{s.id === "min" ? "Най-ниска" : s.name}</span>
                  </span>
                  <span className="tabular">{v === null ? "няма данни" : formatUnitPrice(v, unitLabel)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </figure>

      <details>
        <summary className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline">
          <svg className="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          Данните от графиката като таблица
        </summary>
        <div className="mt-2 overflow-x-auto" role="region" aria-label="Таблица с историята на цените" tabIndex={0}>
          <table className="w-full border-collapse text-left text-sm">
            <caption className="py-2 text-left text-muted">
              Най-ниска цена за {unitLabel} по дни {inPrep(scopeName)} {scopeName} (най-новите първо). „—“ = няма данни за деня.
            </caption>
            <thead>
              <tr className="border-b-2 border-ink/70">
                <th scope="col" className="py-1 pr-3">
                  Дата
                </th>
                {series.map((s) => (
                  <th key={s.id} scope="col" className="py-1 pr-3 text-right">
                    {s.id === "min" ? "Най-ниска" : s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.dates
                .map((d, i) => ({ d, i }))
                .reverse()
                .map(({ d, i }) => (
                  <tr key={d} className="border-b border-line">
                    <th scope="row" className="py-1 pr-3 font-normal whitespace-nowrap">
                      {formatDate(d)}
                    </th>
                    {series.map((s) => (
                      <td key={s.id} className="tabular py-1 pr-3 text-right whitespace-nowrap">
                        {s.values[i] === null || s.values[i] === undefined ? "—" : formatUnitPrice(s.values[i], unitLabel)}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
