// Site-wide constants. SITE_URL can be overridden at BUILD time with NEXT_PUBLIC_SITE_URL
// (e.g. when the custom domain goes live); there is no runtime configuration.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://cenitednes.pages.dev").replace(/\/+$/, "");
export const SITE_NAME = "Цените днес";
export const TAGLINE = "Знай цените. Пазарувай разумно.";

/** EKATTE of the default city (София). */
export const DEFAULT_CITY = "68134";
/** Key used for the whole country ("Цяла България") in URLs, localStorage and site-data file names. */
export const NATIONAL_KEY = "bg";
export const NATIONAL_NAME = "Цяла България";

export const CITY_STORAGE_KEY = "cenitednes.city";
/** Where the client fetches derived per-city summaries (written by scripts/prepare-data.mjs). */
export const SITE_DATA_BASE = "/site-data";

export const KZP_OPENDATA_URL = "https://kolkostruva.bg/opendata";
export const CONTACT_EMAIL = "kolevivaylo27@gmail.com";

/** GitHub repository ("owner/name") the admin page (/admin) commits review decisions to. Set at BUILD time
 *  with NEXT_PUBLIC_ADMIN_REPO; when empty, the admin types it in on the login form. */
export const ADMIN_REPO = process.env.NEXT_PUBLIC_ADMIN_REPO || "";
export const ADMIN_BRANCH = process.env.NEXT_PUBLIC_ADMIN_BRANCH || "main";
export const REVIEW_DECISIONS_PATH = "config/review_decisions.json";
