import Link from "next/link";
import { KZP_OPENDATA_URL, SITE_NAME, TAGLINE } from "@/lib/config";
import { formatDate } from "@/lib/format";
import { LogoMark, NAV } from "./nav";

const MORE = [
  { href: "/spisak", label: "Моят списък" },
  { href: "/methodology", label: "Методология" },
  { href: "/about", label: "Относно" },
];

export function Footer({ dataDate }: { dataDate: string }) {
  const links = [{ href: "/", label: "Начало" }, ...NAV.filter((n) => n.href !== "/about"), ...MORE];
  return (
    <footer className="mt-20 border-t border-line bg-soft">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm text-muted md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-base font-extrabold text-ink">
            <LogoMark className="size-7" />
            {SITE_NAME}
          </p>
          <p className="max-w-sm">{TAGLINE} Независим проект. Не е официален сайт на КЗП.</p>
          <p>
            Източник:{" "}
            <a href={KZP_OPENDATA_URL} className="text-primary underline" rel="noopener">
              КЗП — „Колко струва“, отворени данни
            </a>
            , данни към {formatDate(dataDate)}.
          </p>
        </div>
        <nav aria-label="Всички страници">
          <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-flex min-h-10 items-center text-ink no-underline hover:text-primary hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
