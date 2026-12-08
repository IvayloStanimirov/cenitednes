import Link from "next/link";
import { Breadcrumbs, Container, DataDateLine, StaleBadge } from "@/components/ui";
import { getIndex } from "@/lib/data";
import { formatDate, formatNumber } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Магазини и вериги",
  description: "Търговските вериги в сравнението: брой обекти, населени места и дата на последните подадени цени.",
  path: "/stores",
});

export default function StoresPage() {
  const index = getIndex();
  const chains = [...index.chains].sort((a, b) => b.stores - a.stores || a.name.localeCompare(b.name, "bg"));
  const staleCount = chains.filter((c) => c.stale).length;
  return (
    <Container className="space-y-6">
      <div>
        <Breadcrumbs items={[{ href: "/", label: "Начало" }, { label: "Магазини" }]} />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Магазини и вериги</h1>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          {chains.length} вериги с цени за следените продукти през последните 7 дни.
          {staleCount > 0 &&
            ` ${staleCount === 1 ? "Една верига не е" : `${staleCount} вериги не са`} подали данни за ${formatDate(
              index.data_date,
            )} — показваме последните им цени с ясна дата.`}
        </p>
        <div className="mt-2">
          <DataDateLine dataDate={index.data_date} source={index.source} />
        </div>
      </div>
      <div className="overflow-x-auto" role="region" aria-labelledby="stores-caption" tabIndex={0}>
        <table className="w-full min-w-[32rem] border-collapse text-left">
          <caption id="stores-caption" className="sr-only">
            Вериги: брой обекти, населени места и дата на последните данни
          </caption>
          <thead>
            <tr className="border-b-2 border-ink/70 text-sm text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">
                Верига
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Обекти
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Населени места
              </th>
              <th scope="col" className="py-2 font-semibold">
                Последни данни
              </th>
            </tr>
          </thead>
          <tbody>
            {chains.map((c) => (
              <tr key={c.slug} className="border-b border-line">
                <th scope="row" className="py-3 pr-3 font-normal">
                  <Link href={`/store/${c.slug}`} className="font-semibold text-primary underline hover:text-accent">
                    {c.name}
                  </Link>
                </th>
                <td className="tabular py-3 pr-3 text-right">{formatNumber(c.stores)}</td>
                <td className="tabular py-3 pr-3 text-right">{formatNumber(c.cities)}</td>
                <td className="py-3">
                  {c.stale ? (
                    <StaleBadge date={c.data_date} />
                  ) : (
                    <time dateTime={c.data_date}>{formatDate(c.data_date)}</time>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Container>
  );
}
