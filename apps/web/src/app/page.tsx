import Link from "next/link";
import { BigCities } from "@/components/BigCities";
import { CityProductCards } from "@/components/CityProductCards";
import { CitySelect } from "@/components/city";
import { ProductSearch } from "@/components/ProductSearch";
import { Container, DataDateLine } from "@/components/ui";
import { bigCityTiles, cardGroups, chainNames, defaultCityKey, getIndex, getPlaceSummary } from "@/lib/data";
import { formatTimestamp } from "@/lib/format";
import { topChainsBySlug } from "@/lib/selectors";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  description:
    "Сравнете цените на мляко, хляб, яйца, олио, захар, плодове и зеленчуци по вериги и градове в България. Безплатно, независимо, по официалните данни на КЗП.",
  path: "/",
});

export default function HomePage() {
  const index = getIndex();
  const key = defaultCityKey();
  const groups = cardGroups();
  const searchable = index.groups.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    category: g.category,
  }));
  const initial = topChainsBySlug(getPlaceSummary(key), groups.map((g) => g.slug));

  return (
    <>
      <section className="bg-bg2 py-10">
        <Container className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Намери най-добрата цена.</h1>
            <p className="max-w-2xl text-lg text-muted">
              Сравнете цените на {index.groups.length} основни стоки по вериги и населени места в България — безплатно и
              независимо. Всяка цена може да проверите на официалния сайт на КЗП.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
            <ProductSearch groups={searchable} />
            <div className="md:pt-0">
              <CitySelect id="city-home" />
            </div>
          </div>
          <DataDateLine dataDate={index.data_date} source={index.source} />
        </Container>
      </section>

      <Container className="space-y-14 py-10">
        <BigCities tiles={bigCityTiles()} headingId="cities-heading" />

        <CityProductCards
          categories={index.categories}
          groups={groups}
          initialKey={key}
          initial={initial}
          chainNames={chainNames()}
          headingId="cheapest-heading"
        />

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
