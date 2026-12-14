import { ShoppingList } from "@/components/ShoppingList";
import { Breadcrumbs, Container } from "@/components/ui";
import { cardGroups, chainNames, getBaskets, getIndex } from "@/lib/data";
import { pageMeta } from "@/lib/seo";
import { POPULAR_GROUPS } from "@/lib/sources";

export const metadata = pageMeta({
  title: "Моят списък",
  description:
    "Съставете своя списък за пазаруване и вижте в коя верига ще платите най-малко във вашия град. По официалните данни на КЗП.",
  path: "/spisak",
});

export default function ListPage() {
  const index = getIndex();
  const category = new Map(index.groups.map((g) => [g.slug, g.category]));
  const groups = cardGroups().map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    category: category.get(g.slug) ?? "",
    unit_label: g.unit_label,
    image: g.image,
  }));
  const basket = getBaskets()?.baskets[0];
  return (
    <Container>
      <Breadcrumbs items={[{ href: "/", label: "Начало" }, { label: "Моят списък" }]} />
      <ShoppingList
        groups={groups}
        chainNames={chainNames()}
        dataDate={index.data_date}
        starter={basket ? { name: basket.name, groups: basket.groups } : null}
        popular={POPULAR_GROUPS}
      />
    </Container>
  );
}
