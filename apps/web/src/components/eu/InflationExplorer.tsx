"use client";

// Food inflation by product type: year-on-year % change per month, Bulgaria vs the EU average, plus a table
// of all six countries. Dependency-free SVG, same conventions as PriceHistoryChart (legend + direct labels,
// crosshair tooltip, table view). Palette validated with the dataviz validator: #166534 / #257de0,
// adjacent CVD ΔE 25.4, both ≥ 3:1 on white.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatPct, monthLong, monthShort } from "@/lib/eu";

export interface InflationItem {
  code: string;
  name: string;
  /** Bulgaria and EU: [["YYYY-MM", yoy %], ...] */
  bg: [string, number][];
  eu: [string, number][];
  /** latest yoy % and change since `since` per country, for the table */
  table: { code: string; name: string; annual: number | null; since: number | null; month: string | null }[];
}

const COLORS = { bg: "#166534", eu: "#257de0" };
const M = { top: 16, right: 96, bottom: 30, left: 52 };
const DEFAULT_W = 760;

function ticksFor(min: number, max: number): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  const raw = (hi - lo) / 5 || 1;
  const step = [1, 2, 2.5, 5, 10, 20, 25, 50].find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step / 2; v += step) out.push(Math.round(v * 10) / 10);
  return out;
}

