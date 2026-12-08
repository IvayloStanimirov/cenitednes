"use client";

// One chain's cheapest offer per group in the selected place, compared with the place's lowest
// FRESH price. A real <table> on every screen size: on phones it reflows to two columns
// (product + article | unit price + comparison) so nothing scrolls sideways at 360 px; the
// duplicated phone-only text is display:none on wider screens and vice versa, so screen
// readers never hear it twice.
import Link from "next/link";
import { formatPrice, formatUnitPrice, inPrep, percentAbove } from "@/lib/format";
import { chainRows, placeLabel, type ChainGroupMap, type ChainGroupRow, type GroupLite } from "@/lib/selectors";
import { useCity, useCityData } from "./city";
import { LoadNotice } from "./CheapestTable";
import { Badge, StaleBadge } from "./ui";

function ArticleInfo({ r }: { r: ChainGroupRow }) {
  const o = r.best.offer;
  return (
    <>
      <span className="block break-words">{o.name}</span>
      <span className="tabular block text-sm text-muted">
        {formatPrice(o.price)} за {o.qty_label}
        {o.promo && <span className="text-up"> · промоция</span>}
      </span>
      {r.best.stale && (
        <span className="mt-1 block">
          <StaleBadge date={r.best.data_date} />
        </span>
      )}
    </>
  );
}

function Comparison({ r, unitLabel }: { r: ChainGroupRow; unitLabel: string }) {
  if (r.isCheapest) return <Badge tone="best">Най-ниска</Badge>;
  if (r.placeMin === null) return <span className="text-muted">няма актуални цени за сравнение</span>;
  if (r.best.stale) {
    return <span className="text-muted">стари данни · най-ниска сега {formatUnitPrice(r.placeMin, unitLabel)}</span>;
  }
  const diff = percentAbove(r.best.offer.unit_price, r.placeMin);
  return (
    <span className="tabular">
      {diff && <span className="font-semibold text-up">{diff}</span>}
      {diff && " · "}
      най-ниска {formatUnitPrice(r.placeMin, unitLabel)} ({r.rank}. от {r.chainsInPlace})
    </span>
  );
}

export function StoreOffers({
  chain,
  chainName,
  groups,
  initialKey,
  initial,
}: {
  chain: string;
  chainName: string;
  groups: GroupLite[];
  initialKey: string;
  initial: ChainGroupMap;
}) {
  const { cities, cityName } = useCity();
  const slugs = groups.map((g) => g.slug);
  const { key, data, status } = useCityData(initialKey, initial, (s) => chainRows(s, chain, slugs));
  const place = placeLabel(key, cities.find((c) => c.k === key)?.n ?? key);
  const inPlace = `${inPrep(place)} ${place}`;
  const rows = groups.filter((g) => data[g.slug]);
  const cheapestCount = rows.filter((g) => data[g.slug]?.isCheapest).length;

  return (
    <section aria-labelledby="store-offers-h" className="space-y-2">
      <h2 id="store-offers-h" className="text-2xl font-bold">
        Най-евтините артикули на {chainName} {inPlace}
      </h2>
      <LoadNotice status={status} cityName={cityName} />
      {rows.length === 0 ? (
        <p className="rounded-lg border border-line bg-bg2 p-4">
          Няма данни за {chainName} {inPlace}. Изберете друго населено място.
        </p>
      ) : (
        <>
          <p className="text-muted">
            {chainName} има най-ниската цена {inPlace} при {cheapestCount} от {rows.length} продуктови групи.
          </p>
          <div aria-busy={status === "loading"}>
            <table className="w-full table-fixed border-collapse text-left md:table-auto">
              <caption className="sr-only">
                Най-евтиният артикул на {chainName} за всяка група {inPlace} и сравнение с най-ниската актуална цена{" "}
                {inPlace}
              </caption>
              <thead>
                <tr className="border-b-2 border-ink/70 text-sm text-muted">
                  <th scope="col" className="w-[58%] py-2 pr-2 font-semibold md:w-auto md:pr-3">
                    Продукт
                  </th>
                  <th scope="col" className="hidden py-2 pr-3 font-semibold md:table-cell">
                    Артикул
                  </th>
                  <th scope="col" className="py-2 pr-1 text-right font-semibold md:pr-3">
                    Цена за единица
                  </th>
                  <th scope="col" className="hidden py-2 font-semibold md:table-cell">
                    Спрямо най-ниската
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((g) => {
                  const r = data[g.slug]!;
                  return (
                    <tr key={g.slug} className={`border-b border-line align-top ${r.isCheapest ? "bg-best" : ""}`}>
                      <th scope="row" className="py-3 pr-2 font-normal md:pr-3">
                        <Link href={`/product/${g.slug}`} className="font-semibold text-primary underline hover:text-accent">
                          {g.name}
                        </Link>
                        {/* phones: the article is shown under the product name */}
                        <span className="mt-1 block text-sm md:hidden">
                          <ArticleInfo r={r} />
                        </span>
                      </th>
                      <td className="hidden py-3 pr-3 md:table-cell">
                        <ArticleInfo r={r} />
                      </td>
                      <td className="tabular py-3 pr-1 text-right md:pr-3">
                        <span className="block font-bold whitespace-nowrap">
                          {formatUnitPrice(r.best.offer.unit_price, g.unit_label)}
                        </span>
                        {/* phones: comparison under the unit price */}
                        <span className="mt-1 block text-sm md:hidden">
                          <Comparison r={r} unitLabel={g.unit_label} />
                        </span>
                      </td>
                      <td className="hidden py-3 text-sm md:table-cell">
                        <Comparison r={r} unitLabel={g.unit_label} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
