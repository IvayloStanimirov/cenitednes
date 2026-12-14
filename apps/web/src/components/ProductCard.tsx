// Product-group card: illustration, the 3 cheapest chains in a place, and a link to the same
// comparison on the official KZP site. No hooks: rendered by server pages (city pages) and by
// the client wrapper that follows the selected city (CityProductCards).
import Image from "next/image";
import Link from "next/link";
import { formatPrice, formatUnitPrice } from "@/lib/format";
import type { CardGroup, CardMap, CardPrices } from "@/lib/selectors";
import { kzpCompareUrl } from "@/lib/sources";
import { AddToListButton } from "./list";
import { StaleBadge } from "./ui";

export function ExternalIcon() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="inline-block shrink-0">
      <path d="M5 2H2v8h8V7M7 1h4v4M11 1 5.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" className="inline-block shrink-0">
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="m4.8 8.2 2.1 2.1 4.3-4.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** „Провери в КЗП“: the same comparison on kolkostruva.bg (opens in a new tab). */
export function KzpLink({
  kzpCategory,
  placeKey,
  label = "Провери в КЗП",
  context,
}: {
  kzpCategory: number;
  placeKey: string;
  label?: string;
  /** what is being checked, for screen readers (e.g. the product name) */
  context?: string;
}) {
  return (
    <a
      href={kzpCompareUrl(kzpCategory, placeKey)}
      target="_blank"
      rel="noopener"
      className="inline-flex min-h-11 items-center gap-1.5 font-medium text-primary underline decoration-primary/40 hover:decoration-primary"
    >
      <CheckIcon />
      {label}
      <ExternalIcon />
      <span className="sr-only">
        {context ? ` – ${context}` : ""} (официалния сайт „Колко струва“ на КЗП, нов раздел)
      </span>
    </a>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
        rank === 1 ? "bg-primary text-white" : "bg-bg text-ink ring-1 ring-line"
      }`}
    >
      {rank}
    </span>
  );
}

export function ProductCard({
  group,
  prices,
  chainNames,
  placeKey,
  placeName,
  citySlug,
  headingLevel = 3,
}: {
  group: CardGroup;
  prices: CardPrices | null;
  chainNames: Record<string, string>;
  placeKey: string;
  placeName: string;
  /** appended as ?city= to the product link (city pages) */
  citySlug?: string;
  headingLevel?: 2 | 3 | 4;
}) {
  const H = `h${headingLevel}` as "h2" | "h3" | "h4";
  const href = `/product/${group.slug}${citySlug ? `?city=${citySlug}` : ""}`;
  const ul = group.unit_label;
  return (
    <article className="flex h-full flex-col rounded-2xl border border-line bg-bg shadow-card transition hover:border-primary/40 hover:shadow-lift">
      <div className="flex items-center gap-3 p-4 pb-3">
        <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-soft">
          {group.image ? (
            <Image src={group.image} alt="" width={40} height={40} className="size-10" />
          ) : (
            <span aria-hidden="true" className="text-2xl font-bold text-muted">
              {group.name.slice(0, 1)}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <H className="text-lg leading-tight font-bold">
            <Link href={href} className="text-ink no-underline hover:text-primary hover:underline">
              {group.name}
            </Link>
          </H>
          <p className="text-sm text-muted">{group.description}</p>
        </div>
        <div className="ml-auto self-start">
          <AddToListButton slug={group.slug} name={group.name} />
        </div>
      </div>

      {prices ? (
        <>
          {prices.allStale && (
            <p className="px-4 pb-2 text-sm">
              <StaleBadge date={prices.top[0]!.data_date} /> <span className="text-muted">няма актуални цени</span>
            </p>
          )}
          <ol className="flex-1 space-y-0.5 px-2" aria-label={`Най-ниски цени: ${group.name}, ${placeName}`}>
            {prices.top.map((c, i) => (
              <li
                key={c.chain}
                className={`flex items-start gap-3 rounded-xl px-2 py-2 ${i === 0 && !prices.allStale ? "bg-best" : ""}`}
              >
                <RankBadge rank={i + 1} />
                <div className="min-w-0 flex-1">
                  <p className="leading-tight font-semibold">
                    <span className="sr-only">{i + 1}. </span>
                    {chainNames[c.chain] ?? c.chain}
                  </p>
                  <p className="truncate text-xs text-muted" title={c.offer.name}>
                    {c.offer.name}
                  </p>
                </div>
                <div className="tabular shrink-0 text-right">
                  <p className={`leading-tight font-bold whitespace-nowrap ${i === 0 && !prices.allStale ? "text-primary" : ""}`}>
                    {formatUnitPrice(c.offer.unit_price, ul)}
                  </p>
                  <p className="text-xs whitespace-nowrap text-muted">
                    {formatPrice(c.offer.price)} · {c.offer.qty_label}
                    {c.offer.promo && <span className="font-semibold text-up"> · промо</span>}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="flex-1 border-t border-line px-4 py-4 text-sm text-muted">Няма данни за {placeName}.</p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 border-t border-line px-4 py-1 text-sm">
        <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-primary no-underline hover:underline">
          {prices && prices.chains > 1 ? `Всички ${prices.chains} вериги` : "Подробно"}
          <span aria-hidden="true">&nbsp;→</span>
        </Link>
        <KzpLink kzpCategory={group.kzp_category} placeKey={placeKey} context={`${group.name}, ${placeName}`} />
      </div>
    </article>
  );
}

/** Cards grouped by category, with a jump list. Pure: the caller supplies the place's data. */
export function CardsByCategory({
  categories,
  groups,
  data,
  chainNames,
  placeKey,
  placeName,
  citySlug,
  idPrefix,
}: {
  categories: { slug: string; name: string; groups: string[] }[];
  groups: CardGroup[];
  data: CardMap;
  chainNames: Record<string, string>;
  placeKey: string;
  placeName: string;
  citySlug?: string;
  idPrefix: string;
}) {
  const bySlug = new Map(groups.map((g) => [g.slug, g]));
  return (
    <div className="space-y-10">
      {categories.length > 1 && (
        <nav aria-label="Категории" className="sticky top-16 z-30 -mx-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-md">
          <ul className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-wrap">
            {categories.map((c) => (
              <li key={c.slug} className="shrink-0">
                <a
                  href={`#${idPrefix}-${c.slug}`}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-bg px-3.5 text-sm font-medium whitespace-nowrap text-ink no-underline transition hover:border-primary hover:bg-best hover:text-primary"
                >
                  {c.name}
                  <span className="tabular rounded-full bg-soft px-1.5 text-xs text-muted">{c.groups.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {categories.map((c) => (
        <section key={c.slug} aria-labelledby={`${idPrefix}-${c.slug}`}>
          <h3 id={`${idPrefix}-${c.slug}`} className="mb-4 text-xl font-bold tracking-tight">
            {c.name}
          </h3>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.groups.map((slug) => {
              const g = bySlug.get(slug);
              if (!g) return null;
              return (
                <li key={slug}>
                  <ProductCard
                    group={g}
                    prices={data[slug] ?? null}
                    chainNames={chainNames}
                    placeKey={placeKey}
                    placeName={placeName}
                    citySlug={citySlug}
                    headingLevel={4}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
