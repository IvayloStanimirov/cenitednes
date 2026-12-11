import Link from "next/link";
import { Container, DataDateLine } from "@/components/ui";
import { bigCities, chainNames, getBaskets, getIndex } from "@/lib/data";
import { formatDate, formatPrice } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import type { BasketResult } from "@/lib/types";
import { WhyDifferent } from "@/components/Basket";

export const metadata = pageMeta({
  title: "Потребителска кошница в 10-те най-големи града — най-ниски цени и сравнение с КЗП",
  description:
    "Колко струва малката и голямата потребителска кошница в София, Пловдив, Варна, Бургас и още 6 града при най-ниските цени във веригите, сравнено с официалния сайт „Колко струва“ на КЗП.",
  path: "/koshnitsa",
});

function cheapestChain(r: BasketResult | undefined) {
  const c = r?.chains.find((x) => x.complete);
  return c ?? null;
}

export default function BasketsPage() {
  const baskets = getBaskets();
  const index = getIndex();
  const names = chainNames();
  const cities = bigCities().filter((c) => baskets?.cities[c.ekatte]);
  const defs = baskets?.baskets ?? [];

  return (
    <Container className="space-y-10 py-10">
      <div className="space-y-3">
        <h1 className="text-4xl font-bold tracking-tight">Потребителска кошница</h1>
        <p className="max-w-3xl text-lg text-muted">
          Колко струва кошницата, ако купите всеки продукт там, където е най-евтин, и колко показва за същите продукти
          официалният сайт „Колко струва“ на КЗП. Данни към{" "}
          <time dateTime={index.data_date}>{formatDate(index.data_date)}</time>.
        </p>
        <ul className="flex flex-wrap gap-2 text-sm">
          {defs.map((d) => (
            <li key={d.slug} className="rounded-full bg-bg2 px-3 py-1 ring-1 ring-line">
              <strong>{d.name}:</strong> {d.description}
            </li>
          ))}
        </ul>
      </div>

      {!baskets || cities.length === 0 ? (
        <p className="rounded-xl bg-bg2 p-4">Сравнението на кошниците ще се появи след следващото обновяване на данните.</p>
      ) : (
        <section aria-labelledby="cities-heading" className="space-y-4">
          <h2 id="cities-heading" className="text-2xl font-bold">
            Изберете град
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cities.map((city) => {
              const data = baskets.cities[city.ekatte]!;
              return (
                <li key={city.ekatte}>
                  <Link
                    href={`/koshnitsa/${city.slug}`}
                    className="flex h-full flex-col gap-3 rounded-2xl border border-line p-4 text-ink no-underline shadow-sm transition-shadow hover:border-primary hover:shadow-md"
                  >
                    <span className="text-xl font-bold text-primary">{city.name}</span>
                    <dl className="space-y-2">
                      {defs.map((d) => {
                        const r = data.baskets[d.slug];
                        if (!r) return null;
                        const best = cheapestChain(r);
                        return (
                          <div key={d.slug} className="rounded-xl bg-bg2 px-3 py-2">
                            <dt className="text-sm text-muted">{d.name}</dt>
                            <dd className="tabular text-2xl leading-tight font-bold">{formatPrice(r.ours_total)}</dd>
                            <dd className="text-xs text-muted">
                              {r.compared_items > 0 && (
                                <>
                                  КЗП: {formatPrice(r.compared_kzp_total)} за {r.compared_items} продукта ·{" "}
                                </>
                              )}
                              {best ? `в една верига: ${names[best.chain] ?? best.chain} ${formatPrice(best.total)}` : "няма верига с всички продукти"}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                    <span className="mt-auto font-semibold text-primary underline">
                      Виж всеки продукт <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <WhyDifferent />
      <DataDateLine dataDate={index.data_date} source={index.source} />
    </Container>
  );
}
