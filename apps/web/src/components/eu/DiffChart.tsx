"use client";

// Diverging bars: how much more (right) or less (left) the same product costs in the other country than
// in Bulgaria, at the same chains (Lidl, Kaufland). Two poles of a validated pair — right / "cheaper in
// Bulgaria" green #166534, left / "cheaper abroad" blue #257de0 — around a neutral zero line. Every bar
// carries its signed percentage as text; hovering or focusing a row shows both prices. Full table below.
import Link from "next/link";
import { useId, useState } from "react";
import { signedPct } from "@/lib/europe";
import { formatUnitPrice } from "@/lib/format";

export interface DiffRow {
  slug: string;
  name: string;
  unitLabel: string;
  bg: number;
  abroad: number;
  diff: number;
  bgChain: string;
  abroadChain: string;
}

const BG_COLOR = "#166534";
const ABROAD_COLOR = "#257de0";
const CLIP = 1.5; // bars stop at ±150 %; the label keeps the true value

export function DiffChart({ rows, countryName, chainNames }: { rows: DiffRow[]; countryName: string; chainNames: Record<string, string> }) {
  const uid = useId();
  const [active, setActive] = useState<string | null>(null);
  const span = Math.min(CLIP, Math.max(0.5, ...rows.map((r) => Math.abs(r.diff))));
  const w = (d: number) => (Math.min(Math.abs(d), span) / span) * 50;

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Легенда">
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: ABROAD_COLOR }} aria-hidden="true" />
          ← по-евтино в {countryName}
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: BG_COLOR }} aria-hidden="true" />
          по-евтино в България →
        </li>
      </ul>
      <figure className="m-0" aria-labelledby={`${uid}-cap`}>
        <figcaption id={`${uid}-cap`} className="sr-only">
          Разлика между най-ниската цена в Lidl и Kaufland в {countryName} и в България, по продукти. Стойностите са в таблицата по-долу.
        </figcaption>
        <ul className="space-y-0.5">
          {rows.map((r) => {
            const on = active === r.slug;
            const right = r.diff >= 0;
            return (
              <li key={r.slug} className="relative">
                <Link
                  href={`/product/${r.slug}`}
                  className={`grid grid-cols-[minmax(6.5rem,32%)_1fr] items-center gap-2 rounded-md px-1 py-1 no-underline ${on ? "bg-bg2" : ""}`}
                  onMouseEnter={() => setActive(r.slug)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(r.slug)}
                  onBlur={() => setActive(null)}
                  aria-describedby={on ? `${uid}-tip` : undefined}
                >
                  <span className="truncate text-sm">{r.name}</span>
                  <span className="relative h-5">
                    <span className="absolute inset-y-[-2px] left-1/2 w-px bg-muted" aria-hidden="true" />
                    <span
                      className={`absolute top-0.5 h-4 ${right ? "rounded-r-md" : "rounded-l-md"}`}
                      style={{
                        background: right ? BG_COLOR : ABROAD_COLOR,
                        left: right ? "50%" : `${50 - w(r.diff)}%`,
                        width: `${Math.max(0.6, w(r.diff))}%`,
                      }}
                      aria-hidden="true"
                    />
                    <span
                      className="tabular absolute top-0 text-xs leading-5 font-semibold whitespace-nowrap"
                      style={right ? { left: `calc(${50 + w(r.diff)}% + 4px)` } : { right: `calc(${50 + w(r.diff)}% + 4px)` }}
                    >
                      {signedPct(r.diff)}
                    </span>
                  </span>
                </Link>
                {on && (
                  <div
                    id={`${uid}-tip`}
                    role="tooltip"
                    className="absolute top-full right-0 z-10 mt-1 w-64 rounded-lg border border-line bg-bg p-3 text-sm shadow-lg"
                  >
                    <p className="font-semibold">{r.name}</p>
                    <p className="tabular">
                      България ({chainNames[r.bgChain] ?? r.bgChain}): {formatUnitPrice(r.bg, r.unitLabel)}
                    </p>
                    <p className="tabular">
                      {countryName} ({chainNames[r.abroadChain] ?? r.abroadChain}): {formatUnitPrice(r.abroad, r.unitLabel)}
                    </p>
                    <p className="text-muted">
                      {r.diff >= 0 ? `В ${countryName} е с ${signedPct(r.diff)} по-скъпо.` : `В ${countryName} е с ${signedPct(-r.diff).replace("+", "")} по-евтино.`}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </figure>
    </div>
  );
}
