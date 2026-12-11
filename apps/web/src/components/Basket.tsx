// Consumer basket for one city: our lowest price for each item next to the lowest price the official
// KZP site (kolkostruva.bg/compare) shows for the same product group, with links to both sources.
// No hooks: rendered by the static /koshnitsa pages.
import Image from "next/image";
import Link from "next/link";
import { formatPrice, formatTimestamp, inPrep, plural } from "@/lib/format";
import { kzpChainUrl, kzpCompareUrl, productImage } from "@/lib/sources";
import type { BasketCity, BasketDef, BasketItem, BasketResult, BasketStatus, ChainEntity } from "@/lib/types";
import { CheckIcon, ExternalIcon } from "./ProductCard";

const STATUS: Record<BasketStatus, { label: string; cls: string }> = {
  same: { label: "Същата цена", cls: "bg-best text-primary ring-primary/40" },
  kzp_lower: { label: "В КЗП е по-ниско", cls: "bg-amber-50 text-amber-900 ring-amber-400" },
  ours_lower: { label: "При нас е по-ниско", cls: "bg-sky-50 text-sky-900 ring-sky-400" },
  no_kzp: { label: "Няма в КЗП", cls: "bg-bg2 text-muted ring-line" },
  no_ours: { label: "Няма при нас", cls: "bg-bg2 text-muted ring-line" },
};

export function StatusBadge({ status }: { status: BasketStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ${s.cls}`}>
      {s.label}
    </span>
  );
}

function SourceLink({ href, children, context }: { href: string; children: React.ReactNode; context: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary underline hover:text-accent"
    >
      <CheckIcon />
      {children}
      <ExternalIcon />
      <span className="sr-only"> – {context} (нов раздел)</span>
    </a>
  );
}

function ItemRow({
  item,
  placeKey,
  citySlug,
  cityName,
  names,
  accounts,
}: {
  item: BasketItem;
  placeKey: string;
  citySlug: string;
  cityName: string;
  names: Record<string, string>;
  accounts: Map<string, string>;
}) {
  const { ours, kzp } = item;
  const ourAccount = ours ? accounts.get(ours.source.eik) : undefined;
  const diff = ours && kzp ? Math.round((ours.price - kzp.price) * 100) / 100 : null;
  return (
    <li className="grid gap-3 border-t border-line py-4 sm:grid-cols-[minmax(10rem,1.1fr)_1fr_1fr] sm:gap-5">
      <div className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-bg2">
          <Image src={productImage(item.group)} alt="" width={30} height={30} className="size-7" />
        </div>
        <div className="min-w-0">
          <Link href={`/product/${item.group}?city=${citySlug}`} className="font-semibold text-ink underline hover:text-primary">
            {item.name}
          </Link>
          <div className="mt-1">
            <StatusBadge status={item.status} />
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-xl bg-bg2 px-3 py-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Цените днес</p>
        {ours ? (
          <>
            <p className="tabular text-lg leading-tight font-bold text-primary">
              {formatPrice(ours.price)}
              {ours.promo && <span className="ml-1 text-xs font-semibold text-up">промо</span>}
            </p>
            <p className="text-sm font-semibold">{names[ours.chain] ?? ours.chain}</p>
            <p className="text-xs text-muted" title={ours.name}>
              {ours.name} · {ours.qty_label}
            </p>
            <p className="text-xs text-muted">
              Магазин: {ours.source.store} · код {ours.code}
            </p>
            {ourAccount && (
              <SourceLink href={kzpChainUrl(item.kzp_category, placeKey, ourAccount)} context={`${item.name}, ${names[ours.chain] ?? ours.chain}, ${cityName}`}>
                Виж в КЗП
              </SourceLink>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">Няма цена в нашите данни</p>
        )}
      </div>

      <div className="min-w-0 rounded-xl border border-line px-3 py-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Сайтът на КЗП</p>
        {kzp ? (
          <>
            <p className="tabular text-lg leading-tight font-bold">
              {formatPrice(kzp.price)}
              {kzp.promo && <span className="ml-1 text-xs font-semibold text-up">промо</span>}
            </p>
            <p className="text-sm font-semibold">{kzp.chain ? (names[kzp.chain] ?? kzp.chain) : kzp.name}</p>
            <p className="text-xs text-muted">{kzp.name}</p>
            {diff !== null && diff !== 0 && (
              <p className="tabular text-xs font-semibold">
                {diff > 0 ? `${formatPrice(diff)} по-ниско от нашата цена` : `${formatPrice(-diff)} по-високо от нашата цена`}
              </p>
            )}
            <SourceLink href={kzpChainUrl(item.kzp_category, placeKey, kzp.account)} context={`${item.name}, ${kzp.name}, ${cityName}`}>
              Отвори в КЗП
            </SourceLink>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Няма прочетена цена</p>
            <SourceLink href={kzpCompareUrl(item.kzp_category, placeKey)} context={`${item.name}, ${cityName}`}>
              Провери в КЗП
            </SourceLink>
          </>
        )}
      </div>
    </li>
  );
}

function Stat({ value, label, note, strong }: { value: string; label: string; note?: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl px-4 py-3 ${strong ? "bg-primary text-white" : "bg-bg2 ring-1 ring-line"}`}>
      <dt className={`text-sm ${strong ? "" : "text-muted"}`}>{label}</dt>
      <dd className="tabular text-3xl leading-tight font-bold">{value}</dd>
      {note && <dd className={`text-sm ${strong ? "" : "text-muted"}`}>{note}</dd>}
    </div>
  );
}

