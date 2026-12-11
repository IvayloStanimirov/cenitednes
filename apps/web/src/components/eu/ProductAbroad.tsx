// Product page: the same product type in Croatia, next to the same chains in Bulgaria. Bars carry their
// value and country as text; colour (Bulgaria green #166534, Croatia blue #257de0, a validated pair) only
// repeats it. Every Croatian price links to the chain's official price list of that day.
import Link from "next/link";
import { abroadOffer, bgChainBest, country, sameChainCompare, signedPct } from "@/lib/europe";
import { formatDate, formatPrice, formatUnitPrice } from "@/lib/format";
import type { EuropeFile, GroupFile, IndexGroup } from "@/lib/types";

export const BG_COLOR = "#166534";
export const HR_COLOR = "#257de0";

interface Row {
  key: string;
  label: string;
  flag: "BG" | "HR";
  value: number;
  detail: string;
  promo: boolean;
  href?: string;
  hrefLabel?: string;
}

function qtyText(qty: number, unit: string): string {
  if (unit === "pc") return `${qty} бр.`;
  if (qty < 1) return `${Math.round(qty * 1000)} ${unit === "l" ? "мл" : "г"}`;
  return `${String(qty).replace(".", ",")} ${unit === "l" ? "л" : "кг"}`;
}

export function ProductAbroad({ europe, group, meta }: { europe: EuropeFile | null; group: GroupFile | null; meta: IndexGroup }) {
  const hr = country(europe, "HR");
  const hg = hr?.groups[meta.slug];
  if (!hr || !hg) return null;
  const chainName = Object.fromEntries(hr.chains.map((c) => [c.chain, c]));
  const rows: Row[] = [];
  for (const ch of ["lidl", "kaufland", "konzum"]) {
    const b = bgChainBest(group, ch);
    if (b) {
      rows.push({
        key: `bg-${ch}`,
        label: `${chainName[ch]?.name ?? ch} · България`,
        flag: "BG",
        value: b.chain.min_unit_price,
        detail: `${b.offer.name} — ${formatPrice(b.offer.price)}${b.offer.qty_label ? ` за ${b.offer.qty_label}` : ""}`,
        promo: b.offer.promo,
      });
    }
    const a = abroadOffer(hr, meta.slug, ch);
    if (a) {
      rows.push({
        key: `hr-${ch}`,
        label: `${chainName[ch]?.name ?? ch} · Хърватия`,
        flag: "HR",
        value: a.unit_price,
        detail: `${a.name} — ${formatPrice(a.price)} за ${qtyText(a.qty, meta.unit)}`,
        promo: a.promo,
        href: chainName[ch]?.url,
        hrefLabel: `официален ценоразпис ${formatDate(chainName[ch]?.date)}`,
      });
    }
  }
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.value));
  const cmp = sameChainCompare(group, hr, meta.slug);

  return (
    <section aria-labelledby="abroad" className="space-y-4 rounded-2xl border border-line p-4 sm:p-5">
      <div>
        <h2 id="abroad" className="text-xl font-bold">
          Същият продукт в Хърватия
        </h2>
        <p className="mt-1 text-sm text-muted">
          Най-ниска цена за 1 {meta.unit_label} във всяка верига: в България — от всички ѝ магазини (КЗП), в Хърватия — магазин в{" "}
          {hr.city} (официален ценоразпис).{hg.note && <> В Хърватия сравняваме с: {hg.note}.</>}
        </p>
      </div>
      {cmp && (
        <p className="rounded-xl bg-bg2 p-3">
          В Lidl и Kaufland {meta.name.toLowerCase()} е{" "}
          <strong>{cmp.diff > 0.02 ? `по-евтино в България (Хърватия ${signedPct(cmp.diff)})` : cmp.diff < -0.02 ? `по-евтино в Хърватия (${signedPct(cmp.diff)})` : "на почти същата цена"}</strong>
          : {formatUnitPrice(cmp.bg, meta.unit_label)} у нас срещу {formatUnitPrice(cmp.abroad, meta.unit_label)} в {hr.city}.
        </p>
      )}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Легенда">
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: BG_COLOR }} aria-hidden="true" />
          България
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: HR_COLOR }} aria-hidden="true" />
          Хърватия
        </li>
      </ul>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.key} className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-3">
            <span className="text-sm font-semibold">{r.label}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span
                  className="h-4 rounded-r-md"
                  style={{ width: `${Math.max(2, (r.value / max) * 70)}%`, background: r.flag === "BG" ? BG_COLOR : HR_COLOR }}
                  aria-hidden="true"
                />
                <span className="tabular text-sm font-bold whitespace-nowrap">
                  {formatUnitPrice(r.value, meta.unit_label)}
                  {r.promo && <span className="ml-1 rounded bg-best px-1 text-xs font-semibold text-primary">промо</span>}
                </span>
              </span>
              <span className="block text-xs break-words text-muted">
                {r.detail}
                {r.href && (
                  <>
                    {" · "}
                    <a href={r.href} target="_blank" rel="noopener noreferrer" className="underline">
                      {r.hrefLabel} ↗
                    </a>
                  </>
                )}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/evropa" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
        Всички продукти: България срещу Хърватия <span aria-hidden="true">&nbsp;→</span>
      </Link>
    </section>
  );
}
