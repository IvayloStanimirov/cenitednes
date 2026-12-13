import Link from "next/link";
import { DiffChart, type DiffRow } from "@/components/eu/DiffChart";
import { Container } from "@/components/ui";
import { chainNames, getEurope, getGroup, getIndex } from "@/lib/data";
import {
  abroadOffer,
  bgChainBest,
  countries,
  currencyName,
  inCountry,
  isNational,
  median,
  sameChainCompare,
  sharedChainsOf,
  signedPct,
} from "@/lib/europe";
import { formatDate, formatUnitPrice } from "@/lib/format";
import type { EuropeCountry, GroupFile, IndexGroup } from "@/lib/types";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Същите продукти в Хърватия, Сърбия и Румъния — сравнение на цените в магазините",
  description:
    "Хляб, мляко, яйца, олио, месо и още: най-ниската цена в Lidl и Kaufland в България, Хърватия, Сърбия и Румъния, по официалните ценови листи на веригите и данните на КЗП.",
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

const ABBR: Record<string, string> = { HR: "ХР", RS: "СР", RO: "РО" };

/** "CSV", "PDF" … from the file's address, for the link text. */
function fileKind(url: string): string {
  const ext = url.split(/[?#]/)[0]!.split(".").pop()?.toUpperCase() ?? "";
  return ["CSV", "PDF", "XML", "XLSX", "ZIP"].includes(ext) ? ` (${ext})` : "";
}

interface Row {
  g: IndexGroup;
  group: GroupFile | null;
  cmp: ReturnType<typeof sameChainCompare>;
}

function summarize(c: EuropeCountry, groups: IndexGroup[]) {
  const rows: Row[] = groups
    .map((g) => {
      const group = getGroup(g.slug);
      return { g, group, cmp: sameChainCompare(group, c, g.slug) };
    })
    .filter((x) => x.group && c.groups[x.g.slug]);
  const compared = rows.filter((x) => x.cmp);
  const diffs = compared.map((x) => x.cmp!.diff);
  return {
    rows,
    compared,
    bgCheaper: diffs.filter((d) => d > 0.02).length,
    abroadCheaper: diffs.filter((d) => d < -0.02).length,
    med: median(diffs),
  };
}

function chainList(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} и ${names[names.length - 1]}` : (names[0] ?? "");
}

function CountrySection({ c, groups, names }: { c: EuropeCountry; groups: IndexGroup[]; names: Record<string, string> }) {
  const { rows, compared, bgCheaper, abroadCheaper, med } = summarize(c, groups);
  const shared = sharedChainsOf(c);
  const sharedNames = chainList(shared.map((ch) => names[ch] ?? ch));
  const abbr = ABBR[c.code] ?? c.code;
  const chart: DiffRow[] = compared
    .map((x) => ({ ...x.cmp!, name: x.g.name, unitLabel: x.g.unit_label }))
    .sort((a, b) => b.diff - a.diff);
  const perChain = shared.map((ch) => {
    const d = rows
      .map((x) => {
        const b = bgChainBest(x.group, ch);
        const a = abroadOffer(c, x.g.slug, ch);
        return b && a ? a.unit_price / b.chain.min_unit_price - 1 : null;
      })
      .filter((v): v is number => v !== null);
    return { ch, n: d.length, bgCheaper: d.filter((v) => v > 0.02).length, med: median(d) };
  });
  // table columns: per chain of the country, the Bulgarian price first when the chain also sells here
  const cols = c.chains.flatMap((x) =>
    shared.includes(x.chain)
      ? [
          { key: `bg-${x.chain}`, label: `${x.name} БГ`, chain: x.chain, bg: true },
          { key: `ab-${x.chain}`, label: `${x.name} ${abbr}`, chain: x.chain, bg: false },
        ]
      : [{ key: `ab-${x.chain}`, label: `${x.name} ${abbr}`, chain: x.chain, bg: false }],
  );

  return (
    <section id={c.code.toLowerCase()} aria-labelledby={`${c.code}-h`} className="scroll-mt-24 space-y-10">
      <div className="space-y-3">
        <h2 id={`${c.code}-h`} className="text-3xl font-bold">
          България и {c.name}
        </h2>
        <p className="text-lg">
          Най-ниската цена в {sharedNames} у нас и {inCountry(c)} ({isNational(c) ? "цени за цялата страна" : c.city}), по официалните ценови листи от {formatDate(c.date)}.
          {c.currency && (
            <>
              {" "}
              Цените {inCountry(c)} са в {currencyName(c.currency.code)}, превърнати в евро по официалния курс от{" "}
              {formatDate(c.currency.date)}: 1 € = {c.currency.per_eur.toLocaleString("bg-BG", { maximumFractionDigits: 4 })}{" "}
              {currencyName(c.currency.code, "per")}.
            </>
          )}
        </p>
        {med !== null && (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-best p-4">
              <dt className="text-sm">По-евтино в България</dt>
              <dd className="tabular text-3xl font-bold">
                {bgCheaper} от {compared.length}
              </dd>
              <dd className="text-sm text-muted">продукта (разлика над 2 %)</dd>
            </div>
            <div className="rounded-2xl bg-bg2 p-4">
              <dt className="text-sm">По-евтино {inCountry(c)}</dt>
              <dd className="tabular text-3xl font-bold">{abroadCheaper}</dd>
              <dd className="text-sm text-muted">продукта</dd>
            </div>
            <div className="rounded-2xl bg-bg2 p-4">
              <dt className="text-sm">Типична разлика</dt>
              <dd className="tabular text-3xl font-bold">{signedPct(med)}</dd>
              <dd className="text-sm text-muted">колко повече се плаща {inCountry(c)} (медиана)</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <h3 className="text-2xl font-bold">С колко е по-скъпо или по-евтино {inCountry(c)}</h3>
          <p className="mt-1 text-muted">
            Най-ниската цена в {sharedNames} {inCountry(c)} спрямо най-ниската цена в {sharedNames} в България, за един и същ вид продукт (не
            непременно една и съща марка). Посочете ред за двете цени.
          </p>
        </div>
        <DiffChart rows={chart} countryName={c.name} chainNames={names} />
      </div>

      <div className="space-y-3">
        <h3 className="text-2xl font-bold">Една и съща верига в двете държави</h3>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {perChain.map((p) => (
            <li key={p.ch} className="rounded-2xl border border-line p-4">
              <p className="text-lg font-bold">{names[p.ch] ?? p.ch}</p>
              <p>
                По-евтино в България при <strong>{p.bgCheaper} от {p.n}</strong> продукта, които веригата продава и в двете държави.
              </p>
              {p.med !== null && (
                <p className="text-muted">
                  Типична разлика: {inCountry(c)} {signedPct(p.med)}.
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h3 className="text-2xl font-bold">Всички продукти</h3>
        <p className="text-muted">Цена за 1 кг, л или брой. „—“: веригата няма подходящ продукт в данните за деня.</p>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-bg2 text-left">
              <tr>
                <th className="p-2">Продукт</th>
                {cols.map((col) => (
                  <th key={col.key} className="p-2 text-right">
                    {col.label}
                  </th>
                ))}
                <th className="p-2 text-right">Разлика</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ g, group, cmp }) => (
                <tr key={g.slug} className="border-t border-line">
                  <th scope="row" className="p-2 text-left font-normal">
                    <Link href={`/product/${g.slug}`} className="font-semibold">
                      {g.name}
                    </Link>
                    {c.groups[g.slug]?.note && (
                      <span className="block text-xs text-muted">
                        {abbr}: {c.groups[g.slug]?.note}
                      </span>
                    )}
                  </th>
                  {cols.map((col) => {
                    const v = col.bg ? bgChainBest(group, col.chain)?.chain.min_unit_price : abroadOffer(c, g.slug, col.chain)?.unit_price;
                    return (
                      <td key={col.key} className="tabular p-2 text-right whitespace-nowrap">
                        {v ? formatUnitPrice(v, g.unit_label) : "—"}
                      </td>
                    );
                  })}
                  <td className="tabular p-2 text-right font-semibold whitespace-nowrap">{cmp ? signedPct(cmp.diff) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default function EuropePage() {
  const index = getIndex();
  const list = countries(getEurope());
  const names = chainNames();
  if (list.length === 0) {
    return (
      <Container className="py-10">
        <h1 className="text-4xl font-bold">Цените в Европа</h1>
        <p className="mt-4 rounded-xl bg-bg2 p-4">Сравнението ще се появи след следващото обновяване на данните.</p>
      </Container>
    );
  }
  const summaries = list.map((c) => ({ c, s: summarize(c, index.groups) }));
  const countryNames = chainList(list.map((c) => c.name));

  return (
    <>
      <section className="-mt-6 bg-primary text-white">
        <Container className="space-y-5 py-10">
          <p className="font-semibold tracking-wide uppercase">Европа · магазини</p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">Същите продукти в {countryNames}</h1>
          <p className="max-w-3xl text-lg">
            Сравняваме едни и същи вериги у нас и в чужбина: най-ниската цена за кг, л или брой, по официалните им ценови листи, които веригите
            там публикуват всеки ден.
          </p>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summaries.map(({ c, s }) => (
              <Stat
                key={c.code}
                value={s.med !== null ? signedPct(s.med) : "—"}
                label={`${c.name}: типична разлика`}
                note={`По-евтино в България: ${s.bgCheaper} от ${s.compared.length} продукта (${chainList(sharedChainsOf(c).map((ch) => names[ch] ?? ch))})`}
              />
            ))}
          </dl>
          <nav aria-label="Държави" className="flex flex-wrap gap-2">
            {list.map((c) => (
              <a
                key={c.code}
                href={`#${c.code.toLowerCase()}`}
                className="inline-flex min-h-11 items-center rounded-full bg-white px-4 font-semibold text-primary"
              >
                {c.name} ↓
              </a>
            ))}
          </nav>
        </Container>
      </section>

      <Container className="space-y-16 py-10">
        {list.map((c) => (
          <CountrySection key={c.code} c={c} groups={index.groups} names={names} />
        ))}

        <section aria-labelledby="how" className="space-y-3">
          <h2 id="how" className="text-2xl font-bold">
            Откъде са цените
          </h2>
          <p>
            В Хърватия (от 2025 г.) и в Сърбия (от 1 септември 2026 г.) големите вериги са длъжни да публикуват на сайта си пълния ценоразпис на
            всеки свой магазин. В Румъния Lidl сам публикува всеки ден националния си ценоразпис, еднакъв за всички магазини. Всеки ден
            четем по един такъв файл на верига:
          </p>
          <ul className="space-y-2">
            {list.flatMap((c) =>
              c.chains.map((ch) => (
                <li key={`${c.code}-${ch.chain}`} className="rounded-xl bg-bg2 p-3">
                  <strong>
                    {ch.name} {inCountry(c)}
                  </strong>
                  , {ch.store} — {ch.articles.toLocaleString("bg-BG")} артикула, {formatDate(ch.date)}.{" "}
                  <a href={ch.url} target="_blank" rel="noopener noreferrer" className="underline">
                    Официален ценоразпис{fileKind(ch.url)} ↗
                  </a>
                </li>
              )),
            )}
          </ul>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>
              Българските цени са най-ниските във веригата от всички нейни магазини в страната (данни на КЗП „Колко струва“ от {formatDate(index.data_date)}).
              Чуждите са от един магазин в столицата (в Румъния — националните цени на Lidl); големите вериги имат почти еднакви цени в цялата
              страна.
            </li>
            <li>Сравняваме един и същ вид продукт по цена за кг, л или брой — не непременно една и съща марка или разфасовка.</li>
            <li>
              Сравняваме само веригите, които продават и в двете държави. В Сърбия това е Lidl (Kaufland няма магазини там). В Румъния
              Kaufland не публикува ценоразпис, затова и там сравняваме само Lidl.
            </li>
            <li>
              Сръбските цени са в динари, румънските — в леи. Превръщаме ги в евро по официалния курс за деня: средния курс на Народната банка на
              Сърбия и референтния курс на Европейската централна банка.
            </li>
            <li>Чуждите имена на продуктите се разпознават по наши правила; ако видите грешно съпоставен продукт, пишете ни.</li>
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
