// Tiles for the 10 biggest cities, linking to their city pages (/grad/{slug}).
import Link from "next/link";
import { chainsText, plural } from "@/lib/format";
import type { IndexCity } from "@/lib/types";
import { PinIcon } from "./city";

export interface BigCityTile {
  city: IndexCity;
  /** chain that is cheapest in the most product groups there, with its count */
  leader: { name: string; wins: number } | null;
}

export function BigCities({ tiles, headingId, title = "Цените в големите градове" }: { tiles: BigCityTile[]; headingId: string; title?: string }) {
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div>
        <h2 id={headingId} className="text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
        <p className="text-muted">Коя верига е най-евтина във всеки от 10-те най-големи града.</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {tiles.map(({ city, leader }) => (
          <li key={city.ekatte}>
            <Link
              href={`/grad/${city.slug}`}
              className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-bg p-4 no-underline shadow-card transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lift"
            >
              <div>
                <p className="flex items-center gap-1.5 text-lg leading-tight font-bold text-ink group-hover:text-primary">
                  <PinIcon className="size-4 shrink-0 text-primary" />
                  {city.name}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {chainsText(city.chains)} · {plural(city.stores, "магазин", "магазина")}
                </p>
              </div>
              {leader && leader.wins > 0 && (
                <p className="mt-auto rounded-xl bg-soft px-3 py-2 text-sm leading-snug text-ink">
                  <span className="block text-xs text-muted">Най-често най-евтина</span>
                  <strong className="font-bold text-primary">{leader.name}</strong>{" "}
                  <span className="text-muted">· {plural(leader.wins, "продукт", "продукта")}</span>
                </p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
