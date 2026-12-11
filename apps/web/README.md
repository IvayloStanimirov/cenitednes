# Цените днес — web (apps/web)

Static website for comparing prices of ~41 core product groups across chains and cities in Bulgaria.
Next.js 15 (App Router) + TypeScript (strict) + Tailwind CSS 4, exported as plain static files (`output: "export"`).
No server, database, API, analytics or third-party scripts.

## Commands

```sh
npm ci            # install exact pinned versions
npm run dev       # http://localhost:3000 (next.config.ts runs scripts/prepare-data.mjs first)
npm run build     # next build (runs prepare-data via next.config.ts) → static site in out/
npm start         # preview out/ on http://localhost:3000 (tiny Node static server, clean URLs + 404)
npm run lint      # eslint
npm run typecheck # tsc --noEmit
npm run fixture   # regenerate the demo fixture in fixtures/data/ (deterministic)
```

## Cloudflare Pages settings

| Setting | Value |
|---|---|
| Root directory | `apps/web` |
| Build command | `npm run build` |
| Build output directory | `out` |
| Node version | 24 (`.nvmrc`; or set `NODE_VERSION=24`). Node ≥ 20.9 works. |
| Environment variables (optional, build time) | `NEXT_PUBLIC_SITE_URL` — canonical origin, default `https://cenitednes.pages.dev` |

`public/_headers` sets caching: `/_next/static/*` immutable for 1 year; HTML, `/data/*` and `/site-data/*`
`max-age=300, must-revalidate`; plus basic security headers and a CSP (`'unsafe-inline'` scripts are needed by
Next's inline RSC payload). The 404 page is `out/404.html`, which Pages serves automatically.

## Data

The daily data job (GitHub Actions, `services/ingestion`) owns `public/data/` completely (it replaces the whole
directory and deletes anything else written there) following
[`docs/site-data-contract.md`](../../docs/site-data-contract.md) **v2**. This app **only reads** it; everything the
web build generates goes to `public/site-data/`.

- If `public/data/index.json` exists, the build uses the real data.
- Otherwise it uses the invented **demo fixture** in `fixtures/data/` (contract v2: 8 groups, 8 cities incl. two
  „Бяла“ in different oblasts, one of them with only a stale chain, 8 chains incl. a stale BILLA, 4 days of history). Demo builds show a red „Демо данни“ banner on every page, set `noindex` and a
  `Disallow: /` robots.txt, so they can never pass for real prices.
- `SITE_DATA_SOURCE=fixture npm run build` forces the fixture even when real data exists (testing).

`scripts/prepare-data.mjs` runs before every build/dev (called from `next.config.ts`, so any `next build` command works) and writes the git-ignored `public/site-data/`:

- `cities/{ekatte}.json` and `cities/bg.json` — for one place, every group's cheapest offer per chain (derived from
  the group files). Used by the home, category and store pages when the visitor switches city.
- `demo/groups`, `demo/history` — fixture builds only: a copy of the fixture so the browser can fetch it like `/data/`.

### How pages get their data

Pages are generated at build time from the JSON with `fs` (`src/lib/data.ts`). The static HTML contains full tables
for the default city (София, EKATTE 68134). The city is client state (`src/components/city.tsx`):

1. `?city=<slug|ekatte|bg>` in the URL wins, then `localStorage["cenitednes.city"]`, then София.
2. Changing the city stores it in localStorage and mirrors it into `?city=` with `history.replaceState`.
3. Components then fetch only what they need: product page → `/data/groups/{slug}.json` + `/data/history/{slug}/{ekatte}.json`
   (a 404 means "no history for this area"; `/data/history/{slug}/national.json` is fetched only when the chart's
   „Цяла България“ toggle is used);
   home / category / store → `/site-data/cities/{key}.json`. Responses are cached in memory; a `?v=` token from
   `generated_at` busts the CDN cache after each daily update.

## Structure

```
src/app/                 pages: / · /products · /category/[slug] · /product/[slug] · /stores · /store/[slug]
                         /about · /methodology · not-found · robots.ts · sitemap.ts
src/components/          city.tsx (context, selector, per-city fetch) · ProductView · PriceHistoryChart (SVG)
                         CheapestTable · StoreOffers · ProductSearch (ARIA combobox) · Header · Footer · ui
src/lib/                 types.ts (contract v1) · data.ts (build-time loader) · format.ts (bg-BG €)
                         search.ts (Cyrillic/Latin/шльокавица) · selectors.ts · product.ts · derive.ts · seo.ts
scripts/                 prepare-data.mjs · generate-fixture.mjs · serve-out.mjs
fixtures/data/           demo fixture (contract v1)
```

## Accessibility notes

`lang="bg"`, skip link, visible focus rings, native `<select>` for the city, labelled controls, real `<table>`s with
`<caption>` and `<th scope>`, the cheapest row is labelled „Най-ниска“ (not colour only), stale chains get
„данни от {дата}“ and never get „Най-ниска“ (v2: stale chains are excluded from summaries), promo prices show the struck regular price plus the text „Промоция“. The price-history chart is an
inline SVG with `<title>/<desc>`, legend, dashed line styles per chain, gaps for missing days and the full data as a
table under „Данните от графиката като таблица“.
