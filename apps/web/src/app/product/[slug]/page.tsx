import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductAbroad } from "@/components/eu/ProductAbroad";
import { ProductWhy } from "@/components/eu/ProductWhy";
import { AddToListButton } from "@/components/list";
import { ProductView } from "@/components/ProductView";
import { Breadcrumbs, Container } from "@/components/ui";
import { chainEntities, chainNames, defaultCityKey, getEu, getEurope, getGroup, getGroupMeta, getHistory, getIndex, productImageFor } from "@/lib/data";
import { formatDate, formatUnitPrice, unitWord } from "@/lib/format";
import { buildPlaceView } from "@/lib/product";
import { pageMeta } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getIndex().groups.map((g) => ({ slug: g.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const g = getGroupMeta(slug);
  if (!g) return {};
  const min = g.national?.min_unit_price ?? null;
  return pageMeta({
    title: `${g.name} — цени по вериги`,
    description: `${g.description}: сравнение на цените по вериги и градове в България${
      min !== null ? `, от ${formatUnitPrice(min, g.unit_label)}` : ""
    }. Данни на КЗП към ${formatDate(getIndex().data_date)}.`,
    path: `/product/${slug}`,
  });
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const index = getIndex();
  const meta = getGroupMeta(slug);
  if (!meta) notFound();
  const group = getGroup(slug);
  const key = defaultCityKey();
  const history = getHistory(slug, key); // only the default area is embedded in the HTML
  const initial = buildPlaceView(group, history, key);
  const dataDate = group?.data_date ?? index.data_date;
  const image = productImageFor(slug);

  return (
    <Container className="space-y-8">
      <div>
        <Breadcrumbs
          items={[
            { href: "/", label: "Начало" },
            { href: `/category/${meta.category_slug}`, label: meta.category },
            { label: meta.name },
          ]}
        />
        <div className="flex flex-wrap items-center gap-4">
          {image && (
            <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-soft sm:size-20">
              <Image src={image} alt="" width={64} height={64} className="size-11 sm:size-14" priority />
            </div>
          )}
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{meta.name}</h1>
            <p className="mt-0.5 text-muted sm:text-lg">{meta.description}</p>
          </div>
          <div className="w-full sm:ml-auto sm:w-auto">
            <AddToListButton slug={meta.slug} name={meta.name} variant="full" />
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">
          Сравняваме по цена за 1 {meta.unit_label} ({unitWord(meta.unit)}), за да са сравними различните разфасовки.
        </p>
      </div>

      <ProductView
        meta={{ slug: meta.slug, kzp_category: meta.kzp_category, name: meta.name, unit: meta.unit, unit_label: meta.unit_label }}
        initial={initial}
        chainNames={chainNames()}
        chainEntities={chainEntities()}
        dataDate={dataDate}
      />

      <ProductAbroad europe={getEurope()} group={group} meta={meta} />

      <ProductWhy eu={getEu()} slug={slug} />

      <aside aria-label="Източник и уговорки" className="space-y-2 rounded-2xl bg-soft p-5 text-sm">
        <p>
          <strong>Източник:</strong>{" "}
          <a href={index.source.url} className="text-primary underline" rel="noopener">
            КЗП
          </a>
          , данни към {formatDate(dataDate)}.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Цените в магазина може да се различават от публикуваните. Проверявайте етикета на място.</li>
          <li>За промоционалните цени може да има условия (карта за лоялност, количество, срок).</li>
          <li>
            Сравняваме сходни продукти от една група (ниво 2), а не непременно една и съща марка. Различните разфасовки
            се сравняват по цена за {meta.unit_label}{meta.unit_label.endsWith(".") ? "" : "."}{" "}
            <Link href="/methodology" className="text-primary underline">
              Повече за методологията
            </Link>
          </li>
        </ul>
      </aside>
    </Container>
  );
}
