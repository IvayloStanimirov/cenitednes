import Image from "next/image";
import Link from "next/link";
import { Breadcrumbs, Container, DataDateLine } from "@/components/ui";
import { getIndex, productImageFor } from "@/lib/data";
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
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Всички продукти</h1>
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
          <h2 id={`cat-${c.slug}`} className="mb-3 text-xl font-bold tracking-tight sm:text-2xl">
            <Link href={`/category/${c.slug}`} className="text-ink no-underline hover:text-primary hover:underline">
              {c.name}
            </Link>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {c.groups.map((slug) => {
              const g = bySlug.get(slug);
              if (!g) return null;
              const img = productImageFor(slug);
              return (
                <li key={slug}>
                  <Link
                    href={`/product/${slug}`}
                    className="group flex h-full items-center gap-3 rounded-2xl border border-line bg-bg p-3 no-underline shadow-card transition hover:border-primary/50 hover:shadow-lift"
                  >
                    <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-soft">
                      {img && <Image src={img} alt="" width={36} height={36} className="size-9" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink group-hover:text-primary group-hover:underline">{g.name}</span>
                      <span className="block truncate text-sm text-muted">{g.description}</span>
                      <span className="tabular mt-0.5 block text-sm">
                        {g.national && g.national.min_unit_price !== null ? (
                          <>
                            от <strong className="text-primary">{formatUnitPrice(g.national.min_unit_price, g.unit_label)}</strong>
                            <span className="text-muted"> · {chainsText(g.national.chains)}</span>
                          </>
                        ) : (
                          <span className="text-muted">няма актуални цени</span>
                        )}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-muted group-hover:text-primary">→</span>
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
