import Link from "next/link";
import { BasketCompare, type BasketCategory } from "@/components/eu/BasketCompare";
import { CheaperPricier } from "@/components/eu/CheaperPricier";
import { EuroSplit, type EuroSplitItem } from "@/components/eu/EuroSplit";
import { FARM_SHELF, FarmToShelfCard, farmCost } from "@/components/eu/FarmToShelf";
import { InflationExplorer, type InflationItem } from "@/components/eu/InflationExplorer";
import { PriceLevelChart } from "@/components/eu/PriceLevelChart";
import { SupplyChainTable } from "@/components/eu/SupplyChain";
import { ThenAndNow, type ThenNowItem } from "@/components/eu/ThenAndNow";
import { Container } from "@/components/ui";
import { getEu, getIndex } from "@/lib/data";
import { BG, EU, annualChange, annualSeries, changeSince, countryNames, formatPct, latest, monthLong, newestMonth } from "@/lib/eu";
import { formatDate, formatPrice } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Защо цените са такива? Храните в България и Европа",
  description:
    "Колко скъпа е храната в България спрямо Германия, Испания, Италия, Хърватия и Румъния, колко поскъпна и колко получава производителят. По официални данни на Евростат и Европейската комисия.",
  path: "/zashto",
});

const CHART_FROM = "2020-01";
/** products offered in „Тогава и сега“, in this order */
const THEN_NOW: [code: string, label: string][] = [
  ["CP011", "Всички храни"],
  ["CP011131", "Хляб"],
  ["CP01141", "Прясно мляко"],
  ["CP01148", "Яйца"],
  ["CP01145", "Сирене"],
  ["CP01151", "Олио"],
  ["CP011222", "Свинско"],
  ["CP011224", "Пилешко"],
  ["CP011751", "Картофи"],
  ["CP01181", "Захар"],
  ["CP01220", "Кафе"],
];

function Simple({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4 rounded-3xl border border-line p-5 shadow-sm sm:p-7">
      <h3 id={id} className="text-2xl font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Stat({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/25">
      <dt className="text-sm">{label}</dt>
      <dd className="tabular text-4xl leading-tight font-bold">{value}</dd>
      <dd className="text-sm">{note}</dd>
    </div>
  );
}

