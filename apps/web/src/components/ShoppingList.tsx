"use client";

// /spisak: the visitor's own list priced in the selected city. Every product is priced for the SAME quantity in
// every chain — the size of the best-value pack in the city — at each chain's price per kg / l / piece, so the
// totals are comparable and buying each product where it is cheapest is never dearer than any single chain.
// Everything is computed in the browser from site-data/cities/{key}.json.
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatDate, formatPrice, formatUnitPrice, inPrep, plural } from "@/lib/format";
import { placeLabel } from "@/lib/selectors";
import type { ChainBest, PlaceSummary } from "@/lib/types";
import { CitySelect, useCity, useCityData } from "./city";
import { ListIcon, useShoppingList } from "./list";
import { LoadNotice } from "./LoadNotice";
import { ProductSearch } from "./ProductSearch";

export interface ListGroup {
  slug: string;
  name: string;
  description: string;
  category: string;
  unit_label: string;
  image: string | null;
}

interface Line {
  g: ListGroup;
  best: ChainBest | null;
  fresh: ChainBest[];
}

interface ChainTotal {
  chain: string;
  total: number;
  items: number;
}

function price(summary: PlaceSummary | null, groups: ListGroup[]) {
  const lines: Line[] = groups.map((g) => {
    const fresh = summary?.groups[g.slug]?.chains.filter((c) => !c.stale) ?? [];
    return { g, fresh, best: fresh[0] ?? null };
  });
  const priced = lines.filter((l) => l.best && l.best.offer.unit_price > 0);
  const mix = priced.reduce((s, l) => s + l.best!.offer.price, 0);
  const acc = new Map<string, ChainTotal>();
  for (const l of priced) {
    // quantity of the best-value pack, in the group's unit (kg, l or pieces)
    const qty = l.best!.offer.price / l.best!.offer.unit_price;
    for (const c of l.fresh) {
      const t = acc.get(c.chain) ?? { chain: c.chain, total: 0, items: 0 };
      t.total += c.offer.unit_price * qty;
      t.items++;
      acc.set(c.chain, t);
    }
  }
  const n = priced.length;
  const chains = [...acc.values()].sort((a, b) => (b.items === n ? 1 : 0) - (a.items === n ? 1 : 0) || b.items - a.items || a.total - b.total);
  return { lines, n, mix, chains, complete: chains.filter((c) => c.items === n) };
}

