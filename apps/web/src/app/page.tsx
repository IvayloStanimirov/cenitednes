import Link from "next/link";
import { CheapestTable } from "@/components/CheapestTable";
import { cheapestBySlug } from "@/lib/selectors";
import { CitySelect } from "@/components/city";
import { ProductSearch } from "@/components/ProductSearch";
import { Container, DataDateLine } from "@/components/ui";
import { chainNames, defaultCityKey, getIndex, getPlaceSummary } from "@/lib/data";
import { formatTimestamp } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  description:
    "Сравнете цените на мляко, хляб, яйца, олио, захар, плодове и зеленчуци по вериги и градове в България. Безплатно, независимо, по официалните данни на КЗП.",
  path: "/",
});

export default function HomePage() {
  const index = getIndex();
  const key = defaultCityKey();
  const groups = index.groups.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    unit_label: g.unit_label,
  }));
  const searchable = index.groups.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    category: g.category,
  }));
  const initial = cheapestBySlug(getPlaceSummary(key), groups.map((g) => g.slug));

  return (
    <>
      <section className="bg-bg2 py-10">
        <Container className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Намери най-добрата цена.</h1>
            <p className="max-w-2xl text-lg text-muted">
              Сравнете цените на {index.groups.length} основни стоки по вериги и населени места в България — безплатно и
              независимо.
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

      <Container className="space-y-12 py-10">
        <section aria-labelledby="categories-heading">
          <h2 id="categories-heading" className="mb-4 text-2xl font-bold">
            Категории
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {index.categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/category/${c.slug}`}
                  className="flex min-h-20 flex-col justify-center rounded-lg border border-line bg-bg px-4 py-3 no-underline hover:border-primary hover:bg-bg2"
                >
                  <span className="font-semibold text-ink">{c.name}</span>
                  <span className="text-sm text-muted">
                    {c.groups.length} {c.groups.length === 1 ? "група" : "групи"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <CheapestTable
          groups={groups}
          initialKey={key}
          initial={initial}
          chainNames={chainNames()}
          headingId="cheapest-heading"
        />

        <p className="text-sm text-muted">
          Цените са за сходни продукти от една група, сравнени по цена за кг, л или брой.{" "}
          <Link href="/methodology" className="text-primary underline">
            Как сравняваме
          </Link>
          . Последно обновяване: {formatTimestamp(index.generated_at)}.
        </p>
      </Container>
    </>
  );
}
