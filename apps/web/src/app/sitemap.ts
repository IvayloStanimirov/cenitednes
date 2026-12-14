import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { bigCities, getBaskets, getIndex } from "@/lib/data";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const index = getIndex();
  const baskets = getBaskets();
  const lastModified = index.generated_at;
  const page = (path: string, priority: number, changeFrequency: "daily" | "monthly") => ({
    url: `${SITE_URL}${path}`,
    lastModified,
    changeFrequency,
    priority,
  });
  return [
    page("/", 1, "daily"),
    page("/products", 0.8, "daily"),
    page("/stores", 0.6, "daily"),
    page("/grad", 0.7, "daily"),
    ...bigCities().map((c) => page(`/grad/${c.slug}`, 0.8, "daily")),
    page("/koshnitsa", 0.8, "daily"),
    page("/spisak", 0.6, "monthly"),
    page("/zashto", 0.8, "monthly"),
    page("/evropa", 0.8, "daily"),
    ...bigCities()
      .filter((c) => baskets?.cities[c.ekatte])
      .map((c) => page(`/koshnitsa/${c.slug}`, 0.7, "daily")),
    page("/methodology", 0.4, "monthly"),
    page("/about", 0.3, "monthly"),
    ...index.categories.map((c) => page(`/category/${c.slug}`, 0.7, "daily")),
    ...index.groups.map((g) => page(`/product/${g.slug}`, 0.9, "daily")),
    ...index.chains.map((c) => page(`/store/${c.slug}`, 0.5, "daily")),
  ];
}
