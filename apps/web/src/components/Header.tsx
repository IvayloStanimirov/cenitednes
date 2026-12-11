import Link from "next/link";
import { SITE_NAME, TAGLINE } from "@/lib/config";
import { CitySelect } from "./city";

const NAV = [
  { href: "/products", label: "Продукти" },
  { href: "/grad", label: "Градове" },
  { href: "/koshnitsa", label: "Кошница" },
  { href: "/zashto", label: "Защо?" },
  { href: "/evropa", label: "Европа" },
  { href: "/stores", label: "Магазини" },
  { href: "/about", label: "Относно" },
];

export function Header() {
  return (
    <header className="border-b border-line bg-bg">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <Link href="/" className="mr-auto flex flex-col rounded-sm no-underline">
          <span className="text-xl font-bold tracking-tight text-primary">{SITE_NAME}</span>
          <span className="text-sm text-muted">{TAGLINE}</span>
        </Link>
        <nav aria-label="Основна навигация" className="order-3 w-full sm:order-none sm:w-auto">
          <ul className="flex flex-wrap gap-x-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  className="inline-flex min-h-11 items-center rounded-md px-2 font-medium sm:px-3 text-ink no-underline hover:bg-bg2 hover:text-primary"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <CitySelect id="city-header" compact />
      </div>
    </header>
  );
}
