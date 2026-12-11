"use client";

// „Къде отива 1 евро“: the producer's share of the median shelf price drawn as 100 one-cent coins, the
// farmer's coins in green #166534, the rest light grey #d5dcd8 with a dark ring (the grey is a
// background fill, not data ink; the split is also stated in words and in the legend).
import { useState } from "react";
import { Pills } from "./Pills";

export interface EuroSplitItem {
  key: string;
  label: string;
  /** what is sold, for the sentence: "прясно мляко" */
  what: string;
  /** cents of 1 € of the median shelf price that pay for the raw product, 1–99 */
  cents: number;
  /** what the producer sells: "суровото мляко" */
  producer: string;
}

const FARM = "#166534";
const REST = "#d5dcd8";

export function EuroSplit({ items }: { items: EuroSplitItem[] }) {
  const [key, setKey] = useState(items[0]!.key);
  const it = items.find((i) => i.key === key) ?? items[0]!;
  const rest = 100 - it.cents;

  return (
    <div className="space-y-4">
      <Pills label="Продукт" options={items.map((i) => ({ value: i.key, label: i.label }))} value={key} onChange={setKey} />

      <p className="text-lg" aria-live="polite">
        От всяко <strong>1 €</strong>, което давате за {it.what}, около <strong className="tabular text-primary">{it.cents} цента</strong>{" "}
        стигат до производителя за {it.producer}. Останалите <strong className="tabular">{rest} цента</strong> отиват за преработка,
        опаковка, транспорт, магазина и ДДС.
      </p>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          role="img"
          aria-label={`100 монети по 1 цент: ${it.cents} за производителя, ${rest} за всичко останало`}
          className="grid w-full max-w-[19rem] grid-cols-10 gap-1"
        >
          {Array.from({ length: 100 }, (_, i) => (
            <span
              key={i}
              className="aspect-square rounded-full"
              style={i < it.cents ? { background: FARM } : { background: REST, boxShadow: "inset 0 0 0 1px #8b9690" }}
            />
          ))}
        </div>
        <ul className="space-y-2">
          <li className="flex items-center gap-2">
            <span className="size-4 shrink-0 rounded-full" style={{ background: FARM }} aria-hidden="true" />
            <span>
              <strong className="tabular">{it.cents} ¢</strong> производителят
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-4 shrink-0 rounded-full" style={{ background: REST, boxShadow: "inset 0 0 0 1px #8b9690" }} aria-hidden="true" />
            <span>
              <strong className="tabular">{rest} ¢</strong> преработка, транспорт, магазин, ДДС
            </span>
          </li>
        </ul>
      </div>
      <p className="text-sm text-muted">
        Приблизително: изкупната цена на суровината (Европейска комисия) спрямо средната цена на рафта в България (КЗП).
      </p>
    </div>
  );
}
