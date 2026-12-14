"use client";

// Sticky one-row header: logo, main navigation (wide screens), city selector, and a menu button that
// opens the navigation on phones and tablets. Without JavaScript the menu button does nothing, but every
// page is also linked from the footer.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/config";
import { CitySelect } from "./city";
import { ListHeaderLink } from "./list";
import { LogoMark, NAV } from "./nav";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // close the menu after navigating, and with Escape
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4">
        <Link href="/" className="mr-auto flex shrink-0 items-center gap-2 rounded-lg no-underline">
          <LogoMark className="size-8" />
          <span className="text-lg font-extrabold tracking-tight whitespace-nowrap text-ink max-[379px]:sr-only">
            {SITE_NAME.split(" ")[0]} <span className="text-primary">{SITE_NAME.split(" ").slice(1).join(" ")}</span>
          </span>
        </Link>

        <nav aria-label="Основна навигация" className="hidden xl:block">
          <ul className="flex items-center gap-0.5">
            {NAV.map((n) => {
              const active = isActive(pathname, n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-10 items-center rounded-full px-2.5 text-[0.95rem] font-medium no-underline transition-colors ${
                      active ? "bg-best text-primary" : "text-ink hover:bg-soft hover:text-primary"
                    }`}
                  >
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <ListHeaderLink />
        <CitySelect id="city-header" variant="pill" />

        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-soft xl:hidden"
        >
          <span className="sr-only">{open ? "Затвори менюто" : "Меню"}</span>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>

      <nav
        id="mobile-nav"
        aria-label="Основна навигация"
        hidden={!open}
        className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-bg xl:hidden"
      >
        <ul className="mx-auto grid max-w-6xl gap-1 px-4 py-3 sm:grid-cols-2">
          <li>
            <Link
              href="/"
              aria-current={pathname === "/" ? "page" : undefined}
              className={`flex min-h-12 flex-col justify-center rounded-xl px-3 py-2 no-underline ${pathname === "/" ? "bg-best" : "hover:bg-soft"}`}
            >
              <span className="font-semibold text-ink">Начало</span>
              <span className="text-sm text-muted">Най-ниските цени днес</span>
            </Link>
          </li>
          <li>
            <Link
              href="/spisak"
              aria-current={pathname === "/spisak" ? "page" : undefined}
              className={`flex min-h-12 flex-col justify-center rounded-xl px-3 py-2 no-underline ${pathname === "/spisak" ? "bg-best" : "hover:bg-soft"}`}
            >
              <span className="font-semibold text-ink">Моят списък</span>
              <span className="text-sm text-muted">Къде е най-евтино за вашите покупки</span>
            </Link>
          </li>
          {NAV.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 flex-col justify-center rounded-xl px-3 py-2 no-underline ${active ? "bg-best" : "hover:bg-soft"}`}
                >
                  <span className={`font-semibold ${active ? "text-primary" : "text-ink"}`}>{n.label}</span>
                  <span className="text-sm text-muted">{n.hint}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
