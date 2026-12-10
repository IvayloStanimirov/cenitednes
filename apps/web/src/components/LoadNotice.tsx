"use client";

import type { LoadStatus } from "./city";

/** Polite live region announcing city loading / errors. */
export function LoadNotice({ status, cityName }: { status: LoadStatus; cityName: string }) {
  return (
    <p role="status" aria-live="polite" className="text-sm">
      {status === "loading" && <span className="text-muted">Зареждане на цените за {cityName}…</span>}
      {status === "error" && (
        <span className="font-semibold text-up">
          Цените за {cityName} не могат да се заредят. Проверете връзката и изберете града отново.
        </span>
      )}
    </p>
  );
}
