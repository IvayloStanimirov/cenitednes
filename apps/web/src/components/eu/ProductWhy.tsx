// Product page: the official inflation of this product type (Bulgaria vs EU) and, where we have one, the
// producer price of its raw material — with a link to /zashto. Server component, text only.
import Link from "next/link";
import { BG, EU, annualChange, changeSince, farmForGroup, formatPct, hicpForGroup, latest, monthLong, newestMonth } from "@/lib/eu";
import { formatPrice } from "@/lib/format";
import type { EuFile } from "@/lib/types";
import { FARM_SHELF } from "./FarmToShelf";

const SINCE = "2021-01";

export function ProductWhy({ eu, slug }: { eu: EuFile | null; slug: string }) {
  const hicp = hicpForGroup(eu, slug);
  const link = FARM_SHELF.find((l) => l.group === slug);
  const farm = farmForGroup(eu, slug).find((f) => f.key === link?.farm) ?? farmForGroup(eu, slug)[0];
  const bgYear = annualChange(hicp?.series[BG]);
  const euYear = annualChange(hicp?.series[EU]);
  const bgSince = changeSince(hicp?.series[BG], SINCE);
  const ref = farm ? newestMonth(farm.series) : null;
  const farmBg = farm ? latest(farm.series[BG], ref) : null;
  if (!bgYear && !farmBg) return null;
  return (
    <aside aria-labelledby="why-box" className="space-y-3 rounded-2xl border border-line p-4 sm:p-5">
      <h2 id="why-box" className="text-xl font-bold">
        Защо цената е такава?
      </h2>
      <ul className="space-y-2">
        {hicp && bgYear && (
          <li>
            <strong>{hicp.name}</strong> в България: {formatPct(bgYear.pct)} за година ({monthLong(bgYear.month)})
            {euYear && <>, средно в ЕС {formatPct(euYear.pct)}</>}
            {bgSince !== null && <>; от {monthLong(SINCE)} общо {formatPct(bgSince, 0)}</>}.
          </li>
        )}
        {farm && farmBg && (
          <li>
            {farm.name} — {farm.stage}: <strong className="tabular">{formatPrice(farmBg.value)} за кг</strong> ({monthLong(farmBg.month)}).
            {link && <> Това е около {formatPrice(farmBg.value * link.factor)} за {link.unit}.</>}
          </li>
        )}
      </ul>
      <Link href={`/zashto${farm && FARM_SHELF.some((l) => l.farm === farm.key) ? `#farm-${farm.key}` : ""}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline">
        Сравнение с Германия, Испания, Италия, Хърватия и Румъния <span aria-hidden="true">&nbsp;→</span>
      </Link>
    </aside>
  );
}
