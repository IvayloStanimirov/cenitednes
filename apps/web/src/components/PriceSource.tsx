// „Откъде е тази цена?“: the exact KZP record behind a price — legal entity, EIK, store,
// product code, file and line in the daily open-data archive — with links to check it.
import { formatDate } from "@/lib/format";
import { CHAIN_WEBSITES, KZP_ARCHIVE_DAYS, kzpArchiveUrl, kzpChainUrl, kzpCompareUrl } from "@/lib/sources";
import type { ChainEntity, OfferSource } from "@/lib/types";
import { CheckIcon, ExternalIcon } from "./ProductCard";

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export function PriceSource({
  chain,
  chainName,
  code,
  stores,
  source,
  entities,
  dataDate,
  buildDate,
  kzpCategory,
  placeKey,
  cityName,
  bare,
}: {
  chain: string;
  chainName: string;
  code: string;
  stores: number;
  source?: OfferSource;
  entities: ChainEntity[];
  /** the chain's own data date (KZP archive date) */
  dataDate: string;
  /** data date of the site build: the archive link is shown only while KZP still keeps that archive */
  buildDate: string;
  kzpCategory: number;
  placeKey: string;
  /** EKATTE -> settlement name */
  cityName: (ekatte: string) => string | undefined;
  /** only the panel, without its own <details> (the caller wraps it) */
  bare?: boolean;
}) {
  const entity = source ? entities.find((e) => e.eik === source.eik) : entities[0];
  // KZP shows a chain's stores per settlement: use the store's own settlement (needed for "Цяла България")
  const kzpPlace = source?.ekatte || placeKey;
  const chainUrl = entity?.kzp_account ? kzpChainUrl(kzpCategory, kzpPlace, entity.kzp_account) : kzpCompareUrl(kzpCategory, kzpPlace);
  const archiveOnline = daysBetween(dataDate, buildDate) < KZP_ARCHIVE_DAYS - 1;
  const website = CHAIN_WEBSITES[chain];
  const storeCity = source?.ekatte ? cityName(source.ekatte) : undefined;

  const panel = (
      <div className="space-y-2 rounded-xl border border-line bg-bg p-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted">Подадена от</dt>
          <dd>
            {entity ? (
              <>
                <span className="font-medium">{entity.name}</span>, ЕИК {entity.eik}
              </>
            ) : (
              chainName
            )}
          </dd>
          {source?.store && (
            <>
              <dt className="text-muted">Магазин</dt>
              <dd>
                {source.store}
                {storeCity && <span className="text-muted"> ({storeCity})</span>}
                {stores > 1 && <span className="text-muted"> и още {stores - 1}</span>}
              </dd>
            </>
          )}
          <dt className="text-muted">Код на артикула</dt>
          <dd className="tabular">{code}</dd>
          <dt className="text-muted">Официален запис</dt>
          <dd>
            {entity ? (
              <>
                файл <span className="break-all">„{entity.file}“</span>
                {source?.line ? <>, ред {source.line}</> : null}, в отворените данни на КЗП за {formatDate(dataDate)}
              </>
            ) : (
              <>отворените данни на КЗП за {formatDate(dataDate)}</>
            )}
          </dd>
        </dl>
        <ul className="flex flex-wrap gap-x-4">
          <li>
            <a href={chainUrl} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-primary underline">
              <CheckIcon />
              {chainName} в сайта на КЗП
              <ExternalIcon />
              <span className="sr-only">(нов раздел)</span>
            </a>
          </li>
          {archiveOnline && (
            <li>
              <a href={kzpArchiveUrl(dataDate)} className="inline-flex min-h-11 items-center gap-1 text-primary underline" rel="noopener">
                Архив на КЗП за {formatDate(dataDate)} (ZIP)
                <ExternalIcon />
              </a>
            </li>
          )}
          {website && (
            <li>
              <a href={website} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1 text-primary underline">
                Сайт на веригата
                <ExternalIcon />
                <span className="sr-only">{chainName} (нов раздел)</span>
              </a>
            </li>
          )}
        </ul>
      </div>
  );
  if (bare) return panel;
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-10 items-center gap-1 rounded font-medium text-primary underline decoration-primary/30 hover:decoration-primary">
        <svg className="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
          <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        Откъде е тази цена?
      </summary>
      <div className="mt-1 mb-2">{panel}</div>
    </details>
  );
}