export function BasketSection({
  def,
  result,
  kzpMeta,
  placeKey,
  citySlug,
  cityName,
  names,
  entities,
  collapsed = false,
}: {
  def: BasketDef;
  result: BasketResult;
  kzpMeta: BasketCity["kzp"];
  placeKey: string;
  citySlug: string;
  cityName: string;
  names: Record<string, string>;
  entities: Record<string, ChainEntity[]>;
  /** long baskets: item list inside a closed <details> */
  collapsed?: boolean;
}) {
  const n = result.items.length;
  const accounts = new Map(
    Object.values(entities)
      .flat()
      .flatMap((e) => (e.kzp_account ? [[e.eik, e.kzp_account] as const] : [])),
  );
  const complete = result.chains.filter((c) => c.complete);
  const ranking = (complete.length ? complete : result.chains).slice(0, 5);
  const delta = Math.round((result.compared_ours_total - result.compared_kzp_total) * 100) / 100;
  const id = `basket-${def.slug}`;

  const items = (
    <ul className="mt-2">
      {result.items.map((it) => (
        <ItemRow key={it.group} item={it} placeKey={placeKey} citySlug={citySlug} cityName={cityName} names={names} accounts={accounts} />
      ))}
    </ul>
  );

  return (
    <section aria-labelledby={id} className="space-y-5 rounded-3xl border border-line p-4 shadow-sm sm:p-6">
      <div>
        <h2 id={id} className="text-2xl font-bold sm:text-3xl">
          {def.name}
        </h2>
        <p className="text-muted">{def.description}.</p>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          strong
          label="Най-ниско по нашите данни"
          value={formatPrice(result.ours_total)}
          note={result.ours_items < n ? `${result.ours_items} от ${n} продукта имат цена` : `всички ${n} продукта, от различни вериги`}
        />
        <Stat
          label={`Същите ${plural(result.compared_items, "продукт", "продукта")} в сайта на КЗП`}
          value={result.compared_items ? formatPrice(result.compared_kzp_total) : "—"}
          note={
            !result.compared_items
              ? "няма прочетени цени от КЗП"
              : delta === 0
                ? `при нас: ${formatPrice(result.compared_ours_total)} – съвпада`
                : `при нас: ${formatPrice(result.compared_ours_total)} (${delta > 0 ? "+" : "−"}${formatPrice(Math.abs(delta))})`
          }
        />
        <Stat
          label="Еднакви цени с КЗП"
          value={result.compared_items ? `${result.same_items} / ${result.compared_items}` : "—"}
          note="продукта с точно същата най-ниска цена"
        />
      </dl>

      {ranking.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-lg font-bold">
            {complete.length ? "Цялата кошница в една верига" : "Най-пълна кошница в една верига"}
          </h3>
          {!complete.length && (
            <p className="text-sm text-muted">
              Никоя верига {inPrep(cityName)} {cityName} не продава всички {n} продукта. Показваме колко от тях има всяка.
            </p>
          )}
          <ol className="space-y-1.5">
            {ranking.map((c, i) => (
              <li key={c.chain} className="flex flex-wrap items-baseline gap-x-3 rounded-xl px-3 py-2 odd:bg-bg2">
                <span className="tabular w-5 text-right font-bold text-muted">{i + 1}.</span>
                <Link href={`/store/${c.chain}`} className="font-semibold text-ink underline hover:text-primary">
                  {names[c.chain] ?? c.chain}
                </Link>
                <span className="tabular ml-auto font-bold">{formatPrice(c.total)}</span>
                {!c.complete && <span className="w-full pl-8 text-xs text-muted sm:w-auto sm:pl-0">{c.items} от {n} продукта</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {collapsed ? (
        <details className="group">
          <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 font-semibold text-primary hover:border-primary">
            Покажи всички {n} продукта
          </summary>
          {items}
        </details>
      ) : (
        items
      )}

      {kzpMeta && (
        <p className="text-xs text-muted">
          Цените от сайта на КЗП са прочетени на {formatTimestamp(kzpMeta.fetched_at)} (колона „
          {kzpMeta.column === "yesterday" ? "Вчера" : "Днес"}“).
        </p>
      )}
    </section>
  );
}

export function WhyDifferent() {
  return (
    <section aria-labelledby="why-heading" className="space-y-3 rounded-3xl bg-bg2 p-5 sm:p-6">
      <h2 id="why-heading" className="text-xl font-bold">
        Защо някои цени се различават от КЗП?
      </h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          И двете цени идват от едни и същи данни: файловете, които веригите подават всеки ден на КЗП. Разликите идват от
          това как се избира „най-ниската“ цена.
        </li>
        <li>
          <strong>В КЗП е по-ниско:</strong> сайтът на КЗП показва най-евтиния артикул в цялата група (напр. всяко мляко,
          включително малки опаковки или промоции „за деня“). Ние сравняваме само съпоставими артикули и скриваме цени,
          които изглеждат сгрешени, докато не бъдат проверени.
        </li>
        <li>
          <strong>При нас е по-ниско:</strong> обикновено КЗП показва цена от друг ден или верига, която не е подала
          данни за този град.
        </li>
        <li>
          Всяка цена има връзка <span className="font-semibold text-primary">„Виж в КЗП“ / „Отвори в КЗП“</span> — тя
          отваря същата верига, същия град и същата група на официалния сайт, за да проверите сами.
        </li>
        <li>
          Кошницата е сбор от <strong>по една опаковка</strong> от всеки продукт (както на сайта на КЗП), а не цена за кг
          или литър. Малката кошница е наш избор от 15 основни храни и не е кошницата на КНСБ.
        </li>
      </ul>
    </section>
  );
}

/** Banner linking to /koshnitsa/{city}: the cheapest small basket there, next to the KZP site's total. */
export function BasketTeaser({
  def,
  result,
  citySlug,
  cityName,
}: {
  def: BasketDef;
  result: BasketResult;
  citySlug: string;
  cityName: string;
}) {
  return (
    <section
      aria-label={`${def.name} ${inPrep(cityName)} ${cityName}`}
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-accent p-5 text-white shadow-lift sm:p-6"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-white/10" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-40 size-40 rounded-full bg-white/5" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
        <div className="flex-1 space-y-1">
          <p className="text-sm font-semibold tracking-wide text-white/85 uppercase">Потребителска кошница</p>
          <p className="text-xl font-bold sm:text-2xl">
            {def.name} {inPrep(cityName)} {cityName}
          </p>
          <p className="text-white/90">{def.description}, при най-ниските цени.</p>
        </div>
        <div className="flex flex-col gap-3 sm:items-end sm:gap-2 sm:text-right">
          <p className="leading-none">
            <span className="tabular block text-4xl font-extrabold sm:text-5xl">{formatPrice(result.ours_total)}</span>
            {result.compared_items > 0 && (
              <span className="mt-1.5 block text-sm text-white/85">
                същите {plural(result.compared_items, "продукт", "продукта")} в КЗП: <span className="tabular font-semibold text-white">{formatPrice(result.compared_kzp_total)}</span>
              </span>
            )}
          </p>
          <Link
            href={`/koshnitsa/${citySlug}`}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-full bg-white px-5 font-semibold text-primary no-underline shadow-sm transition hover:bg-best sm:w-auto"
          >
            Виж кошницата <span aria-hidden="true">&nbsp;→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