export default function WhyPage() {
  const eu = getEu();
  const index = getIndex();
  if (!eu) {
    return (
      <Container className="py-10">
        <h1 className="text-4xl font-bold">Защо цените са такива?</h1>
        <p className="mt-4 rounded-xl bg-bg2 p-4">Данните на Евростат ще се появят след следващото обновяване.</p>
      </Container>
    );
  }
  const names = countryNames(eu);
  const countries = eu.countries;
  const groupsBySlug = new Map(index.groups.map((g) => [g.slug, g]));

  // --- price levels
  const pli = eu.pli;
  const food = pli?.categories.find((c) => c.code === "A010101");
  const priciest = pli?.categories
    .filter((c) => c.code.length > 7 && c.values.BG !== undefined)
    .sort((a, b) => b.values.BG! - a.values.BG!)[0];
  const above = (pli?.categories ?? []).filter((c) => c.code.length > 7 && (c.values.BG ?? 0) > 100);
  const priciestRank = priciest
    ? Object.values(priciest.values).filter((v) => v > priciest.values.BG!).length + 1
    : null;

  // --- inflation
  const hicp = eu.hicp;
  // price rises are counted from January of the current year (the year of the newest month; while that is
  // January itself, from January a year earlier, so that there is always something to compare)
  const lastYear = Number((hicp?.last_period ?? "").slice(0, 4));
  const SINCE = `${hicp?.last_period?.endsWith("-01") ? lastYear - 1 : lastYear}-01`;
  const items: InflationItem[] = (hicp?.items ?? [])
    .map((it) => ({
      code: it.code,
      name: it.name,
      bg: annualSeries(it.series[BG], CHART_FROM),
      eu: annualSeries(it.series[EU], CHART_FROM),
      table: countries
        .map((c) => {
          const a = annualChange(it.series[c.code]);
          return { code: c.code, name: c.name, annual: a?.pct ?? null, month: a?.month ?? null, since: changeSince(it.series[c.code], SINCE) };
        })
        .filter((r) => r.annual !== null || r.since !== null),
    }))
    .filter((i) => i.bg.length > 0);
  const foodHicp = hicp?.items.find((i) => i.code === "CP011");
  const foodSinceBg = changeSince(foodHicp?.series[BG], SINCE);
  const foodSinceEu = changeSince(foodHicp?.series[EU], SINCE);
  const fastest = items
    .filter((i) => i.code !== "CP011")
    .map((i) => ({ i, since: i.table.find((r) => r.code === BG)?.since ?? null }))
    .filter((x) => x.since !== null)
    .sort((a, b) => b.since! - a.since!)
    .slice(0, 3);

  // --- farm
  const milk = eu.farm.find((f) => f.key === "raw-milk");
  const milkRef = milk ? newestMonth(milk.series) : null;
  const milkBg = milk ? latest(milk.series[BG], milkRef) : null;
  const milkDe = milk ? latest(milk.series.DE, milkRef) : null;
  const dairy = pli?.categories.find((c) => c.code === "A01010104");
  // only products Bulgaria reports at least one supply-chain step for
  const chain = eu.supply_chain.filter((it) => it.stages.some((st) => latest(st.series[BG], newestMonth(st.series))));
  const cards = FARM_SHELF.map((l) => ({ l, farm: eu.farm.find((f) => f.key === l.farm) })).filter(
    (x): x is { l: (typeof FARM_SHELF)[number]; farm: NonNullable<typeof x.farm> } => !!x.farm,
  );

  // --- simple widgets
  const levelRows = (pli?.categories ?? [])
    .filter((c) => (c.code.length > 7 || c.code === "A010102") && c.values.BG !== undefined)
    .map((c) => ({ name: c.name, bg: c.values.BG! }));
  const basket: BasketCategory[] = (pli?.categories ?? []).map((c) => ({
    code: c.code,
    label: c.code === "A010101" ? "Цялата храна" : c.name,
    values: c.values,
  }));
  const thenNow: ThenNowItem[] = THEN_NOW.flatMap(([code, label]) => {
    const it = hicp?.items.find((i) => i.code === code);
    const bgSince = changeSince(it?.series[BG], SINCE);
    const euSince = changeSince(it?.series[EU], SINCE);
    return bgSince === null ? [] : [{ code, label, bg: 10 * (1 + bgSince / 100), eu: euSince === null ? null : 10 * (1 + euSince / 100) }];
  });
  const thenNowMonth = foodHicp?.series[BG]?.at(-1)?.[0] ?? hicp?.last_period ?? null;
  const euroSplit: EuroSplitItem[] = cards.flatMap(({ l, farm }) => {
    const cost = farmCost(l, farm);
    const med = groupsBySlug.get(l.group)?.national?.median_unit_price;
    const cents = cost && med ? Math.round((cost.value / med) * 100) : null;
    return cents !== null && cents >= 1 && cents <= 99
      ? [{ key: l.farm, label: l.short, what: l.what, producer: l.producer, cents }]
      : [];
  });

  return (
    <>
      <section className="-mt-6 bg-gradient-to-br from-primary to-accent py-10 text-white">
        <Container className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Защо цените са такива?</h1>
            <p className="max-w-3xl text-lg">
              Храните в България до Германия, Испания, Италия, Хърватия и Румъния: колко са скъпи, колко поскъпнаха и
              колко получава производителят. По официалните данни на Евростат и Европейската комисия.
            </p>
          </div>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {food?.values.BG !== undefined && (
              <Stat value={`${Math.round(food.values.BG)} %`} label="Храната в България" note={`от средното ниво в ЕС (${pli!.year})`} />
            )}
            {priciest && (
              <Stat
                value={`${Math.round(priciest.values.BG!)} %`}
                label={priciest.name}
                note={priciestRank === 1 ? `най-скъпи от 6-те държави (ЕС = 100)` : `${priciestRank}-о място от 6 държави (ЕС = 100)`}
              />
            )}
            {foodSinceBg !== null && (
              <Stat
                value={formatPct(foodSinceBg, 1)}
                label={`Поскъпване на храните от ${monthLong(SINCE)}`}
                note={foodSinceEu !== null ? `средно в ЕС: ${formatPct(foodSinceEu, 1)}` : ""}
              />
            )}
          </dl>
        </Container>
      </section>

      <Container className="space-y-14 py-10">
        <section aria-labelledby="short-heading" className="space-y-6">
          <div>
            <h2 id="short-heading" className="text-2xl font-bold sm:text-3xl">
              Накратко
            </h2>
            <p className="text-muted">Четири прости отговора. Подробните графики и таблици са по-долу.</p>
          </div>
          {levelRows.length > 0 && (
            <Simple id="s-level" title="Кое е по-евтино и кое по-скъпо от Европа?">
              <CheaperPricier rows={levelRows} year={pli!.year} />
            </Simple>
          )}
          {basket.length > 0 && (
            <Simple id="s-basket" title="Една и съща кошница в различните държави">
              <BasketCompare categories={basket} countries={countries} year={pli!.year} />
            </Simple>
          )}
          {thenNow.length > 0 && thenNowMonth && (
            <Simple id="s-then" title="Колко поскъпна храната тази година?">
              <ThenAndNow items={thenNow} sinceLabel={monthLong(SINCE)} nowLabel={monthLong(thenNowMonth)} />
            </Simple>
          )}
          {euroSplit.length > 0 && (
            <Simple id="s-euro" title="Колко от 1 евро стига до производителя?">
              <EuroSplit items={euroSplit} />
            </Simple>
          )}
        </section>

        <div className="border-t-2 border-line pt-10">
          <h2 className="text-3xl font-bold sm:text-4xl">Подробно</h2>
          <p className="text-muted">Всички данни, графики и таблици по държави.</p>
        </div>

        <section aria-labelledby="facts-heading" className="space-y-3">
          <h2 id="facts-heading" className="text-2xl font-bold sm:text-3xl">
            Какво показват данните
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-lg">
            {foodSinceBg !== null && foodSinceEu !== null && (
              <li>
                От {monthLong(SINCE)} до {monthLong(hicp!.last_period)} храните в България са поскъпнали с{" "}
                <strong>{formatPct(foodSinceBg, 1)}</strong>, средно в ЕС — с {formatPct(foodSinceEu, 1)}.
                {fastest.length > 0 && (
                  <> Най-много: {fastest.map((f) => `${f.i.name.toLowerCase()} (${formatPct(f.since, 1)})`).join(", ")}.</>
                )}
              </li>
            )}
            {milkBg && milkDe && dairy?.values.BG !== undefined && dairy.values.DE !== undefined && (
              <li>
                Фермерите в България получават за суровото мляко почти колкото в Германия ({formatPrice(milkBg.value)} срещу{" "}
                {formatPrice(milkDe.value)} за кг), но млякото, сиренето и яйцата в магазина са на{" "}
                <strong>{Math.round(dairy.values.BG)} %</strong> от средното ниво в ЕС, а в Германия — на{" "}
                {Math.round(dairy.values.DE)} %. Разликата се натрупва след фермата: в преработката, търговията и ДДС.
              </li>
            )}
            {food?.values.BG !== undefined && (
              <li>
                Като цяло храната в България е по-евтина от средното за ЕС ({Math.round(food.values.BG)} %)
                {above.length > 0 ? (
                  <>
                    , но не и: {above.map((c) => `${c.name.toLowerCase()} (${Math.round(c.values.BG!)} %)`).join(", ")}.
                  </>
                ) : (
                  "."
                )}
              </li>
            )}
          </ul>
        </section>

        {pli && (
          <section aria-labelledby="level-heading" className="space-y-4">
            <div>
              <h2 id="level-heading" className="text-2xl font-bold sm:text-3xl">
                Колко скъпа е храната спрямо ЕС
              </h2>
              <p className="text-muted">
                Ценово равнище през {pli.year}: средното за ЕС е 100. Под 100 е по-евтино, над 100 — по-скъпо. Сравняват се
                едни и същи кошници продукти във всички държави.
              </p>
            </div>
            <PriceLevelChart rows={pli.categories} countries={countries} year={pli.year} />
          </section>
        )}

        {items.length > 0 && (
          <section aria-labelledby="infl-heading" className="space-y-4">
            <div>
              <h2 id="infl-heading" className="text-2xl font-bold sm:text-3xl">
                Колко поскъпнаха храните
              </h2>
              <p className="text-muted">
                С колко процента цените са по-високи от същия месец година по-рано (официалната инфлация, ХИПЦ). Последен
                месец: {monthLong(hicp!.last_period)}.
              </p>
            </div>
            <InflationExplorer items={items} initial="CP011" sinceLabel={monthLong(SINCE)} />
          </section>
        )}

        {cards.length > 0 && (
          <section aria-labelledby="farm-heading" className="space-y-4">
            <div>
              <h2 id="farm-heading" className="text-2xl font-bold sm:text-3xl">
                От фермата до рафта
              </h2>
              <p className="text-muted">
                Колко получава производителят за суровината и колко плащаме ние за готовия продукт в България. Цената на
                рафта е от данните на КЗП към {formatDate(index.data_date)}.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {cards.map(({ l, farm }) => (
                <FarmToShelfCard key={l.farm} link={l} farm={farm} group={groupsBySlug.get(l.group)} countryNames={names} />
              ))}
            </div>
          </section>
        )}

        {chain.length > 0 && (
          <section aria-labelledby="chain-heading" className="space-y-4">
            <div>
              <h2 id="chain-heading" className="text-2xl font-bold sm:text-3xl">
                Плодове и зеленчуци: цената по пътя до магазина
              </h2>
              <p className="text-muted">
                Цената за кг при фермера, след сортиране и пакетиране, когато магазинът купува и когато продава — там, където
                държавата подава такива данни на Европейската комисия.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {chain.map((it) => (
                <SupplyChainTable key={it.key} item={it} countries={countries.filter((c) => c.code !== EU)} />
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="src-heading" className="space-y-2 rounded-3xl bg-bg2 p-5 text-sm sm:p-6">
          <h2 id="src-heading" className="text-lg font-bold">
            Източници и бележки
          </h2>
          <ul className="list-disc space-y-1 pl-5">
            {eu.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} rel="noopener" className="text-primary underline">
                  {s.name}
                </a>
              </li>
            ))}
            <li>Цените в магазина са от отворените данни на КЗП „Колко струва“ — най-ниската и средната цена в страната.</li>
            <li>
              Изкупните цени са за суровината (сурово мляко, кланичен труп, пшеница), а не за готовия продукт. Връзката е
              приблизителна и служи за ориентир.
            </li>
            <li>Обновено: {formatDate(eu.generated_at.slice(0, 10))}.</li>
          </ul>
          <p>
            <Link href="/methodology" className="text-primary underline">
              Как сравняваме цените
            </Link>
          </p>
        </section>
      </Container>
    </>
  );
}
