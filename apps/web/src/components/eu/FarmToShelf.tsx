// „От фермата до рафта“: the producer price of a raw product (EC agri-food portal) next to our national
// lowest and median shelf price of the matching group (KZP data), in the shelf unit. Bars use a validated
// ordinal green ramp (#74b88d → #2f8f58 → #14532d: monotone lightness, light end 2.34:1) and every bar
// carries its value as text, so colour is never needed to read it.
import Link from "next/link";
import { BG, changeSince, formatPct, latest, monthLong, monthShort, newestMonth, shiftMonth } from "@/lib/eu";
import { formatPrice } from "@/lib/format";
import type { EuFarmItem, IndexGroup } from "@/lib/types";

/** How one producer price becomes a cost per shelf unit of a tracked group. */
export interface FarmShelfLink {
  farm: string;
  group: string;
  /** producer EUR/kg × factor = producer cost of one shelf unit */
  factor: number;
  /** what one shelf unit is, e.g. "1 л мляко" */
  unit: string;
  /** what the producer-side number means */
  explain: string;
  /** short name for a choice button: "Мляко" */
  short: string;
  /** the shelf product in a sentence: "прясно мляко" */
  what: string;
  /** what the producer sells, in a sentence: "суровото мляко" */
  producer: string;
}

export const FARM_SHELF: FarmShelfLink[] = [
  { farm: "raw-milk", group: "prasno-mlyako", factor: 1.03, unit: "1 л прясно мляко", explain: "1 л сурово мляко от фермата", short: "Мляко", what: "прясно мляко", producer: "суровото мляко" },
  { farm: "eggs", group: "yaytsa-m", factor: 0.058, unit: "1 яйце (M)", explain: "1 яйце (58 г) от фермата", short: "Яйца", what: "яйца", producer: "яйцата" },
  { farm: "broiler", group: "tsyalo-pile", factor: 1, unit: "1 кг цяло пиле", explain: "1 кг пиле от кланицата", short: "Пиле", what: "цяло пиле", producer: "пилето от кланицата" },
  { farm: "pig", group: "svinska-pleshka", factor: 1, unit: "1 кг свинска плешка", explain: "1 кг свински труп от кланицата", short: "Свинско", what: "свинска плешка", producer: "свинското от кланицата" },
  { farm: "wheat", group: "brashno-tip-500", factor: 1 / 0.75, unit: "1 кг брашно", explain: "пшеницата за 1 кг брашно (≈ 1,33 кг)", short: "Брашно", what: "брашно", producer: "пшеницата" },
  { farm: "crude-sunflower-oil", group: "olio", factor: 0.92, unit: "1 л олио", explain: "1 л сурово слънчогледово масло", short: "Олио", what: "олио", producer: "суровото слънчогледово масло" },
];

/** Producer cost of one shelf unit in Bulgaria, from the newest month (null when Bulgaria has no recent value). */
export function farmCost(link: FarmShelfLink, farm: EuFarmItem): { month: string; value: number } | null {
  const bg = latest(farm.series[BG], newestMonth(farm.series));
  return bg ? { month: bg.month, value: bg.value * link.factor } : null;
}

const RAMP = ["#74b88d", "#2f8f58", "#14532d"];

function Bar({ label, value, max, color, strong }: { label: string; value: number; max: number; color: string; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,38%)_1fr] items-center gap-2">
      <span className={`text-sm leading-tight ${strong ? "font-semibold" : ""}`}>{label}</span>
      <span className="flex items-center gap-2">
        <span className="h-5 rounded-r-md" style={{ width: `${Math.max(2, (value / max) * 82)}%`, background: color }} aria-hidden="true" />
        <span className="tabular text-sm font-bold whitespace-nowrap">{formatPrice(value)}</span>
      </span>
    </div>
  );
}

export function FarmToShelfCard({
  link,
  farm,
  group,
  countryNames,
}: {
  link: FarmShelfLink;
  farm: EuFarmItem;
  group: IndexGroup | undefined;
  countryNames: Record<string, string>;
}) {
  const ref = newestMonth(farm.series);
  const bg = latest(farm.series[BG], ref);
  const cost = farmCost(link, farm);
  if (!bg || !cost) return null;
  const farmValue = cost.value;
  const shelfMin = group?.national?.min_unit_price ?? null;
  const shelfMed = group?.national?.median_unit_price ?? null;
  const max = Math.max(farmValue, shelfMin ?? 0, shelfMed ?? 0);
  const yoy = changeSince(farm.series[BG], shiftMonth(bg.month, -12));
  const share = shelfMed ? (farmValue / shelfMed) * 100 : null;
  const others = Object.entries(farm.series)
    .map(([code, pts]) => ({ code, l: latest(pts, ref) }))
    .filter((r): r is { code: string; l: { month: string; value: number } } => r.l !== null)
    .sort((a, b) => a.l.value - b.l.value);

  return (
    <article id={`farm-${farm.key}`} className="flex flex-col gap-4 rounded-2xl border border-line p-4 shadow-sm sm:p-5">
      <div>
        <h3 className="text-lg font-bold">
          {group ? (
            <Link href={`/product/${group.slug}`} className="text-ink underline hover:text-primary">
              {group.name}
            </Link>
          ) : (
            farm.name
          )}
        </h3>
        <p className="text-sm text-muted">
          {farm.name} — {farm.stage}, {monthLong(bg.month)}
          {yoy !== null && <> · за година {formatPct(yoy)}</>}
        </p>
      </div>

      <div className="space-y-2" role="group" aria-label={`${link.unit}: от фермата до рафта`}>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Цена за {link.unit}</p>
        <Bar label={link.explain} value={farmValue} max={max} color={RAMP[0]!} />
        {shelfMin !== null && <Bar label="Най-евтино в магазина" value={shelfMin} max={max} color={RAMP[1]!} />}
        {shelfMed !== null && <Bar label="Средно в магазина" value={shelfMed} max={max} color={RAMP[2]!} strong />}
      </div>

      {share !== null && (
        <p className="rounded-xl bg-best px-3 py-2 text-sm">
          Суровината е около <strong className="tabular">{Math.round(share)} %</strong> от средната цена на рафта. Останалото е
          преработка, опаковка, транспорт, търговия и ДДС.
        </p>
      )}
      {farm.note && <p className="text-xs text-muted">{farm.note}</p>}

      <details className="mt-auto">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline">
          Същата цена в други държави
        </summary>
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{farm.name}, € за кг</caption>
          <tbody>
            {others.map(({ code, l }) => (
              <tr key={code} className={`border-b border-line ${code === BG ? "bg-best font-semibold" : ""}`}>
                <th scope="row" className="py-1 pr-2 font-[inherit]">
                  {countryNames[code] ?? code}
                  {l.month !== bg.month && <span className="ml-1 text-xs font-normal text-muted">({monthShort(l.month)})</span>}
                </th>
                <td className="tabular py-1 text-right">{formatPrice(l.value)} / кг</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </article>
  );
}
