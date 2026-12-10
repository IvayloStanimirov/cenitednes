import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CityProvider, type CityOption } from "@/components/city";
import { DemoBanner } from "@/components/DemoBanner";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import { regionLabel } from "@/lib/format";
import { BIG_CITIES } from "@/lib/sources";
import { CLIENT_DATA_BASE, IS_DEMO, dataVersion, defaultCityKey, getIndex } from "@/lib/data";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: SITE_NAME,
  description: "Независимо и безплатно сравнение на цените на основни стоки по вериги и населени места в България.",
  formatDetection: { telephone: false },
  robots: IS_DEMO ? { index: false, follow: true } : { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#166534",
  width: "device-width",
  initialScale: 1,
};

function cityOptions(): CityOption[] {
  const cities = getIndex().cities;
  const byName = new Map<string, number>();
  const byNameRegion = new Map<string, number>();
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const c of cities) {
    inc(byName, c.name);
    inc(byNameRegion, `${c.name}|${c.region}`);
  }
  // same settlement name in several places → „Бяла (обл. Варна)“; same name twice in one oblast
  // (or no region in the data) → also the municipality code
  const label = (c: (typeof cities)[number]) => {
    if ((byName.get(c.name) ?? 0) < 2) return c.name;
    const region = regionLabel(c.region);
    if (!region) return `${c.name} (${c.municipality})`;
    return (byNameRegion.get(`${c.name}|${c.region}`) ?? 0) > 1
      ? `${c.name} (${region}, ${c.municipality})`
      : `${c.name} (${region})`;
  };
  // the 10 biggest cities first (by population), shown as „Големи градове“ in the selector
  const rank = new Map<string, number>(BIG_CITIES.map((k, i) => [k, i]));
  const ordered = [...cities].sort((a, b) => (rank.get(a.ekatte) ?? 99) - (rank.get(b.ekatte) ?? 99));
  return ordered.map((c) => ({
    k: c.ekatte,
    s: c.slug,
    n: label(c),
    ...(rank.has(c.ekatte) ? { top: true } : {}),
  }));
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const index = getIndex();
  return (
    <html lang="bg">
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-primary px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
        >
          Към основното съдържание
        </a>
        <CityProvider
          cities={cityOptions()}
          defaultKey={defaultCityKey()}
          dataBase={CLIENT_DATA_BASE}
          version={dataVersion()}
        >
          {IS_DEMO && <DemoBanner />}
          <Header />
          <main id="main" tabIndex={-1} className="flex-1 pt-6 outline-none">
            {children}
          </main>
          <Footer dataDate={index.data_date} />
        </CityProvider>
      </body>
    </html>
  );
}
