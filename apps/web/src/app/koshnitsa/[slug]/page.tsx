import Link from "next/link";
import { notFound } from "next/navigation";
import { BasketSection, WhyDifferent } from "@/components/Basket";
import { CheckIcon, ExternalIcon } from "@/components/ProductCard";
import { SelectCityOnVisit } from "@/components/SelectCityOnVisit";
import { Container, DataDateLine } from "@/components/ui";
import { bigCities, chainEntities, chainNames, getBaskets, getCityBySlug, getIndex } from "@/lib/data";
import { formatDate, inPrep } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { kzpCityUrl } from "@/lib/sources";

export const dynamicParams = false;

// Always the 10 big cities: a static export needs at least one page, and baskets.json may not exist yet.
export function generateStaticParams() {
  return bigCities().map((c) => ({ slug: c.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const city = getCityBySlug(slug);
  if (!city) return {};
  const where = `${inPrep(city.name)} ${city.name}`;
  return pageMeta({
    title: `Потребителска кошница ${where} — най-ниски цени и сравнение с КЗП`,
    description: `Колко струва малката и голямата потребителска кошница ${where} при най-ниските цени във веригите и как се сравнява с официалния сайт „Колко струва“ на КЗП. Данни към ${formatDate(
      getIndex().data_date,
    )}.`,
    path: `/koshnitsa/${slug}`,
  });
}

export default async function BasketCityPage({ params }: Props) {
  const { slug } = await params;
  const city = getCityBySlug(slug);
  const baskets = getBaskets();
  if (!city) notFound();
  const data = baskets?.cities[city.ekatte];
  const index = getIndex();
  const names = chainNames();
  const entities = chainEntities();
  const where = `${inPrep(city.name)} ${city.name}`;
  const others = bigCities().filter((c) => c.ekatte !== city.ekatte);

  return (
    <>
      <SelectCityOnVisit cityKey={city.ekatte} />
      <section className="-mt-6 bg-gradient-to-br from-primary to-accent py-10 text-white">
        <Container className="space-y-5">
          <nav aria-label="Навигационна пътека" className="text-sm">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <Link href="/" className="text-white underline">
                  Начало
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/koshnitsa" className="text-white underline">
                  Кошница
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page">{city.name}</li>
            </ol>
          </nav>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Потребителска кошница {where}</h1>
            <p className="max-w-3xl text-lg">
              Най-ниската цена на всеки продукт по нашите данни, сравнена с най-ниската цена на официалния сайт „Колко
              струва“ на КЗП. Данни към <time dateTime={index.data_date}>{formatDate(index.data_date)}</time>.
            </p>
          </div>
          <a
            href={kzpCityUrl(city.ekatte)}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 font-semibold text-primary no-underline hover:bg-best"
          >
            <CheckIcon />
            Сравнението {where} в КЗП
            <ExternalIcon />
            <span className="sr-only">(официалния сайт „Колко струва“, нов раздел)</span>
          </a>
        </Container>
      </section>

      <Container className="space-y-10 py-10">
        {!data && (
          <p role="note" className="rounded-xl bg-bg2 px-4 py-3">
            Сравнението на кошницата {where} ще се появи след следващото обновяване на данните.
          </p>
        )}
        {data && !data.kzp && (
          <p role="note" className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-amber-900">
            Днес не успяхме да прочетем сайта на КЗП за {city.name}. Показваме само нашите цени; всяка връзка „Провери в
            КЗП“ води към официалното сравнение.
          </p>
        )}
        {(data ? (baskets?.baskets ?? []) : []).map((def) =>
          data?.baskets[def.slug] ? (
            <BasketSection
              key={def.slug}
              def={def}
              result={data.baskets[def.slug]!}
              kzpMeta={data.kzp}
              placeKey={city.ekatte}
              citySlug={city.slug}
              cityName={city.name}
              names={names}
              entities={entities}
              collapsed={data.baskets[def.slug]!.items.length > 20}
            />
          ) : null,
        )}

        <WhyDifferent />

        <section aria-labelledby="others-heading" className="space-y-3">
          <h2 id="others-heading" className="text-xl font-bold">
            Кошницата в други градове
          </h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((c) => (
              <li key={c.ekatte}>
                <Link
                  href={`/koshnitsa/${c.slug}`}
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
