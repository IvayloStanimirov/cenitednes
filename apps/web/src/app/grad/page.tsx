import Link from "next/link";
import { BigCities } from "@/components/BigCities";
import { Breadcrumbs, Container } from "@/components/ui";
import { bigCities, bigCityTiles, getCities } from "@/lib/data";
import { chainsText, regionLabel } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Цените по градове",
  description: "Най-ниските цени на основни стоки в 10-те най-големи града на България и във всички населени места с данни от КЗП.",
  path: "/grad",
});

export default function CitiesPage() {
  const big = new Set(bigCities().map((c) => c.ekatte));
  const rest = getCities()
    .filter((c) => !big.has(c.ekatte))
    .sort((a, b) => a.name.localeCompare(b.name, "bg") || a.region.localeCompare(b.region, "bg"));
  return (
    <Container className="space-y-12 pb-10">
      <div>
        <Breadcrumbs items={[{ href: "/", label: "Начало" }, { label: "Градове" }]} />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Цените по градове</h1>
      </div>
      <BigCities tiles={bigCityTiles()} headingId="big-heading" title="Големите градове" />
      <section aria-labelledby="all-heading" className="space-y-3">
        <h2 id="all-heading" className="text-2xl font-bold">
          Всички населени места ({rest.length})
        </h2>
        <p className="text-muted">Отваря началната страница с цените за избраното място.</p>
        <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((c) => (
            <li key={c.ekatte} className="border-b border-line">
              <Link href={`/?city=${c.slug}`} className="flex min-h-11 items-baseline justify-between gap-2 py-2 no-underline">
                <span className="font-medium text-primary underline">{c.name}</span>
                <span className="text-right text-sm text-muted">
                  {regionLabel(c.region)} · {chainsText(c.chains)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Container>
  );
}
