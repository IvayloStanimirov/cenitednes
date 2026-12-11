// Fruit & vegetables along the supply chain (EC agri-food portal): the price per kg at each step that a
// country reports, newest month per value. Only values from the last MAX_AGE_MONTHS are shown.
import { BG, latest, monthShort, newestMonth } from "@/lib/eu";
import { formatPrice } from "@/lib/format";
import type { EuSupplyItem } from "@/lib/types";

export function SupplyChainTable({ item, countries }: { item: EuSupplyItem; countries: { code: string; name: string }[] }) {
  const refs = item.stages.map((s) => newestMonth(s.series));
  const ref = refs.filter(Boolean).sort().pop() ?? null;
  const cols = countries.filter((c) => item.stages.some((s) => latest(s.series[c.code], ref)));
  const stages = item.stages.filter((s) => cols.some((c) => latest(s.series[c.code], ref)));
  if (!stages.length || !cols.length) return null;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line" role="region" aria-label={`${item.name}: цени по веригата на доставки`} tabIndex={0}>
      <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
        <caption className="px-3 pt-3 pb-1 text-left">
          <span className="text-lg font-bold">{item.name}</span>
          <span className="block text-xs text-muted">€ за кг, последен наличен месец (в скоби, ако е по-стар)</span>
        </caption>
        <thead>
          <tr className="border-b-2 border-ink/70">
            <th scope="col" className="px-3 py-1.5">Етап</th>
            {cols.map((c) => (
              <th key={c.code} scope="col" className={`px-3 py-1.5 text-right ${c.code === BG ? "bg-best text-primary" : ""}`}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stages.map((s) => (
            <tr key={s.stage} className="border-b border-line">
              <th scope="row" className="px-3 py-1.5 font-normal">{s.name}</th>
              {cols.map((c) => {
                const l = latest(s.series[c.code], ref);
                return (
                  <td key={c.code} className={`tabular px-3 py-1.5 text-right ${c.code === BG ? "bg-best font-semibold" : ""}`}>
                    {l ? (
                      <>
                        {formatPrice(l.value)}
                        {ref && l.month !== ref && <span className="block text-xs font-normal text-muted">({monthShort(l.month)})</span>}
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