export function ShoppingList({
  groups,
  chainNames,
  dataDate,
  starter,
  popular,
}: {
  groups: ListGroup[];
  chainNames: Record<string, string>;
  dataDate: string;
  /** a ready-made list to start from (the consumer basket) */
  starter: { name: string; groups: string[] } | null;
  popular: string[];
}) {
  const { list, add, remove, toggle, clear } = useShoppingList();
  const { cityKey, cities, cityName } = useCity();
  // always fetched: the static HTML has no list (it lives in this browser only)
  const { key, data: summary, status } = useCityData<PlaceSummary | null>("", null, (s) => s);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const bySlug = useMemo(() => new Map(groups.map((g) => [g.slug, g])), [groups]);
  const chosen = useMemo(() => list.map((s) => bySlug.get(s)).filter((g): g is ListGroup => !!g), [list, bySlug]);
  const ready = summary !== null && key === cityKey;
  const result = useMemo(() => price(ready ? summary : null, chosen), [ready, summary, chosen]);
  const place = placeLabel(cityKey, cities.find((c) => c.k === cityKey)?.n ?? cityKey);
  const where = `${inPrep(place)} ${place}`;
  const nameOf = (c: string) => chainNames[c] ?? c;
  const popularGroups = popular.map((s) => bySlug.get(s)).filter((g): g is ListGroup => !!g);

  const best = result.complete[0] ?? null;
  const fullest = result.chains[0] ?? null;
  const saving = best ? best.total - result.mix : 0;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
          <span className="grid size-11 place-items-center rounded-2xl bg-best text-primary">
            <ListIcon />
          </span>
          Моят списък
        </h1>
        <p className="max-w-2xl text-lg text-muted">
          Отбележете какво купувате и вижте в коя верига ще платите най-малко. Списъкът се пази само в този браузър.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-soft px-4 py-3">
          <CitySelect id="city-list" variant="inline" label="Цени в:" />
          <p className="text-sm text-muted">
            Данни към <time dateTime={dataDate} className="font-semibold text-ink">{formatDate(dataDate)}</time>
          </p>
        </div>
        <LoadNotice status={status} cityName={cityName} />
      </div>

      {!mounted ? (
        <div aria-hidden="true" className="h-48 animate-pulse rounded-3xl bg-soft" />
      ) : chosen.length === 0 ? (
        <section aria-labelledby="empty-heading" className="rounded-3xl border-2 border-dashed border-line px-5 py-10 text-center">
          <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-best text-primary">
            <ListIcon className="size-7" />
          </span>
          <h2 id="empty-heading" className="text-xl font-bold">
            Списъкът е празен
          </h2>
          <p className="mx-auto mt-1 max-w-md text-muted">
            Добавете продукти с бутона <span className="font-semibold text-primary">+</span> на всяка карта или с търсачката по-долу.
          </p>
          {starter && (
            <button
              type="button"
              onClick={() => add(...starter.groups.filter((s) => bySlug.has(s)))}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-white shadow-card hover:bg-accent"
            >
              Започни с „{starter.name}“
              <span className="font-normal text-white/80">({plural(starter.groups.length, "продукт", "продукта")})</span>
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section aria-labelledby="items-heading" aria-busy={!ready} className="order-2 lg:order-1">
            <div className="mb-3 flex items-end justify-between gap-3">
              <h2 id="items-heading" className="text-xl font-bold">
                {plural(chosen.length, "продукт", "продукта")}
              </h2>
              <button type="button" onClick={clear} className="min-h-10 rounded-full px-3 text-sm font-medium text-muted underline hover:text-up">
                Изчисти списъка
              </button>
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-bg shadow-card">
              {result.lines.map(({ g, best: b }) => (
                <li key={g.slug} className="flex items-center gap-3 px-3 py-3 sm:px-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-soft">
                    {g.image && <Image src={g.image} alt="" width={32} height={32} className="size-8" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/product/${g.slug}`} className="font-semibold text-ink no-underline hover:text-primary hover:underline">
                      {g.name}
                    </Link>
                    <p className="truncate text-sm text-muted">
                      {!ready ? (
                        "…"
                      ) : b ? (
                        <>
                          {b.offer.qty_label} · най-евтино в <span className="font-semibold text-ink">{nameOf(b.chain)}</span>
                        </>
                      ) : (
                        `няма актуални цени ${where}`
                      )}
                    </p>
                  </div>
                  {ready && b && (
                    <p className="tabular shrink-0 text-right">
                      <span className="block font-bold text-primary">{formatPrice(b.offer.price)}</span>
                      <span className="block text-xs text-muted">{formatUnitPrice(b.offer.unit_price, g.unit_label)}</span>
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(g.slug)}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-[#fef2f2] hover:text-up"
                  >
                    <span className="sr-only">Премахни {g.name}</span>
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Сравняваме едно и също количество от всеки продукт (колкото е най-изгодната опаковка в града) по цената за кг, л
              или брой във всяка верига, по данните на КЗП. Цените в магазина може да се различават.
            </p>
          </section>

          <aside aria-label={`Къде е най-евтино ${where}`} aria-busy={!ready} className="order-1 space-y-3 lg:sticky lg:top-20 lg:order-2">
            <div className="rounded-3xl bg-gradient-to-br from-primary to-accent p-5 text-white shadow-lift">
              {!ready ? (
                <p className="py-6 text-white/85">Изчисляване {where}…</p>
              ) : result.n === 0 ? (
                <p className="py-2">Няма актуални цени за тези продукти {where}.</p>
              ) : best ? (
                <>
                  <p className="text-sm font-semibold text-white/85">Най-евтино на едно място {where}</p>
                  <p className="mt-1 text-2xl font-extrabold">{nameOf(best.chain)}</p>
                  <p className="tabular text-4xl leading-tight font-extrabold">{formatPrice(best.total)}</p>
                  <p className="text-sm text-white/85">
                    {result.n === chosen.length
                      ? `за всички ${plural(result.n, "продукт", "продукта")}`
                      : `за ${result.n} от ${chosen.length} продукта (за останалите няма цени ${where})`}
                  </p>
                </>
              ) : (
                fullest && (
                  <>
                    <p className="text-sm font-semibold text-white/85">Никоя верига {where} няма всичките {result.n} продукта</p>
                    <p className="mt-1 text-2xl font-extrabold">{nameOf(fullest.chain)}</p>
                    <p className="tabular text-4xl leading-tight font-extrabold">{formatPrice(fullest.total)}</p>
                    <p className="text-sm text-white/85">
                      за {fullest.items} от {result.n} продукта
                    </p>
                  </>
                )
              )}
              {ready && result.n > 0 && (
                <div className="mt-4 border-t border-white/20 pt-3 text-sm">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="text-white/85">От няколко вериги</span>
                    <span className="tabular text-lg font-bold">{formatPrice(result.mix)}</span>
                  </p>
                  {best && saving >= 0.01 && (
                    <p className="text-white/85">
                      спестявате още <span className="tabular font-semibold text-white">{formatPrice(saving)}</span>, ако пазарувате
                      всеки продукт там, където е най-евтин
                    </p>
                  )}
                </div>
              )}
            </div>

            {ready && result.chains.length > 1 && (
              <div className="rounded-2xl border border-line bg-bg p-4 shadow-card">
                <h2 className="mb-2 font-bold">Целият списък по вериги</h2>
                <ol className="space-y-1 text-sm">
                  {result.chains.slice(0, 8).map((c, i) => {
                    const complete = c.items === result.n;
                    const diff = best && complete ? c.total - best.total : 0;
                    return (
                      <li key={c.chain} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${i === 0 ? "bg-best" : ""}`}>
                        <span className="tabular w-5 text-muted">{i + 1}.</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{nameOf(c.chain)}</span>
                        {complete ? (
                          diff >= 0.01 && <span className="tabular text-xs text-muted">+{formatPrice(diff)}</span>
                        ) : (
                          <span className="text-xs text-muted">
                            {c.items} от {result.n}
                          </span>
                        )}
                        <span className="tabular w-16 text-right font-semibold">{formatPrice(c.total)}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </aside>
        </div>
      )}

      <section aria-labelledby="add-heading" className="space-y-4 rounded-3xl bg-soft p-4 sm:p-6">
        <h2 id="add-heading" className="text-xl font-bold">
          Добави продукти
        </h2>
        <ProductSearch groups={groups} onPick={(slug) => add(slug)} label="Търси продукт" placeholder="напр. кашкавал, ориз, кафе…" />
        {popularGroups.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Бързо добавяне">
            {popularGroups.map((g) => {
              const on = mounted && list.includes(g.slug);
              return (
                <li key={g.slug}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(g.slug)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-4 pl-1.5 text-sm font-semibold transition ${
                      on ? "bg-primary text-white" : "border border-line bg-bg text-ink shadow-card hover:border-primary hover:text-primary"
                    }`}
                  >
                    <span className={`grid size-8 place-items-center rounded-full ${on ? "bg-white/20" : "bg-soft"}`}>
                      {g.image && <Image src={g.image} alt="" width={22} height={22} className="size-5.5" />}
                    </span>
                    {g.name}
                    <span aria-hidden="true">{on ? "✓" : "+"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
