"use client";

// Accessible combobox (WAI-ARIA 1.2 "list autocomplete") over the product groups.
// Filtering is client-side over ~41 names; see src/lib/search.ts for Cyrillic/Latin tolerance.
// Without JavaScript the form simply opens the full product list.
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { searchGroups, type Searchable } from "@/lib/search";

export function ProductSearch({ groups }: { groups: Searchable[] }) {
  const router = useRouter();
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const hintId = `${uid}-hint`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const results = useMemo(() => searchGroups(groups, query, 8), [groups, query]);
  const expanded = open && query.trim().length > 0;

  const go = (slug: string) => {
    setOpen(false);
    router.push(`/product/${slug}`);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i + 1) % results.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i <= 0 ? results.length - 1 : i - 1) : -1));
    } else if (e.key === "Enter") {
      const pick = results[active >= 0 ? active : 0];
      if (expanded && pick) {
        e.preventDefault();
        go(pick.slug);
      }
    } else if (e.key === "Escape") {
      if (expanded) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      } else {
        setQuery("");
      }
    }
  };

  return (
    <form action="/products" role="search" onSubmit={(e) => e.preventDefault()} className="relative">
      <label htmlFor={inputId} className="mb-2 block text-lg font-semibold">
        Търси продукт
      </label>
      <div className="relative">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <input
          id={inputId}
          name="q"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          aria-describedby={hintId}
          autoComplete="off"
          spellCheck={false}
          placeholder="напр. мляко, хляб, olio, yaytsa"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className="min-h-14 w-full rounded-lg border-2 border-control bg-bg py-3 pl-12 pr-4 text-lg text-ink placeholder:text-muted"
        />
      </div>
      <p id={hintId} className="mt-1 text-sm text-muted">
        Пишете на кирилица или латиница. Със стрелките избирате, с Enter отваряте.
      </p>
      <ul
        id={listId}
        role="listbox"
        aria-label="Намерени продукти"
        hidden={!expanded}
        className="absolute z-20 mt-1 max-h-96 w-full overflow-auto rounded-lg border border-line bg-bg py-1 shadow-lg"
      >
        {results.map((g, i) => (
          <li
            key={g.slug}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => go(g.slug)}
            onMouseEnter={() => setActive(i)}
            className={`cursor-pointer px-4 py-3 ${i === active ? "bg-bg2 outline-2 -outline-offset-2 outline-accent" : ""}`}
          >
            <span className="block font-semibold text-ink">{g.name}</span>
            <span className="block text-sm text-muted">
              {g.description} · {g.category}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="sr-only">
        {expanded ? (results.length ? `${results.length} намерени продукта` : "Няма намерени продукти") : ""}
      </p>
      {expanded && results.length === 0 && (
        <p className="absolute z-20 mt-1 w-full rounded-lg border border-line bg-bg px-4 py-3 text-muted shadow-lg">
          Няма продукт „{query}“. Вижте <Link href="/products" className="text-primary underline">всички продукти</Link>.
        </p>
      )}
    </form>
  );
}
