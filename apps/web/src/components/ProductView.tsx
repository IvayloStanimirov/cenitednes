"use client";

// Product group page body: summary, per-chain table and price history for the selected city.
// The static HTML contains the default city; other cities are fetched from
// {dataBase}/groups/{slug}.json and {dataBase}/history/{slug}/{ekatte|national}.json on demand
// (only the selected area; the national history is fetched by the chart when its toggle is used).
import { useEffect, useState } from "react";
import { NATIONAL_KEY } from "@/lib/config";
import { bestFreshUnit, buildPlaceView, chartChains, historyPath, type PlaceView } from "@/lib/product";
import { chainsText, formatDate, formatPrice, formatUnitPrice, inPrep, offersText, percentAbove, rangeText, storesText } from "@/lib/format";
import { placeLabel } from "@/lib/selectors";
import type { ChainEntity, ChainPrices, GroupFile, HistoryFile, Offer } from "@/lib/types";
import { CitySelect, useCity, type LoadStatus } from "./city";
import { LoadNotice } from "./LoadNotice";
import { getJson } from "./fetch-cache";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { Badge, StaleBadge } from "./ui";
import { KzpLink } from "./ProductCard";
import { PriceSource } from "./PriceSource";

export interface ProductMeta {
  slug: string;
  kzp_category: number;
  name: string;
  unit: string;
  unit_label: string;
}

function usePlaceView(slug: string, initial: PlaceView) {
  const { cityKey, dataBase, version } = useCity();
  const [state, setState] = useState<{ view: PlaceView; status: LoadStatus }>({ view: initial, status: "ready" });

  useEffect(() => {
    if (cityKey === initial.key) {
      setState({ view: initial, status: "ready" });
      return;
    }
    let alive = true;
    setState((s) => ({ ...s, status: "loading" }));
    Promise.all([
      getJson<GroupFile>(`${dataBase}/groups/${slug}.json?v=${version}`),
      // 404 = no history for this area; a failed history fetch must not hide the prices
      getJson<HistoryFile>(`${dataBase}/${historyPath(slug, cityKey)}?v=${version}`, { allowMissing: true }).catch(() => null),
    ])
      .then(([g, h]) => alive && setState({ view: buildPlaceView(g, h, cityKey), status: "ready" }))
      .catch(() => alive && setState((s) => ({ ...s, status: "error" })));
    return () => {
      alive = false;
    };
  }, [cityKey, initial, slug, dataBase, version]);
  return state;
}

// ---------- presentation ----------

function PriceCell({ offer }: { offer: Offer }) {
  const showRegular = offer.promo && offer.regular_price > offer.price;
  return (
    <>
      <span className="block whitespace-nowrap font-semibold">{formatPrice(offer.price)}</span>
      {showRegular && (
        <span className="block whitespace-nowrap text-sm text-muted">
          <span className="sr-only">Редовна цена: </span>
          <s>{formatPrice(offer.regular_price)}</s>
        </span>
      )}
      {offer.promo && (
        <span className="mt-1 block">
          <Badge tone="promo">Промоция</Badge>
        </span>
      )}
    </>
  );
}

/** The same article reported by several legal entities of one chain is shown once, with its stores added up. */
export function mergeOffers(offers: Offer[]): Offer[] {
  const out: Offer[] = [];
  for (const o of offers) {
    const same = out.find(
      (x) => x.code === o.code && x.name === o.name && x.price === o.price && x.regular_price === o.regular_price,
    );
    if (same) {
      same.stores += o.stores;
      same.price_min = Math.min(same.price_min, o.price_min);
      same.price_max = Math.max(same.price_max, o.price_max);
    } else out.push({ ...o });
  }
  return out;
}

