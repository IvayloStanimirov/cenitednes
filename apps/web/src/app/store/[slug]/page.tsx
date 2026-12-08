import { notFound } from "next/navigation";
import { StoreOffers } from "@/components/StoreOffers";
import { Breadcrumbs, Container, DataDateLine, StaleBadge } from "@/components/ui";
import { defaultCityKey, getChain, getIndex, getPlaceSummary } from "@/lib/data";
import { citiesText, storesText } from "@/lib/format";
import { chainRows } from "@/lib/selectors";
import { pageMeta } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getIndex().chains.map((c) => ({ slug: c.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const c = getChain(slug);
  if (!c) return {};
  return pageMeta({
    title: `${c.name} — цени на основни стоки`,
    description: `Най-евтините артикули на ${c.name} по продуктови групи и сравнение с най-ниските цени в града. ${storesText(
      c.stores,
    )} в ${citiesText(c.cities)}.`,
    path: `/store/${slug}`,
  });
}

export default async function StorePage({ params }: Props) {
  const { slug } = await params;
  const chain = getChain(slug);
  if (!chain) notFound();
  const index = getIndex();
  const key = defaultCityKey();
  const groups = index.groups.map((g) => ({ slug: g.slug, name: g.name, description: g.description, unit_label: g.unit_label }));
  const initial = chainRows(getPlaceSummary(key), slug, groups.map((g) => g.slug));
  return (
    <Container className="space-y-8">
      <div>
        <Breadcrumbs items={[{ href: "/", label: "Начало" }, { href: "/stores", label: "Магазини" }, { label: chain.name }]} />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{chain.name}</h1>
        <p className="mt-2 text-lg text-muted">
          {storesText(chain.stores)} в {citiesText(chain.cities)} с цени за следените продукти.
        </p>
        {chain.stale && (
          <p className="mt-2 flex flex-wrap items-center gap-2">
            <StaleBadge date={chain.data_date} />
            <span className="text-sm">Веригата не е подала по-нови данни. Цените може вече да са променени.</span>
          </p>
        )}
        <div className="mt-2">
          <DataDateLine dataDate={index.data_date} source={index.source} />
        </div>
      </div>
      <StoreOffers chain={slug} chainName={chain.name} groups={groups} initialKey={key} initial={initial} />
    </Container>
  );
}
