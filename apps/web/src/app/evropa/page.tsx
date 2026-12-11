import Link from "next/link";
import { DiffChart, type DiffRow } from "@/components/eu/DiffChart";
import { Container } from "@/components/ui";
import { chainNames, getEurope, getGroup, getIndex } from "@/lib/data";
import { SHARED_CHAINS, abroadOffer, bgChainBest, country, median, sameChainCompare, signedPct } from "@/lib/europe";
import { formatDate, formatUnitPrice } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Същите продукти в Хърватия — сравнение на цените в магазините",
  description:
    "Хляб, мляко, яйца, олио, месо и още: най-ниската цена в Lidl и Kaufland в България и в Хърватия, по официалните дневни ценови листи на хърватските вериги и данните на КЗП.",
  path: "/evropa",
});

function Stat({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/25">
      <dt className="text-sm">{label}</dt>
      <dd className="tabular text-4xl leading-tight font-bold">{value}</dd>
      <dd className="text-sm">{note}</dd>
    </div>
  );
}

export default function EuropePage() {
  const index = getIndex();
  const hr = country(getEurope(), "HR");
  const names = chainNames();
  if (!hr) {
    return (
      <Container className="py-10">
        <h1 className="text-4xl font-bold">Цените в Европа</h1>
        <p className="mt-4 rounded-xl bg-bg2 p-4">Сравнението ще се появи след следващото обновяване на данните.</p>
      </Container>
    );
  }

  const rows = index.groups
    .map((g) => {
      const group = getGroup(g.slug);
      const cmp = sameChainCompare(group, hr, g.slug);
      return { g, group, cmp };
    })
    .filter((x) => x.group && hr.groups[x.g.slug]);
  const compared = rows.filter((x) => x.cmp);
  const diffs = compared.map((x) => x.cmp!.diff);
  const bgCheaper = diffs.filter((d) => d > 0.02).length;
  const hrCheaper = diffs.filter((d) => d < -0.02).length;
  const med = median(diffs);
  const chart: DiffRow[] = compared
    .map((x) => ({ ...x.cmp!, name: x.g.name, unitLabel: x.g.unit_label }))
    .sort((a, b) => b.diff - a.diff);
  const perChain = SHARED_CHAINS.map((ch) => {
    const d = rows
      .map((x) => {
        const b = bgChainBest(x.group, ch);
        const a = abroadOffer(hr, x.g.slug, ch);
        return b && a ? a.unit_price / b.chain.min_unit_price - 1 : null;
      })
      .filter((v): v is number => v !== null);
    return { ch, n: d.length, bgCheaper: d.filter((v) => v > 0.02).length, med: median(d) };
  });

  return (
    <>
      <section className="bg-primary text-white">
        <Container className="space-y-5 py-10">
          <p className="font-semibold tracking-wide uppercase">Европа · магазини</p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">Същите продукти в Хърватия</h1>
          <p className="max-w-3xl text-lg">
            Хърватия също плаща в евро и там също продават Lidl и Kaufland. Сравняваме най-ниската цена за кг, л или брой в тези две вериги у нас и в {hr.city}, по официалните им ценови листи от {formatDate(hr.date)}.
          </p>
          {med !== null && (
            <dl className="grid gap-3 sm:grid-cols-3">
              <Stat value={`${bgCheaper} от ${compared.length}`} label="По-евтино в България" note="продукта (разлика над 2 %)" />
              <Stat value={`${hrCheaper}`} label="По-евтино в Хърватия" note="продукта" />
              <Stat value={signedPct(med)} label="Типична разлика" note="колко повече се плаща в Хърватия (медиана)" />
            </dl>
          )}
        </Container>
      </section>

      <Container className="space-y-12 py-10">
        <section aria-labelledby="diff" className="space-y-4">
          <div>
            <h2 id="diff" className="text-2xl font-bold">
              С колко е по-скъпо или по-евтино в Хърватия
            </h2>
            <p className="mt-1 text-muted">
              Най-ниската цена в Lidl или Kaufland в Хърватия спрямо най-ниската цена в Lidl или Kaufland в България, за един и същ вид продукт (не непременно една и съща марка). Посочете ред за двете цени.
            </p>
          </div>
          <DiffChart rows={chart} countryName={hr.name} chainNames={names} />
        </section>

        <section aria-labelledby="chains" className="space-y-3">
          <h2 id="chains" className="text-2xl font-bold">
            Една и съща верига в двете държави
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {perChain.map((c) => (
              <li key={c.ch} className="rounded-2xl border border-line p-4">
                <p className="text-lg font-bold">{names[c.ch] ?? c.ch}</p>
                <p>
                  По-евтино в България при <strong>{c.bgCheaper} от {c.n}</strong> продукта, които веригата продава и в двете държави.
                </p>
                {c.med !== null && (
                  <p className="text-muted">Типична разлика: в Хърватия {signedPct(c.med)}.</p>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="table" className="space-y-3">
          <h2 id="table" className="text-2xl font-bold">
            Всички продукти
          </h2>
          <p className="text-muted">Цена за 1 кг, л или брой. „—“: веригата няма подходящ продукт в данните за деня.</p>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="bg-bg2 text-left">
                <tr>
                  <th className="p-2">Продукт</th>
                  <th className="p-2 text-right">Lidl БГ</th>
                  <th className="p-2 text-right">Lidl ХР</th>
                  <th className="p-2 text-right">Kaufland БГ</th>
                  <th className="p-2 text-right">Kaufland ХР</th>
                  <th className="p-2 text-right">Konzum ХР</th>
                  <th className="p-2 text-right">Разлика</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ g, group, cmp }) => {
                  const cell = (v: number | null | undefined) => (
                    <td className="tabular p-2 text-right whitespace-nowrap">{v ? formatUnitPrice(v, g.unit_label) : "—"}</td>
                  );
                  return (
                    <tr key={g.slug} className="border-t border-line">
                      <th scope="row" className="p-2 text-left font-normal">
                        <Link href={`/product/${g.slug}`} className="font-semibold">
                          {g.name}
                        </Link>
                        {hr.groups[g.slug]?.note && <span className="block text-xs text-muted">ХР: {hr.groups[g.slug]?.note}</span>}
                      </th>
                      {cell(bgChainBest(group, "lidl")?.chain.min_unit_price)}
                      {cell(abroadOffer(hr, g.slug, "lidl")?.unit_price)}
                      {cell(bgChainBest(group, "kaufland")?.chain.min_unit_price)}
                      {cell(abroadOffer(hr, g.slug, "kaufland")?.unit_price)}
                      {cell(abroadOffer(hr, g.slug, "konzum")?.unit_price)}
                      <td className="tabular p-2 text-right font-semibold whitespace-nowrap">{cmp ? signedPct(cmp.diff) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="how" className="space-y-3">
          <h2 id="how" className="text-2xl font-bold">
            Откъде са цените
          </h2>
          <p>
            От 2025 г. всяка верига в Хърватия е длъжна всеки ден да публикува на сайта си пълния ценоразпис на всеки свой магазин. Всеки ден четем по един
            такъв файл на верига за магазин в {hr.city}:
          </p>
          <ul className="space-y-2">
            {hr.chains.map((c) => (
              <li key={c.chain} className="rounded-xl bg-bg2 p-3">
                <strong>{c.name}</strong>, {c.store} — {c.articles.toLocaleString("bg-BG")} артикула, {formatDate(c.date)}.{" "}
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="underline">
                  Официален ценоразпис (CSV) ↗
                </a>
              </li>
            ))}
          </ul>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>
              Българските цени са най-ниските във веригата от всички нейни магазини в страната (данни на КЗП „Колко струва“ от {formatDate(index.data_date)}).
              Хърватските са от един магазин в {hr.city}; големите вериги там имат почти еднакви цени в цялата страна.
            </li>
            <li>Сравняваме един и същ вид продукт по цена за кг, л или брой — не непременно една и съща марка или разфасовка.</li>
            <li>Хърватските имена на продуктите се разпознават по наши правила; ако видите грешно съпоставен продукт, пишете ни.</li>
            <li>Подготвяме същото сравнение и с Румъния, Германия, Испания и Италия.</li>
          </ul>
          <p>
            <Link href="/zashto" className="font-semibold text-primary underline">
              Защо цените са такива — инфлация и изкупни цени в 6 държави →
            </Link>
          </p>
        </section>
      </Container>
    </>
  );
}
