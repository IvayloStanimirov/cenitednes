import Link from "next/link";
import { notFound } from "next/navigation";
import { BasketTeaser } from "@/components/Basket";
import { CardsByCategory, CheckIcon, ExternalIcon } from "@/components/ProductCard";
import { SelectCityOnVisit } from "@/components/SelectCityOnVisit";
import { Container, DataDateLine } from "@/components/ui";
import { bigCities, cardGroups, chainNames, getBaskets, getCityBySlug, getIndex, getPlaceSummary } from "@/lib/data";
import { chainsText, formatDate, inPrep, plural, regionLabel } from "@/lib/format";
import { chainWins, topChainsBySlug } from "@/lib/selectors";
import { pageMeta } from "@/lib/seo";
import { kzpCityUrl } from "@/lib/sources";

export const dynamicParams = false;

export function generateStaticParams() {
  return bigCities().map((c) => ({ slug: c.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const city = getCityBySlug(slug);
  if (!city) return {};
  return pageMeta({
    title: `Цените ${inPrep(city.name)} ${city.name} — най-евтини вериги`,
    description: `Най-ниските цени на ${getIndex().groups.length} основни стоки ${inPrep(city.name)} ${city.name}: ${chainsText(
      city.chains,
    )}, ${city.stores} магазина. Коя верига е най-евтина. Данни на КЗП към ${formatDate(getIndex().data_date)}.`,
    path: `/grad/${slug}`,
  });
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/25">
      <dd className="tabular text-3xl font-bold">{value}</dd>
      <dt className="text-sm">{label}</dt>
    </div>
  );
}

export default async function CityPage({ params }: Props) {
  const { slug } = await params;
  const city = getCityBySlug(slug);
  if (!city || !bigCities().some((c) => c.ekatte === city.ekatte)) notFound();
  const index = getIndex();
  const names = chainNames();
  const summary = getPlaceSummary(city.ekatte);
  const groups = cardGroups();
  const cards = topChainsBySlug(summary, groups.map((g) => g.slug));
  const withPrices = Object.values(cards).filter(Boolean).length;
  const wins = chainWins(summary).slice(0, 8);
  const maxGroups = Math.max(1, ...wins.map((w) => w.groups));
  const others = bigCities().filter((c) => c.ekatte !== city.ekatte);
  const where = `${inPrep(city.name)} ${city.name}`;
  const baskets = getBaskets();
  const basketDef = baskets?.baskets[0];
  const basket = basketDef ? baskets?.cities[city.ekatte]?.baskets[basketDef.slug] : undefined;

  return (
    <>
      <SelectCityOnVisit cityKey={city.ekatte} />
      <section className="-mt-6 bg-gradient-to-br from-primary to-accent py-10 text-white">
        <Container className="space-y-6">
          <nav aria-label="Навигационна пътека" className="text-sm">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <Link href="/" className="text-white underline">
                  Начало
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/grad" className="text-white underline">
                  Градове
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page">{city.name}</li>
            </ol>
          </nav>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Цените {where}</h1>
            <p className="text-lg">
              {regionLabel(city.region)} · данни към <time dateTime={index.data_date}>{formatDate(index.data_date)}</time>
            </p>
          </div>
          <dl className="grid max-w-2xl grid-cols-3 gap-3">
            <Stat value={String(city.chains)} label={city.chains === 1 ? "верига" : "вериги"} />
            <Stat value={String(city.stores)} label={city.stores === 1 ? "магазин" : "магазина"} />
            <Stat value={String(withPrices)} label="продукта с цени" />
          </dl>
          <a
            href={kzpCityUrl(city.ekatte)}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 font-semibold text-primary no-underline hover:bg-best"
          >
            <CheckIcon />
            Провери цените {where} в КЗП
            <ExternalIcon />
            <span className="sr-only">(официалния сайт „Колко струва“, нов раздел)</span>
          </a>
        </Container>
      </section>

      <Container className="space-y-14 py-10">
        {basket && basketDef && <BasketTeaser def={basketDef} result={basket} citySlug={city.slug} cityName={city.name} />}

        {wins.length > 0 && (
          <section aria-labelledby="wins-heading" className="space-y-4">
            <div>
              <h2 id="wins-heading" className="text-2xl font-bold sm:text-3xl">
                Коя верига е най-евтина {where}?
              </h2>
              <p className="text-muted">
                В колко от продуктите всяка верига има най-ниската цена за кг, л или брой (сред веригите с актуални данни).
              </p>
            </div>
            <ol className="space-y-3">
              {wins.map((w, i) => (
                <li key={w.chain} className="grid grid-cols-[2rem_minmax(7rem,12rem)_1fr] items-center gap-3">
                  <span className="tabular text-right font-bold text-muted">{i + 1}.</span>
                  <Link href={`/store/${w.chain}`} className="truncate font-semibold text-ink underline hover:text-primary">
                    {names[w.chain] ?? w.chain}
                  </Link>
                  <div className="min-w-0">
                    <div
                      className="relative h-7 rounded-md bg-bg2"
                      style={{ width: `${Math.max(8, (w.groups / maxGroups) * 100)}%` }}
                      aria-hidden="true"
                    >
                      <div
                        className="absolute inset-y-0 left-0 rounded-md bg-primary"
                        style={{ width: `${(w.wins / Math.max(1, w.groups)) * 100}%` }}
                      />
                    </div>
                    <p className="text-sm text-muted">
                      най-евтина в <strong className="text-ink">{w.wins}</strong> от {plural(w.groups, "продукт", "продукта")}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="cards-heading" className="space-y-4">
          <div>
            <h2 id="cards-heading" className="text-2xl font-bold sm:text-3xl">
              Най-ниски цени {where}
            </h2>
            <p className="text-muted">Трите най-евтини вериги за всеки продукт. Всяка карта води към същото сравнение в КЗП.</p>
          </div>
          <CardsByCategory
            categories={index.categories}
            groups={groups}
            data={cards}
            chainNames={names}
            placeKey={city.ekatte}
            placeName={city.name}
            citySlug={city.slug}
            idPrefix="city"
          />
        </section>

        <section aria-labelledby="others-heading" className="space-y-3">
          <h2 id="others-heading" className="text-xl font-bold">
            Други големи градове
          </h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((c) => (
              <li key={c.ekatte}>
                <Link
                  href={`/grad/${c.slug}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-line px-4 font-medium text-ink no-underline hover:border-primary hover:text-primary"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <DataDateLine dataDate={index.data_date} source={index.source} />
      </Container>
    </>
  );
}
