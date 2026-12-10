import { notFound } from "next/navigation";
import { CityProductCards } from "@/components/CityProductCards";
import { Breadcrumbs, Container, DataDateLine } from "@/components/ui";
import { cardGroups, chainNames, defaultCityKey, getIndex, getPlaceSummary } from "@/lib/data";
import { topChainsBySlug } from "@/lib/selectors";
import { pageMeta } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getIndex().categories.map((c) => ({ slug: c.slug }));
}

type Props = { params: Promise<{ slug: string }> };

function getCategory(slug: string) {
  const index = getIndex();
  const cat = index.categories.find((c) => c.slug === slug);
  if (!cat) return null;
  const groups = cat.groups
    .map((s) => index.groups.find((g) => g.slug === s))
    .filter((g): g is NonNullable<typeof g> => Boolean(g));
  return { cat, groups };
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const found = getCategory(slug);
  if (!found) return {};
  return pageMeta({
    title: `${found.cat.name} — най-ниски цени`,
    description: `Най-ниските цени в категория „${found.cat.name}“ (${found.groups
      .map((g) => g.name)
      .join(", ")}) по вериги и градове в България.`,
    path: `/category/${slug}`,
  });
}

export default async function CategoryPage({ params }: Props) {
  const { slug } = await params;
  const found = getCategory(slug);
  if (!found) notFound();
  const index = getIndex();
  const key = defaultCityKey();
  const wanted = new Set(found.groups.map((g) => g.slug));
  const groups = cardGroups().filter((g) => wanted.has(g.slug));
  const initial = topChainsBySlug(getPlaceSummary(key), groups.map((g) => g.slug));
  return (
    <Container className="space-y-8">
      <div>
        <Breadcrumbs
          items={[
            { href: "/", label: "Начало" },
            { href: "/products", label: "Продукти" },
            { label: found.cat.name },
          ]}
        />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{found.cat.name}</h1>
        <p className="mt-2 text-lg text-muted">
          {groups.length} {groups.length === 1 ? "продуктова група" : "продуктови групи"}. Най-ниската цена за единица мярка
          в избрания град.
        </p>
        <div className="mt-2">
          <DataDateLine dataDate={index.data_date} source={index.source} />
        </div>
      </div>
      <CityProductCards
        categories={[found.cat]}
        groups={groups}
        initialKey={key}
        initial={initial}
        chainNames={chainNames()}
        headingId="cat-cheapest"
      />
    </Container>
  );
}
