import { execFileSync } from "node:child_process";
import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

// public/site-data/ (per-city summaries the pages fetch when the visitor changes city) is git-ignored and
// must be generated before every build. Doing it here, not only in the npm pre-scripts, makes it happen for
// any build command — e.g. a host that runs `npx next build` directly. The env flag keeps it to one run per
// build: Next loads this file again in its worker processes, which inherit the environment.
export default function config(phase: string): NextConfig {
  if ((phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER) && !process.env.CENITEDNES_SITE_DATA_READY) {
    execFileSync(process.execPath, [path.join(process.cwd(), "scripts", "prepare-data.mjs")], { stdio: "inherit" });
    process.env.CENITEDNES_SITE_DATA_READY = "1";
  }
  return nextConfig;
}
