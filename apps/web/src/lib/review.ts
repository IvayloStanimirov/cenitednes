// Admin price review: data/review.json (written by the data job) and config/review_decisions.json
// (written by the admin page through the GitHub API). See docs/site-data-contract.md.

export type ReviewReason = "low" | "high" | "changed";

export interface ReviewItem {
  id: string; // "chain|group|code"
  chain: string;
  chain_name: string;
  data_date: string;
  group: string;
  group_name: string;
  unit_label: string;
  name: string;
  code: string;
  qty: number;
  qty_label: string;
  price: number;
  regular_price: number;
  promo: boolean;
  unit_price: number;
  price_min: number;
  price_max: number;
  stores: number;
  cities: number;
  median_unit_price: number;
  ratio: number;
  reason: ReviewReason;
  /** true: hidden from the site until approved; false: shown, only listed for a look */
  held: boolean;
  approved_unit_price: number | null;
}

export interface ReviewDoc {
  contract_version: number;
  generated_at: string;
  data_date: string;
  thresholds: { low: number; high: number; hold_low: number; hold_high: number; drift: number; min_articles: number };
  items: ReviewItem[];
}

export type DecisionValue = "approved" | "rejected";

export interface Decision {
  chain: string;
  group: string;
  code: string;
  decision: DecisionValue;
  unit_price?: number | null;
  name?: string;
  chain_name?: string;
  decided_at?: string;
  note?: string;
}

export interface DecisionsFile {
  version: number;
  _doc?: string[];
  decisions: Decision[];
  [extra: string]: unknown;
}

export function decisionKey(d: { chain: string; group: string; code: string }): string {
  return `${d.chain}|${d.group}|${d.code}`;
}

/** Same rule as the data job (sitegen.review_doc): is this queue item already settled by a decision? */
export function isSettled(item: ReviewItem, d: Decision | undefined): boolean {
  if (!d) return false;
  if (d.decision === "rejected") return true;
  return d.unit_price != null && Math.abs(d.unit_price - item.unit_price) < 1e-9;
}

/** Apply staged changes (key -> decision, or null to remove) to the file's list, sorted for stable diffs. */
export function mergeDecisions(current: Decision[], staged: Map<string, Decision | null>): Decision[] {
  const byKey = new Map(current.map((d) => [decisionKey(d), d]));
  for (const [k, d] of staged) {
    if (d === null) byKey.delete(k);
    else byKey.set(k, d);
  }
  return [...byKey.values()].sort((a, b) =>
    a.group === b.group ? (a.chain === b.chain ? a.code.localeCompare(b.code) : a.chain.localeCompare(b.chain)) : a.group.localeCompare(b.group),
  );
}

/** Pretty-print like the Python side: top levels indented, one decision per line. */
export function serializeDecisions(file: DecisionsFile, decisions: Decision[]): string {
  const { decisions: _old, version, ...rest } = file;
  void _old;
  const head = Object.entries({ version: version ?? 1, ...rest }).map(([k, v]) => {
    if (Array.isArray(v)) {
      const inner = v.map((x) => `    ${JSON.stringify(x)}`).join(",\n");
      return `  ${JSON.stringify(k)}: ${v.length ? `[\n${inner}\n  ]` : "[]"}`;
    }
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  });
  const list = decisions.length ? `[\n${decisions.map((d) => `    ${JSON.stringify(d)}`).join(",\n")}\n  ]` : "[]";
  return `{\n${[...head, `  "decisions": ${list}`].join(",\n")}\n}\n`;
}