function OffersList({ chain, offers, unitLabel }: { chain: string; offers: Offer[]; unitLabel: string }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Най-евтините артикули в {chain}</p>
      <ol className="space-y-2 rounded-xl border border-line bg-bg p-3 text-sm">
        {offers.map((o, i) => (
          <li key={`${o.code}-${i}`} className="flex gap-3">
            <span aria-hidden="true" className="tabular w-4 shrink-0 text-muted">{i + 1}.</span>
            <span className="min-w-0">
              <span className="block text-ink">{o.name}</span>
              <span className="tabular block text-muted">
                {formatPrice(o.price)}
                {o.promo && o.regular_price > o.price && (
                  <>
                    {" "}
                    (промоция, редовна <s>{formatPrice(o.regular_price)}</s>)
                  </>
                )}{" "}
                · {formatUnitPrice(o.unit_price, unitLabel)} · {o.qty_label} · {rangeText(o.price_min, o.price_max, o.stores)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

interface SourceContext {
  entities: Record<string, ChainEntity[]>;
  buildDate: string;
  kzpCategory: number;
  placeKey: string;
  cityName: (ekatte: string) => string | undefined;
}

/** „+12 %“ against the cheapest fresh chain, coloured by how big the gap is (the text carries the meaning). */
function GapToBest({ unit, best, max, unitLabel }: { unit: number; best: number | null; max: number | null; unitLabel: string }) {
  if (best === null) return null;
  const pct = percentAbove(unit, best);
  const p = best > 0 ? ((unit - best) / best) * 100 : 0;
  const tone = p < 10 ? "text-muted" : p < 30 ? "text-amber-700" : "text-up";
  const bar = max && max > best ? Math.max(4, Math.min(100, ((unit - best) / (max - best)) * 100)) : 0;
  return (
    <span className="mt-1 flex items-center justify-end gap-2">
      {max && max > best && (
        <span aria-hidden="true" className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-soft sm:block">
          <span className={`block h-full rounded-full ${p < 10 ? "bg-accent/50" : p < 30 ? "bg-amber-500" : "bg-up"}`} style={{ width: `${bar}%` }} />
        </span>
      )}
      <span className={`text-xs font-semibold whitespace-nowrap ${tone}`}>
        {pct ? (
          <>
            {pct}
            <span className="sr-only"> спрямо най-ниската цена за {unitLabel}</span>
          </>
        ) : (
          "като най-ниската"
        )}
      </span>
    </span>
  );
}

function ChainRow({
  c,
  isBest,
  name,
  unitLabel,
  bestUnit,
  maxUnit,
  src,
}: {
  c: ChainPrices;
  isBest: boolean;
  name: string;
  unitLabel: string;
  bestUnit: number | null;
  maxUnit: number | null;
  src: SourceContext;
}) {
  const offers = mergeOffers(c.offers);
  const o = offers[0];
  if (!o) return null;
  const more = offers.length - 1;
  const article = (
    <>
      <span className="block break-words">{o.name}</span>
      <span className="block text-sm text-muted">
        {o.qty_label} · {rangeText(o.price_min, o.price_max, o.stores)}
      </span>
      <details className="mt-1">
        <summary className="inline-flex min-h-10 items-center gap-1 rounded text-sm font-medium text-primary underline decoration-primary/30 hover:decoration-primary">
          <svg className="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          {more > 0 ? `Още ${more} ${more === 1 ? "артикул" : "артикула"} и източник` : "Откъде е тази цена?"}
        </summary>
        <div className="mt-1 mb-2 space-y-3">
          {more > 0 && <OffersList chain={name} offers={offers} unitLabel={unitLabel} />}
          <PriceSource
            bare
            chain={c.chain}
            chainName={name}
            code={o.code}
            stores={o.stores}
            source={o.source}
            entities={src.entities[c.chain] ?? []}
            dataDate={c.data_date}
            buildDate={src.buildDate}
            kzpCategory={src.kzpCategory}
            placeKey={src.placeKey}
            cityName={src.cityName}
          />
        </div>
      </details>
    </>
  );
  // Phones (< md): two columns — chain + article | unit price + pack price. Wider screens: four columns.
  // The phone-only copies are display:none on wider screens (and vice versa), so they are never read twice.
  return (
    <tr className={`border-b border-line align-top ${isBest ? "best-row bg-best" : ""}`}>
      <th scope="row" className={`py-3 pr-2 pl-3 text-left font-normal md:pr-3 ${isBest ? "border-l-4 border-l-primary" : "border-l-4 border-l-transparent"}`}>
        <span className="block font-semibold">{name}</span>
        <span className="block text-sm text-muted">{storesText(c.stores)}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          {isBest && <Badge tone="best">Най-ниска</Badge>}
          {c.stale && <StaleBadge date={c.data_date} />}
        </span>
        <div className="mt-2 md:hidden">{article}</div>
      </th>
      <td className="hidden py-3 pr-3 md:table-cell">{article}</td>
      <td className="tabular hidden py-3 pr-3 text-right md:table-cell">
        <PriceCell offer={o} />
      </td>
      <td className="tabular py-3 pr-2 text-right md:pr-3">
        <span className={`whitespace-nowrap text-base font-bold md:text-lg ${isBest ? "text-primary" : ""}`}>
          {formatUnitPrice(o.unit_price, unitLabel)}
        </span>
        {!isBest && !c.stale && <GapToBest unit={o.unit_price} best={bestUnit} max={maxUnit} unitLabel={unitLabel} />}
        {/* on phones the separate "Цена" column is hidden; the pack price is shown here instead */}
        <span className="mt-1 block text-sm md:hidden">
          <PriceCell offer={o} />
        </span>
      </td>
    </tr>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 shadow-card ${strong ? "border-primary bg-best" : "border-line bg-bg"}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`tabular text-xl font-bold sm:text-2xl ${strong ? "text-primary" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

export function ProductView({
  meta,
  initial,
  chainNames,
  chainEntities,
  dataDate,
}: {
  meta: ProductMeta;
  initial: PlaceView;
  chainNames: Record<string, string>;
  chainEntities: Record<string, ChainEntity[]>;
  dataDate: string;
}) {
  const { cities, cityName } = useCity();
  const { view, status } = usePlaceView(meta.slug, initial);
  const place = placeLabel(view.key, cities.find((c) => c.k === view.key)?.n ?? view.key);
  const prices = view.prices;
  const s = prices?.summary;
  const ul = meta.unit_label;
  const nameOf = (slug: string) => chainNames[slug] ?? slug;
  // „Най-ниска“ goes only to the cheapest FRESH chain(s); stale rows never get it
  const bestUnit = bestFreshUnit(prices);
  const allStale = !!prices && prices.chains.length > 0 && (s?.chains ?? 0) === 0;
  const staleCount = prices?.chains.filter((c) => c.stale).length ?? 0;
  const bestRows = bestUnit === null ? [] : (prices?.chains ?? []).filter((c) => !c.stale && c.min_unit_price <= bestUnit);
  const bestChains = bestRows.map((c) => c.chain);
  const best = bestRows[0]?.offers[0] ?? null;
  const spread =
    s && s.min_unit_price !== null && s.max_unit_price !== null && s.max_unit_price > 0
      ? Math.round(((s.max_unit_price - s.min_unit_price) / s.max_unit_price) * 100)
      : null;

  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-soft px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <CitySelect id="city-product" variant="inline" label="Цени в:" />
          <p className="text-sm text-muted">
            Данни към <time dateTime={dataDate} className="font-semibold text-ink">{formatDate(dataDate)}</time>
          </p>
        </div>
        <LoadNotice status={status} cityName={cityName} />
      </div>

      {!prices || !s ? (
        <p className="rounded-lg border border-line bg-bg2 p-4">
          Няма данни за тази група {inPrep(place)} {place}. Изберете друго населено място или „Цяла България“.
        </p>
      ) : (
        <>
          <section aria-labelledby="summary-heading" aria-busy={status === "loading"}>
            <h2 id="summary-heading" className="sr-only">
              Обобщение за {place}
            </h2>
            {allStale ? (
              <div className="rounded-lg border-2 border-muted bg-bg2 p-4">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <StaleBadge date={prices.chains[0]!.data_date} />
                  Няма актуални цени {inPrep(place)} {place} към {formatDate(dataDate)}.
                </p>
                <p className="mt-1">
                  Нито една верига не е подала цени за тази група за {formatDate(dataDate)}. По-долу са последните
                  известни цени с датата им — затова не посочваме най-ниска, средна и най-висока цена.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                  {best && (
                    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-accent p-5 text-white shadow-lift sm:p-6">
                      <p className="text-sm font-semibold text-white/85">
                        Най-ниска цена {inPrep(place)} {place}
                      </p>
                      <p className="tabular mt-1 text-4xl leading-none font-extrabold sm:text-5xl">
                        {formatUnitPrice(s.min_unit_price, ul)}
                      </p>
                      <p className="mt-3 text-lg font-bold">
                        {bestChains.map(nameOf).join(", ")}
                      </p>
                      <p className="text-sm text-white/90">
                        {best.name} · {best.qty_label} · <span className="tabular">{formatPrice(best.price)}</span>
                        {best.promo && <span className="ml-1.5 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">промоция</span>}
                      </p>
                    </div>
                  )}
                  <dl className="grid grid-cols-2 gap-3 md:grid-cols-1">
                    {!best && <Stat label={`Най-ниска цена за ${ul}`} value={formatUnitPrice(s.min_unit_price, ul)} strong />}
                    <Stat label={`Медиана за ${ul}`} value={formatUnitPrice(s.median_unit_price, ul)} />
                    <Stat label={`Най-висока цена за ${ul}`} value={formatUnitPrice(s.max_unit_price, ul)} />
                  </dl>
                </div>
                {spread !== null && spread >= 10 && (
                  <p className="mt-3 flex items-start gap-2 rounded-2xl border border-line bg-bg px-4 py-3 text-sm sm:text-base">
                    <span aria-hidden="true" className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-best text-sm font-bold text-primary">
                      %
                    </span>
                    <span>
                      Разликата между най-евтината и най-скъпата верига е <strong className="text-primary">{spread}%</strong>.
                      Струва си да сравните, преди да пазарувате.
                    </span>
                  </p>
                )}
                <p className="mt-2 text-sm text-muted">
                  {chainsText(s.chains)} с данни към {formatDate(dataDate)} · {offersText(s.offers)} в групата
                  {staleCount > 0 && (
                    <>
                      {" "}
                      · {staleCount === 1 ? "1 верига е" : `${staleCount} вериги са`} с по-стари данни и не участва
                      {staleCount === 1 ? "" : "т"} в сравнението
                    </>
                  )}
                </p>
              </>
            )}
          </section>

          <section aria-labelledby="chains-heading" aria-busy={status === "loading"}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4">
              <h2 id="chains-heading" className="text-2xl font-bold tracking-tight">
                Цени по вериги {inPrep(place)} {place}
              </h2>
              <KzpLink
                kzpCategory={meta.kzp_category}
                placeKey={view.key}
                label="Провери тези цени в КЗП"
                context={`${meta.name}, ${place}`}
              />
            </div>
            <p className="mb-3 text-sm text-muted">
              За всяка верига е показан най-евтиният артикул от групата, подредени по цена за {ul}
              {ul.endsWith(".") ? "" : "."}
              {staleCount > 0 && " Веригите с по-стари данни са накрая и не участват в сравнението."}
            </p>
            <div className="overflow-x-auto" role="region" aria-labelledby="chains-heading" tabIndex={0}>
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  {meta.name}: най-евтиният артикул на всяка верига {inPrep(place)} {place}, цена и цена за {ul}{ul.endsWith(".") ? "" : "."} Най-ниската цена е
                  отбелязана с „Най-ниска“.
                </caption>
                <thead>
                  <tr className="border-b-2 border-ink/70 text-sm text-muted">
                    <th scope="col" className="py-2 pr-3 pl-3 font-semibold">
                      Верига<span className="md:hidden"> и артикул</span>
                    </th>
                    <th scope="col" className="hidden py-2 pr-3 font-semibold md:table-cell">
                      Най-евтин артикул
                    </th>
                    <th scope="col" className="hidden py-2 pr-3 text-right font-semibold md:table-cell">
                      Цена
                    </th>
                    <th scope="col" className="py-2 pr-2 text-right font-semibold">
                      Цена за {ul}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {prices.chains.map((c) => (
                    <ChainRow
                      key={c.chain}
                      c={c}
                      isBest={!c.stale && bestUnit !== null && c.min_unit_price <= bestUnit}
                      name={nameOf(c.chain)}
                      unitLabel={ul}
                      bestUnit={bestUnit}
                      maxUnit={s.max_unit_price}
                      src={{
                        entities: chainEntities,
                        buildDate: dataDate,
                        kzpCategory: meta.kzp_category,
                        placeKey: view.key,
                        cityName: (k) => cities.find((x) => x.k === k)?.n,
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <PriceHistoryChart
            key={view.key}
            unitLabel={ul}
            placeName={place}
            isNational={view.key === NATIONAL_KEY}
            history={view.history}
            slug={meta.slug}
            chains={chartChains(prices)}
            chainNames={chainNames}
          />
        </>
      )}
    </div>
  );
}
