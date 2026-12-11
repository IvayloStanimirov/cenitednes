import Link from "next/link";
import { formatDate } from "@/lib/format";
import type { SourceInfo } from "@/lib/types";

export function Container({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-6xl px-4 ${className}`}>{children}</div>;
}

export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Навигационна пътека" className="mb-4 text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true" className="text-muted">›</span>}
            {it.href ? (
              <Link href={it.href} className="text-muted no-underline hover:text-primary hover:underline">
                {it.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-medium text-ink">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** „Данни към 07.12.2026 · Източник: КЗП …“ */
export function DataDateLine({ dataDate, source }: { dataDate: string; source: SourceInfo }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
      <span aria-hidden="true" className="inline-block size-2 rounded-full bg-accent ring-4 ring-accent/15" />
      <span>
        Данни към <time dateTime={dataDate} className="font-semibold text-ink">{formatDate(dataDate)}</time>
      </span>
      <span aria-hidden="true">·</span>
      <span>
        Източник:{" "}
      <a href={source.url} className="text-primary underline" rel="noopener">
          {source.name}
        </a>
      </span>
    </p>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "best" | "promo" | "stale" | "neutral";
}) {
  const cls = {
    best: "bg-primary text-white",
    promo: "bg-[#fef2f2] text-up ring-1 ring-inset ring-up/40",
    stale: "bg-bg2 text-ink ring-1 ring-inset ring-muted/60",
    neutral: "bg-bg text-muted ring-1 ring-inset ring-line",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {children}
    </span>
  );
}

/** Clock icon used next to stale data (decorative — always paired with text). */
export function ClockIcon() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" />
    </svg>
  );
}

export function StaleBadge({ date }: { date: string }) {
  return (
    <Badge tone="stale">
      <ClockIcon />
      данни от {formatDate(date)}
    </Badge>
  );
}
