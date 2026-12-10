"use client";

// Product group page body: summary, per-chain table and price history for the selected city.
// The static HTML contains the default city; other cities are fetched from
// {dataBase}/groups/{slug}.json and {dataBase}/history/{slug}/{ekatte|national}.json on demand
// (only the selected area; the national history is fetched by the chart when its toggle is used).
import { useEffect, useState } from "react";
import { NATIONAL_KEY } from "@/lib/config";
import { bestFreshUnit, buildPlaceView, chartChains, historyPath, type PlaceView } from "@/lib/product";
import { chainsText, formatDate, formatPrice, formatUnitPrice, inPrep, offersText, rangeText, storesText } from "@/lib/format";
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

function OffersList({ chain, offers, unitLabel }: { chain: string; offers: Offer[]; unitLabel: string }) {
  if (offers.length < 2) return null;
  return (
    <details className="mt-2">
      <summary className="inline-flex min-h-11 items-center gap-1 rounded text-sm font-medium text-primary underline">
        <svg className="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
          <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        {offers.length} най-евтини артикула в {chain}
      </summary>
      <ol className="mt-2 space-y-2 border-l-2 border-line pl-3 text-sm">
        {offers.map((o) => (
          <li key={o.code}>
            <span className="block text-ink">{o.name}</span>
            <span className="tabular block text-muted">
              {formatPrice(o.price)}
              {o.promo && o.regular_price > o.price && (
                <>
                  {" "}
                  (промоция, редовна <s>{formatPrice(o.regular_price)}</s>)
                </>
              )}{" "}
              · {formatUnitPrice(o.unit_price, unitLabel)} · {rangeText(o.price_min, o.price_max, o.stores)}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

interface SourceContext {
  entities: Record<string, ChainEntity[]>;
  buildDate: string;
  kzpCategory: number;
  placeKey: string;
  cityName: (ekatte: string) => string | undefined;
}

function ChainRow({
  c,
  isBest,
  name,
  unitLabel,
  src,
}: {
  c: ChainPrices;
  isBest: boolean;
  name: string;
  unitLabel: string;
  src: SourceContext;
}) {
  const o = c.offers[0];
  if (!o) return null;
  const article = (
    <>
      <span className="block break-words">{o.name}</span>
      <span className="block text-sm text-muted">
        {o.qty_label} · {rangeText(o.price_min, o.price_max, o.stores)}
      </span>
      <OffersList chain={name} offers={c.offers} unitLabel={unitLabel} />
      <PriceSource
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
    </>
  );
  // Phones (< md): two columns — chain + article | unit price + pack price. Wider screens: four columns.
  // The phone-only copies are display:none on wider screens (and vice versa), so they are never read twice.
  return (
    <tr className={`border-b border-line align-top ${isBest ? "best-row bg-best" : ""}`}>
      <th scope="row" className={`py-3 pr-2 pl-2 text-left font-normal md:pr-3 ${isBest ? "border-l-4 border-l-primary" : "border-l-4 border-l-transparent"}`}>
        <span className="block font-semibold">{name}</span>
        <span className="block text-sm text-muted">{storesText(c.stores)}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          {isBest && <Badge tone="best">Най-ниска</Badge>}
          {c.stale && <StaleBadge date={c.data_date} />}
        </span>
        <span className="mt-2 block md:hidden">{article}</span>
      </th>
      <td className="hidden py-3 pr-3 md:table-cell">{article}</td>
      <td className="tabular hidden py-3 pr-3 text-right md:table-cell">
        <PriceCell offer={o} />
      </td>
      <td className="tabular py-3 pr-1 text-right md:pr-2">
        <span className="whitespace-nowrap text-base font-bold md:text-lg">{formatUnitPrice(o.unit_price, unitLabel)}</span>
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
    <div className={`rounded-lg border px-4 py-3 ${strong ? "border-primary bg-best" : "border-line bg-bg"}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`tabular text-2xl font-bold ${strong ? "text-primary" : "text-ink"}`}>{value}</dd>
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

  return (
    <div className="space-y-8">
      <div className="rounded-lg border border-line bg-bg2 px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-lg">
            Цени <strong>{inPrep(place)} {place}</strong> към <time dateTime={dataDate}>{formatDate(dataDate)}</time>
          </p>
          <CitySelect id="city-product" />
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
                <dl className="grid gap-3 sm:grid-cols-3">
                  <Stat label={`Най-ниска цена за ${ul}`} value={formatUnitPrice(s.min_unit_price, ul)} strong />
                  <Stat label={`Медиана за ${ul}`} value={formatUnitPrice(s.median_unit_price, ul)} />
                  <Stat label={`Най-висока цена за ${ul}`} value={formatUnitPrice(s.max_unit_price, ul)} />
                </dl>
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
              <h2 id="chains-heading" className="text-2xl font-bold">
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
