import Link from "next/link";
import { Breadcrumbs, Container, DataDateLine } from "@/components/ui";
import { getIndex } from "@/lib/data";
import { chainsText, formatUnitPrice } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Всички продукти",
  description: "Всички продуктови групи, за които сравняваме цените по вериги и градове: млечни продукти, хляб, яйца, основни храни, плодове, зеленчуци и др.",
  path: "/products",
});

export default function ProductsPage() {
  const index = getIndex();
  const bySlug = new Map(index.groups.map((g) => [g.slug, g]));
  return (
    <Container className="space-y-8">
      <div>
        <Breadcrumbs items={[{ href: "/", label: "Начало" }, { label: "Продукти" }]} />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Всички продукти</h1>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          {index.groups.length} продуктови групи по категории. Цените „от“ са най-ниските в цялата страна; в страницата на
          всеки продукт можете да изберете град.
        </p>
        <div className="mt-2">
          <DataDateLine dataDate={index.data_date} source={index.source} />
        </div>
      </div>
      {index.categories.map((c) => (
        <section key={c.slug} aria-labelledby={`cat-${c.slug}`}>
          <h2 id={`cat-${c.slug}`} className="mb-3 text-2xl font-bold">
            <Link href={`/category/${c.slug}`} className="text-ink no-underline hover:text-primary hover:underline">
              {c.name}
            </Link>
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {c.groups.map((slug) => {
              const g = bySlug.get(slug);
              if (!g) return null;
              return (
                <li key={slug}>
                  <Link
                    href={`/product/${slug}`}
                    className="flex h-full min-h-20 flex-col rounded-lg border border-line px-4 py-3 no-underline hover:border-primary hover:bg-bg2"
                  >
                    <span className="font-semibold text-primary underline">{g.name}</span>
                    <span className="text-sm text-muted">{g.description}</span>
                    <span className="tabular mt-1 text-sm text-ink">
                      {g.national && g.national.min_unit_price !== null
                        ? `от ${formatUnitPrice(g.national.min_unit_price, g.unit_label)} · ${chainsText(g.national.chains)}`
                        : "няма актуални цени"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Container>
  );
}
