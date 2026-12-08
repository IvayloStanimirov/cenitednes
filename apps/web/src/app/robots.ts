import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { IS_DEMO } from "@/lib/data";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  // A demo (fixture) build must never be indexed: its prices are invented.
  if (IS_DEMO) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/site-data/", "/data/", "/admin"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
