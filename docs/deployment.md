# Deployment (free setup)

Cost: **0 €/month.** The only optional cost is a `.bg` domain (~25–40 €/year).

```
GitHub Actions (cron, 3× daily)          GitHub repository                 Cloudflare Pages
download KZP archive  ──►  build JSON ──► commit data/ + apps/web/public/data ──► build apps/web ──► https://<project>.pages.dev
```

## 1. GitHub (one-time, ~10 min)

1. Create a free account at https://github.com if you don't have one.
2. Create a new repository, e.g. `cenitednes`.
   - **Public** gives unlimited free Actions minutes, and the code becomes visible, which suits a transparent public project.
   - **Private** works too: the daily job uses ~100–150 of the 2,000 free minutes per month.
3. Push this folder to it. The coordinator (Claude) can prepare the first commit; you only need to give the repository URL.
4. Repository → Settings → Actions → General → Workflow permissions: **Read and write permissions** (lets the daily job commit new prices).
5. Actions tab → enable workflows. Run **Update prices** once by hand (Run workflow) to check it works.

## 2. Cloudflare Pages (one-time, ~10 min)

1. Create a free account at https://dash.cloudflare.com.
2. Workers & Pages → Create → Pages → **Connect to Git** → pick the repository.
3. Build settings:
   - Framework preset: Next.js (Static HTML Export)
   - Root directory: `apps/web`
   - Build command: `npm run build`
   - Build output directory: `out`
   - Environment variables: `NODE_VERSION` = `24` (as in `apps/web/.nvmrc`) and `NEXT_PUBLIC_ADMIN_REPO` = `<owner>/<repository>` (pre-fills the admin login)
4. Save and deploy. Each commit from the daily job then triggers a new build automatically. The free plan allows 500 builds/month; we use ~90.

## 3. Admin page: reviewing suspicious prices

`https://<site>/admin` lists prices far from their group's median (see `review.json` in
`docs/site-data-contract.md`). Extreme ones are hidden from the site until you approve them.

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   Repository access: only this repository. Permissions: **Contents: Read and write**, nothing else. Set an expiry (e.g. 90 days).
2. Open `/admin`, enter `<owner>/<repository>` and the token. The token stays in that browser
   (session only, unless you tick „Запомни ме“) and is sent only to api.github.com.
3. Approve / reject, then **Запази и обнови сайта**. That commits `config/review_decisions.json`; the push starts
   the *Update prices* workflow, which re-runs the newest date with the decisions, and Cloudflare Pages
   publishes the result. Usually under 10 minutes.

The page itself is public (it only shows a login form), but it can do nothing without a token that has write
access to the repository. For an extra lock, put `/admin*` behind Cloudflare Zero Trust → Access (free for up to 50 users).

## 4. Own domain (optional)

Buy `cenitednes.bg` (or similar) from any .bg registrar. Then: Cloudflare Pages → project → Custom domains → add the domain and follow the DNS instructions. SSL is automatic and free.

## Daily schedule

The `.github/workflows/update-prices.yml` workflow runs at 11:30, 14:00 and 18:00 UTC (13:30, 16:00 and 20:00 Sofia time in winter). KZP accepts retailer files until 12:00 Sofia time. Running three times is safe: if nothing changed, nothing is committed. If KZP hasn't published yet, the run ends without error and the next one picks the data up.

GitHub may delay scheduled runs by some minutes at busy times. That is harmless here.

## Things to know about the free plans

- In a public repository, GitHub disables scheduled workflows after 60 days without repository activity. The daily data commits count as activity.
- The KZP site keeps only the last 14 days of archives. The history the site needs is kept in `data/history` in the repository. The original ZIP files are not archived in the free setup.
- If you later want all ~46,000 articles, full-text search or per-store pages, move to the PostgreSQL setup in `infrastructure/` on a small VPS (~8–20 €/month).
