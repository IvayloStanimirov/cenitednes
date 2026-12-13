// Product page: the same product type in Croatia, Serbia and Romania, next to the same chains in Bulgaria. Bars
// carry their value and country as text; colour (Bulgaria green #166534, Croatia blue #257de0, Serbia magenta
// #c0399a, Romania orange #d9730d; validated set, worst CVD ΔE 13.2) only repeats it. Every foreign price links to the chain's official price list.
import Link from "next/link";
import {
  COUNTRY_COLOR,
  abroadOffer,
  bgChainBest,
  countries,
  currencyName,
  inCountry,
  isNational,
  placeOf,
  sameChainCompare,
  sharedChainsOf,
  signedPct,
} from "@/lib/europe";
import { formatDate, formatPrice, formatUnitPrice } from "@/lib/format";
import type { EuropeFile, GroupFile, IndexGroup } from "@/lib/types";

export const BG_COLOR = "#166534";
export const HR_COLOR = COUNTRY_COLOR.HR!;

interface Row {
  key: string;
  label: string;
  /** "BG" or the foreign country code */
  flag: string;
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
  const list = countries(europe).filter((c) => c.groups[meta.slug]);
  if (list.length === 0) return null;
  const n = list.map((c) => c.name);
  const names = n.length > 1 ? `${n.slice(0, -1).join(", ")} и ${n[n.length - 1]}` : n[0];
  // chains in a stable order: the ones present in several countries first
  const chains: { chain: string; name: string }[] = [];
  for (const c of list) for (const x of c.chains) if (!chains.some((y) => y.chain === x.chain)) chains.push({ chain: x.chain, name: x.name });
  const rows: Row[] = [];
  for (const { chain: ch, name } of chains) {
    const b = bgChainBest(group, ch);
    if (b) {
      rows.push({
        key: `bg-${ch}`,
        label: `${name} · България`,
        flag: "BG",
        value: b.chain.min_unit_price,
        detail: `${b.offer.name} — ${formatPrice(b.offer.price)}${b.offer.qty_label ? ` за ${b.offer.qty_label}` : ""}`,
        promo: b.offer.promo,
      });
    }
    for (const c of list) {
      const a = abroadOffer(c, meta.slug, ch);
      const file = c.chains.find((x) => x.chain === ch);
      if (a) {
        rows.push({
          key: `${c.code}-${ch}`,
          label: `${name} · ${c.name}`,
          flag: c.code,
          value: a.unit_price,
          detail: `${a.name} — ${formatPrice(a.price)} за ${qtyText(a.qty, meta.unit)}`,
          promo: a.promo,
          href: file?.url,
          hrefLabel: `официален ценоразпис ${formatDate(file?.date)}`,
        });
      }
    }
  }
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.value));
  const cmps = list.map((c) => ({ c, cmp: sameChainCompare(group, c, meta.slug) })).filter((x) => x.cmp);
  const notes = list.filter((c) => c.groups[meta.slug]?.note);
  const national = list.filter(isNational).map((c) => c.name);
  const converted = [...new Set(list.flatMap((c) => (c.currency ? [currencyName(c.currency.code)] : [])))];
  const chainName = (c: (typeof list)[number], ch: string) => c.chains.find((x) => x.chain === ch)?.name ?? ch;

  return (
    <section aria-labelledby="abroad" className="space-y-4 rounded-2xl border border-line p-4 sm:p-5">
      <div>
        <h2 id="abroad" className="text-xl font-bold">
          Същият продукт в {names}
        </h2>
        <p className="mt-1 text-sm text-muted">
          Най-ниска цена за 1 {meta.unit_label} във всяка верига: в България — от всички ѝ магазини (КЗП), в чужбина — официалният
          ценоразпис на един магазин в столицата
          {national.length > 0 && ` (${inCountry({ name: national.join(" и ") })} — националните цени на веригата)`}
          {converted.length > 0 && `; цените в ${converted.join(" и ")} са превърнати в евро`}.
          {notes.map((c) => (
            <span key={c.code}>
              {" "}
              {inCountry(c).replace(/^в/, "В")} сравняваме с: {c.groups[meta.slug]?.note}.
            </span>
          ))}
        </p>
      </div>
      {cmps.map(({ c, cmp }) => (
        <p key={c.code} className="rounded-xl bg-bg2 p-3">
          В {sharedChainsOf(c).map((ch) => chainName(c, ch)).join(" и ")} {meta.name.toLowerCase()} е{" "}
          <strong>
            {cmp!.diff > 0.02
              ? `по-евтино в България (${c.name} ${signedPct(cmp!.diff)})`
              : cmp!.diff < -0.02
                ? `по-евтино ${inCountry(c)} (${signedPct(cmp!.diff)})`
                : "на почти същата цена"}
          </strong>
          : {formatUnitPrice(cmp!.bg, meta.unit_label)} у нас срещу {formatUnitPrice(cmp!.abroad, meta.unit_label)} {placeOf(c)}.
        </p>
      ))}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Легенда">
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: BG_COLOR }} aria-hidden="true" />
          България
        </li>
        {list.map((c) => (
          <li key={c.code} className="flex items-center gap-2">
            <span className="inline-block size-3 rounded-sm" style={{ background: COUNTRY_COLOR[c.code] ?? HR_COLOR }} aria-hidden="true" />
            {c.name}
          </li>
        ))}
      </ul>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.key} className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-3">
            <span className="text-sm font-semibold">{r.label}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span
                  className="h-4 rounded-r-md"
                  style={{ width: `${Math.max(2, (r.value / max) * 70)}%`, background: r.flag === "BG" ? BG_COLOR : (COUNTRY_COLOR[r.flag] ?? HR_COLOR) }}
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
        Всички продукти: България срещу {names} <span aria-hidden="true">&nbsp;→</span>
      </Link>
    </section>
  );
}
