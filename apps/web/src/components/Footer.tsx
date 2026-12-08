import Link from "next/link";
import { KZP_OPENDATA_URL, SITE_NAME } from "@/lib/config";
import { formatDate } from "@/lib/format";

export function Footer({ dataDate }: { dataDate: string }) {
  return (
    <footer className="mt-16 border-t border-line bg-bg2">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm text-muted sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-base font-semibold text-ink">{SITE_NAME}</p>
          <p>Независим проект. Не е официален сайт на КЗП.</p>
          <p>
            Източник:{" "}
            <a href={KZP_OPENDATA_URL} className="text-primary underline" rel="noopener">
              КЗП — „Колко струва“, отворени данни
            </a>
            , данни към {formatDate(dataDate)}.
          </p>
        </div>
        <nav aria-label="Допълнителна навигация">
          <ul className="grid grid-cols-2 gap-1">
            {[
              ["/products", "Всички продукти"],
              ["/stores", "Магазини"],
              ["/methodology", "Методология"],
              ["/about", "Относно"],
            ].map(([href, label]) => (
              <li key={href}>
                <Link href={href!} className="inline-flex min-h-11 items-center text-ink underline hover:text-primary">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
