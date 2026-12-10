// Large tiles for the 10 biggest cities, linking to their city pages (/grad/{slug}).
import Link from "next/link";
import { chainsText, plural } from "@/lib/format";
import type { IndexCity } from "@/lib/types";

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
        <h2 id={headingId} className="text-2xl font-bold sm:text-3xl">
          {title}
        </h2>
        <p className="text-muted">Отделна страница за всеки от 10-те най-големи града: всички продукти и коя верига е най-евтина.</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
        {tiles.map(({ city, leader }) => (
          <li key={city.ekatte}>
            <Link
              href={`/grad/${city.slug}`}
              className="group flex h-full flex-col justify-between gap-4 rounded-2xl bg-gradient-to-br from-primary to-accent p-4 text-white sm:p-5 no-underline shadow-sm transition hover:shadow-lg hover:brightness-110"
            >
              <div>
                <p className="text-xl leading-tight font-bold sm:text-2xl">{city.name}</p>
                <p className="text-sm text-white">
                  {chainsText(city.chains)} · {plural(city.stores, "магазин", "магазина")}
                </p>
              </div>
              <div className="space-y-1">
                {leader && leader.wins > 0 && (
                  <p className="text-sm leading-snug">
                    Най-често най-евтина: <strong className="font-bold">{leader.name}</strong>
                    <span className="block text-white">
                      в {plural(leader.wins, "продукт", "продукта")}
                    </span>
                  </p>
                )}
                <p className="font-semibold underline decoration-white/50 underline-offset-4 group-hover:decoration-white">
                  Виж цените <span aria-hidden="true">→</span>
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
