"use client";

// „Моят списък“: product groups the visitor plans to buy, kept only in this browser (localStorage).
// One shared store for the whole page (useSyncExternalStore), also kept in sync across tabs.
// The server snapshot is always the empty list, so the static HTML and the first client render match.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const KEY = "cenitednes.list";
const EMPTY: string[] = [];
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: string[]) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage disabled: the list still works until the page is closed */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useShoppingList() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  const has = useCallback((slug: string) => list.includes(slug), [list]);
  const add = useCallback((...slugs: string[]) => write([...new Set([...read(), ...slugs])]), []);
  const remove = useCallback((slug: string) => write(read().filter((s) => s !== slug)), []);
  const toggle = useCallback((slug: string) => (read().includes(slug) ? remove(slug) : add(slug)), [add, remove]);
  const clear = useCallback(() => write([]), []);
  return { list, has, add, remove, toggle, clear };
}

export function ListIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" />
    </svg>
  );
}

/** Add / remove one product group. `icon`: round button for cards; `full`: labelled pill for the product page. */
export function AddToListButton({ slug, name, variant = "icon" }: { slug: string; name: string; variant?: "icon" | "full" }) {
  const { has, toggle } = useShoppingList();
  const inList = has(slug);
  const [said, setSaid] = useState("");
  const onClick = () => {
    toggle(slug);
    setSaid(inList ? `${name} е премахнат от списъка` : `${name} е добавен в списъка`);
  };
  const live = (
    <span role="status" className="sr-only">
      {said}
    </span>
  );
  if (variant === "full") {
    return (
      <>
        <button
          type="button"
          aria-pressed={inList}
          onClick={onClick}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold transition ${
            inList ? "bg-best text-primary ring-1 ring-primary/40 hover:ring-primary" : "bg-primary text-white shadow-card hover:bg-accent"
          }`}
        >
          {inList ? <CheckMark /> : <Plus />}
          {inList ? "В моя списък" : "Добави в списъка"}
        </button>
        {live}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-pressed={inList}
        onClick={onClick}
        title={inList ? "Премахни от моя списък" : "Добави в моя списък"}
        className={`grid size-10 shrink-0 place-items-center rounded-full transition ${
          inList ? "bg-primary text-white hover:bg-accent" : "bg-soft text-primary ring-1 ring-line hover:ring-primary"
        }`}
      >
        <span className="sr-only">
          {inList ? "Премахни" : "Добави"} {name} {inList ? "от" : "в"} моя списък
        </span>
        {inList ? <CheckMark /> : <Plus />}
      </button>
      {live}
    </>
  );
}

function Plus() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="tabular grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs leading-5 font-bold text-white">{n}</span>
  );
}

/** Header link to /spisak with the number of items (from `sm` up; phones get the floating bar). */
export function ListHeaderLink() {
  const { list } = useShoppingList();
  const active = usePathname() === "/spisak";
  return (
    <Link
      href="/spisak"
      aria-current={active ? "page" : undefined}
      className={`relative hidden min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.95rem] font-medium no-underline sm:inline-flex ${
        active ? "bg-best text-primary" : "text-ink hover:bg-soft hover:text-primary"
      }`}
    >
      <ListIcon className="text-primary" />
      <span>Списък</span>
      {list.length > 0 && (
        <>
          <Count n={list.length} />
          <span className="sr-only"> продукта</span>
        </>
      )}
    </Link>
  );
}

/** Phones: a floating shortcut to the list once it has something in it (not on the list page itself). */
export function ListFloatingBar() {
  const { list } = useShoppingList();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || list.length === 0 || pathname === "/spisak") return null;
  return (
    <>
    {/* room at the end of the page so the bar never covers the footer */}
    <div aria-hidden="true" className="h-20 sm:hidden" />
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden">
      <Link
        href="/spisak"
        className="pointer-events-auto flex min-h-12 w-full max-w-sm items-center gap-3 rounded-full bg-ink px-5 font-semibold text-white no-underline shadow-lift"
      >
        <ListIcon />
        <span className="flex-1">Моят списък</span>
        <span className="tabular rounded-full bg-white/15 px-2 py-0.5 text-sm">{list.length}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
    </>
  );
}
