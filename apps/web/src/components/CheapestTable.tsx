"use client";

import Link from "next/link";
import { formatPrice, formatUnitPrice, inPrep } from "@/lib/format";
import { cheapestBySlug, placeLabel, type CheapMap, type GroupLite } from "@/lib/selectors";
import { useCity, useCityData, type LoadStatus } from "./city";
import { StaleBadge } from "./ui";

/** Polite live region announcing city loading / errors. */
export function LoadNotice({ status, cityName }: { status: LoadStatus; cityName: string }) {
  return (
    <p role="status" aria-live="polite" className="text-sm">
      {status === "loading" && <span className="text-muted">Зареждане на цените за {cityName}…</span>}
      {status === "error" && (
        <span className="font-semibold text-up">
          Цените за {cityName} не могат да се заредят. Проверете връзката и изберете града отново.
        </span>
      )}
    </p>
  );
}

export function CheapestTable({
  groups,
  initialKey,
  initial,
  chainNames,
  headingId,
  title = "Най-ниски цени",
  headingLevel = 2,
}: {
  groups: GroupLite[];
  initialKey: string;
  initial: CheapMap;
  chainNames: Record<string, string>;
  headingId: string;
  title?: string;
  headingLevel?: 2 | 3;
}) {
  const { cities, cityName } = useCity();
  const slugs = groups.map((g) => g.slug);
  const { key, data, status } = useCityData(initialKey, initial, (s) => cheapestBySlug(s, slugs));
  const shownName = placeLabel(key, cities.find((c) => c.k === key)?.n ?? key);
  const H = headingLevel === 2 ? "h2" : "h3";

  return (
    <section aria-labelledby={headingId}>
      <H id={headingId} className="text-2xl font-bold">
        {title} {inPrep(shownName)} {shownName}
      </H>
      <LoadNotice status={status} cityName={cityName} />
      <div className="overflow-x-auto" aria-busy={status === "loading"}>
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">
            {title} {inPrep(shownName)} {shownName}: най-евтината цена за единица мярка за всяка продуктова група, веригата и артикулът
          </caption>
          <thead>
            <tr className="border-b-2 border-ink/70 text-sm text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">
                Продукт
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Най-ниска цена
              </th>
              <th scope="col" className="py-2 font-semibold">
                Къде
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const row = data[g.slug];
              return (
                <tr key={g.slug} className="border-b border-line align-top">
                  <th scope="row" className="py-3 pr-3 font-normal">
                    <Link href={`/product/${g.slug}`} className="font-semibold text-primary underline hover:text-accent">
                      {g.name}
                    </Link>
                    <span className="block text-sm text-muted">{g.description}</span>
                  </th>
                  {row ? (
                    <>
                      <td className="tabular py-3 pr-3 text-right">
                        <span className="block whitespace-nowrap text-lg font-bold">
                          {formatUnitPrice(row.unit_price, g.unit_label)}
                        </span>
                        <span className="block text-sm text-muted">
                          {formatPrice(row.price)} за {row.qty_label}
                          {row.promo && <span className="text-up"> · промоция</span>}
                        </span>
                      </td>
                      <td className="py-3">
                        <span className="block font-semibold">{chainNames[row.chain] ?? row.chain}</span>
                        <span className="block text-sm break-words text-muted">{row.name}</span>
                        {row.stale && (
                          // only stale chains here: no current price, show the last known one with its date
                          <span className="mt-1 block text-sm">
                            <StaleBadge date={row.data_date} /> <span className="text-muted">няма актуални цени</span>
                          </span>
                        )}
                      </td>
                    </>
                  ) : (
                    <td colSpan={2} className="py-3 text-muted">
                      Няма данни за {shownName}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
