import type { Metadata } from "next";
import { SITE_NAME } from "./config";

/** Per-page title / description / canonical / Open Graph. `path` starts with "/". */
export function pageMeta({ title, description, path }: { title?: string; description: string; path: string }): Metadata {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} — сравнение на цените в България`;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "bg_BG",
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      url: path,
    },
    twitter: { card: "summary", title: fullTitle, description },
  };
}
