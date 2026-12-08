"use client";

// City selection: one client context for the whole site.
// - Initial value on the server and in the first client render = the default city (София),
//   so the static HTML always contains real rows for it.
// - After hydration: ?city= in the URL wins, then localStorage, then the default.
// - Changing the city stores it in localStorage and mirrors it into ?city=<slug> (replaceState,
//   no navigation), so links can be shared.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CITY_STORAGE_KEY, NATIONAL_KEY, NATIONAL_NAME, SITE_DATA_BASE } from "@/lib/config";
import type { PlaceSummary } from "@/lib/types";

/** Compact city record sent to the browser. */
export interface CityOption {
  /** EKATTE code (or NATIONAL_KEY) */
  k: string;
  /** URL slug */
  s: string;
  /** display name */
  n: string;
  /** true for the biggest cities shown first */
  top?: boolean;
}

interface CityContextValue {
  cityKey: string;
  cityName: string;
  defaultKey: string;
  cities: CityOption[];
  setCity: (key: string) => void;
  /** URL prefix for groups/ and history/ JSON */
  dataBase: string;
  version: string;
}

const CityContext = createContext<CityContextValue | null>(null);

const NATIONAL_ALIASES = new Set([NATIONAL_KEY, "national", "bulgaria", "all"]);

function readStored(): string | null {
  try {
    return window.localStorage.getItem(CITY_STORAGE_KEY);
  } catch {
    return null;
  }
}
function writeStored(key: string) {
  try {
    window.localStorage.setItem(CITY_STORAGE_KEY, key);
  } catch {
    /* private mode / storage disabled: the URL still carries the city */
  }
}

export function CityProvider({
  cities,
  defaultKey,
  dataBase,
  version,
  children,
}: {
  cities: CityOption[];
  defaultKey: string;
  dataBase: string;
  version: string;
  children: React.ReactNode;
}) {
  const [cityKey, setCityKey] = useState(defaultKey);
  const pathname = usePathname();

  const all = useMemo<CityOption[]>(() => [{ k: NATIONAL_KEY, s: NATIONAL_KEY, n: NATIONAL_NAME }, ...cities], [cities]);
  const resolve = useCallback(
    (value: string | null | undefined): CityOption | undefined => {
      if (!value) return undefined;
      const v = value.trim().toLowerCase();
      if (NATIONAL_ALIASES.has(v)) return all[0];
      return all.find((c) => c.k === v || c.s === v || c.k === v.padStart(5, "0"));
    },
    [all],
  );
  const slugOf = useCallback((key: string) => all.find((c) => c.k === key)?.s ?? key, [all]);

  // first client render → pick up URL / localStorage
  useEffect(() => {
    const fromUrl = resolve(new URLSearchParams(window.location.search).get("city"));
    const chosen = fromUrl ?? resolve(readStored());
    if (chosen) {
      setCityKey(chosen.k);
      if (fromUrl) writeStored(fromUrl.k);
    }
  }, [resolve]);

  // keep ?city= in the address bar in sync (also after client-side navigation)
  useEffect(() => {
    const url = new URL(window.location.href);
    const want = cityKey === defaultKey ? null : slugOf(cityKey);
    if ((url.searchParams.get("city") ?? null) === want) return;
    if (want) url.searchParams.set("city", want);
    else url.searchParams.delete("city");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [cityKey, pathname, defaultKey, slugOf]);

  const setCity = useCallback(
    (key: string) => {
      const c = resolve(key);
      if (!c) return;
      setCityKey(c.k);
      writeStored(c.k);
    },
    [resolve],
  );

  const value = useMemo<CityContextValue>(
    () => ({
      cityKey,
      cityName: all.find((c) => c.k === cityKey)?.n ?? cityKey,
      defaultKey,
      cities: all,
      setCity,
      dataBase,
      version,
    }),
    [cityKey, all, defaultKey, setCity, dataBase, version],
  );
  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}

export function useCity(): CityContextValue {
  const ctx = useContext(CityContext);
  if (!ctx) throw new Error("useCity must be used inside <CityProvider>");
  return ctx;
}

/** Native <select> (most robust, accessible and keyboard friendly control for ~170 options). */
export function CitySelect({ id, compact }: { id: string; compact?: boolean }) {
  const { cityKey, cities, setCity } = useCity();
  const national = cities[0]!;
  const top = cities.filter((c) => c.top);
  const rest = cities.filter((c) => c.k !== NATIONAL_KEY && !c.top).sort((a, b) => a.n.localeCompare(b.n, "bg"));
  return (
    <div className={compact ? "flex items-center gap-2" : "flex flex-col gap-1"}>
      <label htmlFor={id} className={compact ? "text-sm font-medium text-muted" : "font-medium"}>
        {compact ? "Град" : "Населено място"}
      </label>
      <select
        id={id}
        value={cityKey}
        onChange={(e) => setCity(e.target.value)}
        className="min-h-11 max-w-[14rem] rounded-md border border-control bg-bg px-3 py-2 text-base text-ink"
      >
        <option value={national.k}>{national.n}</option>
        {top.length > 0 && (
          <optgroup label="Големи градове">
            {top.map((c) => (
              <option key={c.k} value={c.k}>
                {c.n}
              </option>
            ))}
          </optgroup>
        )}
        {rest.length > 0 && (
          <optgroup label="Други населени места">
            {rest.map((c) => (
              <option key={c.k} value={c.k}>
                {c.n}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

// ---------- per-city derived summaries (site-data/cities/{key}.json) ----------

const summaryCache = new Map<string, Promise<PlaceSummary>>();
export function fetchPlaceSummary(key: string, version: string): Promise<PlaceSummary> {
  let p = summaryCache.get(key);
  if (!p) {
    p = fetch(`${SITE_DATA_BASE}/cities/${encodeURIComponent(key)}.json?v=${version}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<PlaceSummary>;
    });
    p.catch(() => summaryCache.delete(key));
    summaryCache.set(key, p);
  }
  return p;
}

export type LoadStatus = "ready" | "loading" | "error";

/**
 * Data for the selected city. `initial` is the server-rendered slice for `initialKey`;
 * for any other city the place summary is fetched and passed through `select`.
 */
export function useCityData<T>(initialKey: string, initial: T, select: (s: PlaceSummary) => T) {
  const { cityKey, version } = useCity();
  const [state, setState] = useState<{ key: string; data: T; status: LoadStatus }>({
    key: initialKey,
    data: initial,
    status: "ready",
  });
  const selectRef = useRef(select);
  selectRef.current = select;

  useEffect(() => {
    if (cityKey === initialKey) {
      setState({ key: initialKey, data: initial, status: "ready" });
      return;
    }
    let alive = true;
    setState((s) => ({ ...s, status: "loading" }));
    fetchPlaceSummary(cityKey, version)
      .then((summary) => alive && setState({ key: cityKey, data: selectRef.current(summary), status: "ready" }))
      .catch(() => alive && setState((s) => ({ ...s, status: "error" })));
    return () => {
      alive = false;
    };
  }, [cityKey, initialKey, initial, version]);

  return state;
}
