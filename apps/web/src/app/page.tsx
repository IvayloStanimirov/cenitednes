import Image from "next/image";
import Link from "next/link";
import { BasketTeaser } from "@/components/Basket";
import { BigCities } from "@/components/BigCities";
import { CityProductCards } from "@/components/CityProductCards";
import { CitySelect } from "@/components/city";
import { ProductSearch } from "@/components/ProductSearch";
import { Container, DataDateLine } from "@/components/ui";
import { bigCities, bigCityTiles, cardGroups, chainNames, defaultCityKey, getBaskets, getIndex, getPlaceSummary } from "@/lib/data";
import { formatTimestamp } from "@/lib/format";
import { topChainsBySlug } from "@/lib/selectors";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  description:
    "Сравнете цените на мляко, хляб, яйца, олио, захар, плодове и зеленчуци по вериги и градове в България. Безплатно, независимо, по официалните данни на КЗП.",
  path: "/",
});

/** One-tap shortcuts under the search box (shown only when the group exists in the data). */
const POPULAR = ["prasno-mlyako", "byal-hlyab", "yaytsa-m", "olio", "sirene-nasipno", "krave-maslo", "pileshko-file", "banani", "domati"];

export default function HomePage() {
  const index = getIndex();
  const key = defaultCityKey();
  const groups = cardGroups();
  const searchable = groups.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    category: index.groups.find((x) => x.slug === g.slug)?.category ?? "",
    image: g.image,
  }));
  const popular = POPULAR.map((slug) => groups.find((g) => g.slug === slug)).filter((g) => !!g);
  const baskets = getBaskets();
  const basketCity = bigCities().find((c) => c.ekatte === key) ?? bigCities()[0];
  const basketDef = baskets?.baskets[0];
  const basket = basketCity && basketDef ? baskets?.cities[basketCity.ekatte]?.baskets[basketDef.slug] : undefined;
  const initial = topChainsBySlug(getPlaceSummary(key), groups.map((g) => g.slug));

  return (
    <>
      <section className="-mt-6 border-b border-line bg-gradient-to-b from-best via-soft to-bg">
        <Container className="space-y-6 py-8 sm:py-14">
          <div className="max-w-3xl space-y-3">
            <DataDateLine dataDate={index.data_date} source={index.source} />
            <h1 className="text-[2.1rem] leading-[1.1] font-extrabold tracking-tight text-balance sm:text-5xl">
              Намери <span className="text-primary">най-добрата цена</span> за ежедневните покупки.
            </h1>
            <p className="text-lg text-pretty text-muted">
              {index.groups.length} основни стоки, сравнени по вериги и градове в България. Безплатно, независимо и по
              официалните данни на КЗП.
            </p>
          </div>

          <div className="grid gap-3 rounded-2xl bg-bg p-3 shadow-lift ring-1 ring-line sm:p-4 md:grid-cols-[1fr_auto] md:items-end">
            <ProductSearch groups={searchable} />
            <CitySelect id="city-home" label="Къде пазарувате?" />
          </div>

          {popular.length > 0 && (
            <nav aria-label="Популярни продукти">
              <p className="mb-2 text-sm font-semibold text-muted">Най-търсени:</p>
              <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
                {popular.map((g) => (
                  <li key={g.slug} className="shrink-0">
                    <Link
                      href={`/product/${g.slug}`}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-bg py-1 pr-4 pl-1.5 text-sm font-semibold text-ink no-underline shadow-card transition hover:border-primary hover:text-primary"
                    >
                      <span className="grid size-8 place-items-center rounded-full bg-soft">
                        {g.image && <Image src={g.image} alt="" width={22} height={22} className="size-5.5" />}
                      </span>
                      {g.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </Container>
      </section>

      <Container className="space-y-14 py-10">
        {basket && basketDef && basketCity && (
          <BasketTeaser def={basketDef} result={basket} citySlug={basketCity.slug} cityName={basketCity.name} />
        )}

        <CityProductCards
          categories={index.categories}
          groups={groups}
          initialKey={key}
          initial={initial}
          chainNames={chainNames()}
          headingId="cheapest-heading"
        />

        <BigCities tiles={bigCityTiles()} headingId="cities-heading" />

        <p className="text-sm text-muted">
          Цените са за сходни продукти от една група, сравнени по цена за кг, л или брой. Изображенията са илюстрации, а
          не снимки на конкретния артикул.{" "}
          <Link href="/methodology" className="text-primary underline">
            Как сравняваме
          </Link>
          . Последно обновяване: {formatTimestamp(index.generated_at)}.
        </p>
      </Container>
    </>
  );
}