export function InflationExplorer({
  items,
  initial,
  sinceLabel,
}: {
  items: InflationItem[];
  initial: string;
  /** e.g. "януари 2021" */
  sinceLabel: string;
}) {
  const uid = useId();
  const [code, setCode] = useState(initial);
  const item = items.find((i) => i.code === code) ?? items[0]!;
  const [hover, setHover] = useState<number | null>(null);
  const boxRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e?.contentRect.width ?? DEFAULT_W);
      if (w > 0) setW(Math.max(300, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = Math.round(Math.min(340, Math.max(230, W * 0.45)));
  const narrow = W < 480;
  const m = { ...M, right: narrow ? 64 : M.right };
  const PW = W - m.left - m.right;
  const PH = H - m.top - M.bottom;

  const months = useMemo(
    () => [...new Set([...item.bg, ...item.eu].map((p) => p[0]))].sort(),
    [item],
  );
  const n = months.length;
  const series = [
    { id: "bg", name: "България", color: COLORS.bg, width: 3, map: new Map(item.bg) },
    { id: "eu", name: "ЕС (средно)", color: COLORS.eu, width: 2, map: new Map(item.eu) },
  ];
  const vals = [...item.bg, ...item.eu].map((p) => p[1]);
  const ticks = ticksFor(Math.min(...vals, 0), Math.max(...vals, 0));
  const y0 = ticks[0]!;
  const y1 = ticks[ticks.length - 1]!;
  const x = (i: number) => m.left + (n <= 1 ? PW / 2 : (i / (n - 1)) * PW);
  const y = (v: number) => m.top + PH - ((v - y0) / (y1 - y0 || 1)) * PH;
  const path = (map: Map<string, number>) => {
    let d = "";
    let pen = false;
    months.forEach((ym, i) => {
      const v = map.get(ym);
      if (v === undefined) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const yearTicks = months.map((ym, i) => ({ ym, i })).filter(({ ym }) => ym.endsWith("-01"));
  const step = narrow && yearTicks.length > 4 ? 2 : 1;

  // direct labels at line ends, pushed apart when they would overlap
  const ends = series
    .map((s) => {
      const last = [...months].reverse().find((ym) => s.map.has(ym));
      return last ? { s, v: s.map.get(last)!, yy: y(s.map.get(last)!) } : null;
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .sort((a, b) => a.yy - b.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i]!.yy - ends[i - 1]!.yy < 30) ends[i]!.yy = ends[i - 1]!.yy + 30;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - m.left) / PW) * (n - 1)))));
  };
  const lastBg = item.bg[item.bg.length - 1];
  const lastEu = item.eu[item.eu.length - 1];
  const summary = lastBg
    ? `${item.name}: годишно поскъпване в България ${formatPct(lastBg[1])} през ${monthLong(lastBg[0])}` +
      (lastEu ? `, средно в ЕС ${formatPct(lastEu[1])}.` : ".")
    : "Няма данни.";
  const tipLeft = hover === null ? 0 : (x(hover) / W) * 100;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={`${uid}-sel`} className="font-semibold">
          Продукт
        </label>
        <select
          id={`${uid}-sel`}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="min-h-11 rounded-lg border border-control bg-bg px-3 text-base"
        >
          {items.map((i) => (
            <option key={i.code} value={i.code}>
              {i.name}
            </option>
          ))}
        </select>
      </div>

      <p className="text-lg" aria-live="polite">
        {summary}
      </p>

      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Легенда">
        {series.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <svg width="28" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="27" y2="5" stroke={s.color} strokeWidth={s.width + 1} strokeLinecap="round" />
            </svg>
            {s.name}
          </li>
        ))}
      </ul>

      <figure ref={boxRef} className="relative m-0">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-pan-y select-none" role="img" aria-labelledby={`${uid}-t ${uid}-d`}>
          <title id={`${uid}-t`}>{`Годишно поскъпване: ${item.name}, България и ЕС`}</title>
          <desc id={`${uid}-d`}>{summary} Данните са в таблицата под графиката.</desc>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#66736d" : "#e5e7eb"} strokeWidth="1" />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="12" fill="#66736d" className="tabular">
                {t > 0 ? "+" : t < 0 ? "−" : ""}
                {Math.abs(t)} %
              </text>
            </g>
          ))}
          {yearTicks
            .filter((_, k) => k % step === 0)
            .map(({ ym, i }) => (
              <text key={ym} x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill="#66736d">
                {ym.slice(0, 4)}
              </text>
            ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + PH} stroke="#66736d" strokeWidth="1" />}
          {[...series].reverse().map((s) => (
            <path key={s.id} d={path(s.map)} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {hover !== null &&
            series.map((s) => {
              const v = s.map.get(months[hover]!);
              return v === undefined ? null : (
                <circle key={s.id} cx={x(hover)} cy={y(v)} r="5" fill={s.color} stroke="#fff" strokeWidth="2" />
              );
            })}
          {ends.map(({ s, v, yy }) => (
            <text key={s.id} x={W - m.right + 8} y={yy} dy="0.32em" fontSize="12" fill="#18211d" className="tabular">
              <tspan fontWeight="700">{formatPct(v)}</tspan>
              {!narrow && <tspan x={W - m.right + 8} dy="1.2em" fill="#66736d">{s.id === "bg" ? "България" : "ЕС"}</tspan>}
            </text>
          ))}
          <rect x={m.left} y={m.top} width={PW} height={PH} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
        {hover !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 z-10 w-52 rounded-md border border-line bg-bg p-2 text-sm shadow-lg"
            style={{ left: `${tipLeft}%`, transform: tipLeft > 55 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}
          >
            <p className="mb-1 font-semibold">{monthLong(months[hover]!)}</p>
            {series.map((s) => (
              <p key={s.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block size-2.5 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="tabular">{formatPct(s.map.get(months[hover]!))}</span>
              </p>
            ))}
            <p className="mt-1 text-xs text-muted">спрямо същия месец година по-рано</p>
          </div>
        )}
      </figure>

      <div className="overflow-x-auto" role="region" aria-label={`Поскъпване по държави: ${item.name}`} tabIndex={0}>
        <table className="w-full min-w-[22rem] border-collapse text-left text-sm">
          <caption className="py-2 text-left text-muted">
            {item.name}: годишно поскъпване (последен месец) и общо поскъпване от {sinceLabel}.
          </caption>
          <thead>
            <tr className="border-b-2 border-ink/70">
              <th scope="col" className="py-1.5 pr-3">Държава</th>
              <th scope="col" className="py-1.5 pr-3 text-right">За година</th>
              <th scope="col" className="py-1.5 pr-3 text-right">От {sinceLabel}</th>
            </tr>
          </thead>
          <tbody>
            {item.table.map((r) => (
              <tr key={r.code} className={`border-b border-line ${r.code === "BG" ? "bg-best font-semibold" : ""}`}>
                <th scope="row" className="py-1.5 pr-3 font-[inherit]">
                  {r.name}
                  {r.month && r.month !== lastBg?.[0] && <span className="ml-1 text-xs font-normal text-muted">({monthShort(r.month)})</span>}
                </th>
                <td className="tabular py-1.5 pr-3 text-right">{formatPct(r.annual)}</td>
                <td className="tabular py-1.5 pr-3 text-right">{formatPct(r.since, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
