"use client";

// Product cards for the city selected in the header (home and category pages).
import { inPrep } from "@/lib/format";
import { placeLabel, topChainsBySlug, type CardGroup, type CardMap } from "@/lib/selectors";
import { kzpCityUrl } from "@/lib/sources";
import { LoadNotice } from "./LoadNotice";
import { useCity, useCityData } from "./city";
import { CardsByCategory, CheckIcon, ExternalIcon } from "./ProductCard";

export function CityProductCards({
  categories,
  groups,
  initialKey,
  initial,
  chainNames,
  headingId,
  title = "Най-ниски цени",
}: {
  categories: { slug: string; name: string; groups: string[] }[];
  groups: CardGroup[];
  initialKey: string;
  initial: CardMap;
  chainNames: Record<string, string>;
  headingId: string;
  title?: string;
}) {
  const { cities, cityName } = useCity();
  const slugs = groups.map((g) => g.slug);
  const { key, data, status } = useCityData(initialKey, initial, (s) => topChainsBySlug(s, slugs));
  const shownName = placeLabel(key, cities.find((c) => c.k === key)?.n ?? key);

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={headingId} className="text-2xl font-bold tracking-tight sm:text-3xl">
            {title} {inPrep(shownName)} {shownName}
          </h2>
          <p className="text-muted">Трите най-евтини вериги за всеки продукт, по цена за кг, л или брой.</p>
        </div>
        <a
          href={kzpCityUrl(key)}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-best px-4 text-sm font-semibold text-primary no-underline ring-1 ring-primary/30 hover:ring-primary"
        >
          <CheckIcon />
          Всички цени са от КЗП — провери
          <ExternalIcon />
          <span className="sr-only">(официалния сайт „Колко струва“, нов раздел)</span>
        </a>
      </div>
      <LoadNotice status={status} cityName={cityName} />
      <div aria-busy={status === "loading"} className={status === "loading" ? "opacity-60 transition-opacity" : ""}>
        <CardsByCategory
          categories={categories}
          groups={groups}
          data={data}
          chainNames={chainNames}
          placeKey={key}
          placeName={shownName}
          idPrefix={headingId}
        />
      </div>
    </section>
  );
}
