import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import "./globals.css";
import { CityProvider, type CityOption } from "@/components/city";
import { DemoBanner } from "@/components/DemoBanner";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { ListFloatingBar } from "@/components/list";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import { regionLabel } from "@/lib/format";
import { BIG_CITIES } from "@/lib/sources";
import { CLIENT_DATA_BASE, IS_DEMO, dataVersion, defaultCityKey, getIndex } from "@/lib/data";

// Sofia Sans (Lettersoup, OFL — public/fonts/OFL.txt) has proper Bulgarian Cyrillic forms, used automatically with
// lang="bg". The variable woff2 files live in public/fonts (declared in globals.css): no third-party request, and
// the build does not depend on Google Fonts being reachable.
const FONT_FILES = ["/fonts/sofia-sans-v20-cyrillic.woff2", "/fonts/sofia-sans-v20-latin.woff2"];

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
  for (const href of FONT_FILES) preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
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
          <ListFloatingBar />
        </CityProvider>
      </body>
    </html>
  );
}
