"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { REVIEW_DECISIONS_PATH } from "@/lib/config";
import { formatDate, formatPrice, formatTimestamp, formatUnitPrice } from "@/lib/format";
import { GitHubError, getRepo, getTextFile, putTextFile } from "@/lib/github";
import {
  type Decision,
  type DecisionValue,
  type DecisionsFile,
  type ReviewDoc,
  type ReviewItem,
  decisionKey,
  isSettled,
  mergeDecisions,
  serializeDecisions,
} from "@/lib/review";

const STORAGE_KEY = "cenitednes.admin";

interface Session {
  repo: string;
  token: string;
}

function loadSession(): Session | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Session;
        if (s.repo && s.token) return s;
      }
    } catch {
      /* storage blocked or corrupt */
    }
  }
  return null;
}

function saveSession(s: Session | null, remember: boolean) {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    if (s) (remember ? localStorage : sessionStorage).setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage blocked: the session lasts until the page is closed */
  }
}

function explain(e: unknown): string {
  if (e instanceof GitHubError) {
    if (e.status === 401) return "GitHub отказа токена (невалиден или изтекъл).";
    if (e.status === 403) return `Нямате права за запис в хранилището (${e.message}).`;
    if (e.status === 404) return "Хранилището не е намерено или токенът няма достъп до него.";
    return `GitHub: ${e.message} (HTTP ${e.status})`;
  }
  return e instanceof Error ? e.message : String(e);
}

const btn =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-50";

// ------------------------------------------------------------------ login
function Login({ defaultRepo, onLogin }: { defaultRepo: string; onLogin: (s: Session, remember: boolean) => void }) {
  const [repo, setRepo] = useState(defaultRepo);
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const s = { repo: repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/+$/, ""), token: token.trim() };
    try {
      const info = await getRepo(s.token, s.repo);
      if (info.permissions && info.permissions.push === false) throw new Error("Токенът няма право на запис в хранилището.");
      onLogin({ ...s, repo: info.full_name }, remember);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4 rounded-lg border border-line p-5">
      <h2 className="text-xl font-bold">Вход</h2>
      <p className="text-muted">
        Решенията се записват като промяна във файла <code>{REVIEW_DECISIONS_PATH}</code> в GitHub. Нужен е личен токен
        (fine-grained personal access token) само за това хранилище, с право <strong>Contents: Read and write</strong>.
      </p>
      <div className="space-y-1">
        <label htmlFor="adm-repo" className="block font-medium">
          Хранилище (собственик/име)
        </label>
        <input
          id="adm-repo"
          required
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="потребител/cenitednes"
          pattern="[\w.\-]+/[\w.\-]+"
          autoComplete="off"
          className="min-h-11 w-full rounded-md border border-control px-3"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="adm-token" className="block font-medium">
          GitHub токен
        </label>
        <input
          id="adm-token"
          type="password"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          className="min-h-11 w-full rounded-md border border-control px-3 font-mono"
        />
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5" />
        Запомни ме на това устройство
      </label>
      {error && (
        <p role="alert" className="font-medium text-up">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${btn} bg-primary text-white`}>
        {busy ? "Проверка…" : "Вход"}
      </button>
      <details className="text-sm">
        <summary className="font-medium text-primary">Как да създам токен?</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          <li>GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
          <li>Repository access: Only select repositories → изберете хранилището на сайта.</li>
          <li>Permissions → Repository permissions → Contents: Read and write. Нищо друго.</li>
          <li>Задайте срок (напр. 90 дни), генерирайте и поставете токена тук.</li>
        </ol>
        <p className="mt-2 text-muted">
          Токенът остава само в този браузър и се изпраща единствено до api.github.com. Без „Запомни ме“ се изтрива при
          затваряне на раздела.
        </p>
      </details>
    </form>
  );
}

// ------------------------------------------------------------------ one queue item
function reasonText(it: ReviewItem): string {
  if (it.reason === "changed")
    return `Цената се промени след одобрение (одобрена: ${formatUnitPrice(it.approved_unit_price, it.unit_label)})`;
  if (it.reason === "low") return `Много ниска: ${Math.round(it.ratio * 100)}% от медианата за групата`;
  return `Много висока: ${it.ratio.toLocaleString("bg-BG")} × медианата за групата`;
}

function ItemCard({
  item,
  staged,
  onDecide,
}: {
  item: ReviewItem;
  staged: Decision | null | undefined;
  onDecide: (item: ReviewItem, value: DecisionValue | null) => void;
}) {
  const chosen = staged?.decision;
  return (
    <li
      className={`rounded-lg border p-4 ${chosen === "approved" ? "border-primary bg-best" : chosen === "rejected" ? "border-up bg-red-50" : "border-line"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {item.held ? (
              <span className="rounded bg-up px-1.5 py-0.5 font-semibold text-white">Скрита до одобрение</span>
            ) : (
              <span className="rounded border border-line px-1.5 py-0.5 font-semibold text-muted">Показва се</span>
            )}
            <span className="text-muted">
              {item.group_name} · {item.chain_name}
            </span>
          </div>
          <p className="text-lg font-semibold break-words">{item.name}</p>
          <p className="text-sm text-muted">
            Код {item.code} · {item.qty_label} · {item.stores} магазина в {item.cities} населени места · данни от{" "}
            {formatDate(item.data_date)}
          </p>
          <p className="font-medium text-up">{reasonText(item)}</p>
        </div>
        <div className="tabular text-right">
          <p className="text-2xl font-bold">{formatPrice(item.price)}</p>
          {item.promo && <p className="text-sm text-muted line-through">{formatPrice(item.regular_price)}</p>}
          <p>{formatUnitPrice(item.unit_price, item.unit_label)}</p>
          <p className="text-sm text-muted">медиана {formatUnitPrice(item.median_unit_price, item.unit_label)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={chosen === "approved"}
          onClick={() => onDecide(item, chosen === "approved" ? null : "approved")}
          className={`${btn} border border-primary ${chosen === "approved" ? "bg-primary text-white" : "text-primary"}`}
        >
          ✓ Одобри
        </button>
        <button
          type="button"
          aria-pressed={chosen === "rejected"}
          onClick={() => onDecide(item, chosen === "rejected" ? null : "rejected")}
          className={`${btn} border border-up ${chosen === "rejected" ? "bg-up text-white" : "text-up"}`}
        >
          ✕ Отхвърли
        </button>
        <a href={`/product/${item.group}`} target="_blank" rel="noopener" className={`${btn} text-primary underline`}>
          Виж групата
        </a>
      </div>
    </li>
  );
}

// ------------------------------------------------------------------ main
type Tab = "queue" | "decided";
type Filter = "all" | "held" | "shown";

export function AdminApp({ dataBase, defaultRepo, branch }: { dataBase: string; defaultRepo: string; branch: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [review, setReview] = useState<ReviewDoc | null>(null);
  const [file, setFile] = useState<DecisionsFile | null>(null);
  const [loadError, setLoadError] = useState("");
  const [staged, setStaged] = useState<Map<string, Decision | null>>(new Map());
  const [tab, setTab] = useState<Tab>("queue");
  const [filter, setFilter] = useState<Filter>("all");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string; url?: string } | null>(null);

  useEffect(() => {
    setSession(loadSession());
    setReady(true);
  }, []);

  const load = useCallback(
    async (s: Session) => {
      setLoadError("");
      try {
        const [rv, df] = await Promise.all([
          fetch(`${dataBase}/review.json`, { cache: "no-store" }).then((r) => {
            if (!r.ok) throw new Error(`review.json: HTTP ${r.status} (данните още не съдържат опашка за преглед)`);
            return r.json() as Promise<ReviewDoc>;
          }),
          getTextFile(s.token, s.repo, REVIEW_DECISIONS_PATH, branch),
        ]);
        setReview(rv);
        setFile(df ? (JSON.parse(df.text) as DecisionsFile) : { version: 1, decisions: [] });
      } catch (e) {
        setLoadError(explain(e));
      }
    },
    [dataBase, branch],
  );

  useEffect(() => {
    if (session) void load(session);
  }, [session, load]);

  const decided = useMemo(() => new Map((file?.decisions ?? []).map((d) => [decisionKey(d), d])), [file]);
  const queue = useMemo(
    () => (review?.items ?? []).filter((it) => !isSettled(it, decided.get(it.id))),
    [review, decided],
  );
  const shownQueue = queue.filter((it) => filter === "all" || (filter === "held") === it.held);
  const heldCount = queue.filter((it) => it.held).length;

  function decide(item: ReviewItem, value: DecisionValue | null) {
    setNotice(null);
    setStaged((prev) => {
      const next = new Map(prev);
      if (value === null) next.delete(item.id);
      else
        next.set(item.id, {
          chain: item.chain,
          group: item.group,
          code: item.code,
          decision: value,
          unit_price: item.unit_price,
          name: item.name,
          chain_name: item.chain_name,
          decided_at: new Date().toISOString().slice(0, 10),
        });
      return next;
    });
  }

  function stageRemoval(d: Decision) {
    setNotice(null);
    setStaged((prev) => {
      const next = new Map(prev);
      const k = decisionKey(d);
      if (next.has(k) && next.get(k) === null) next.delete(k);
      else next.set(k, null);
      return next;
    });
  }

  async function save() {
    if (!session || staged.size === 0) return;
    setSaving(true);
    setNotice(null);
    try {
      let result: { commitUrl: string } | null = null;
      let merged: Decision[] = [];
      let base: DecisionsFile = { version: 1, decisions: [] };
      for (let attempt = 0; attempt < 2 && !result; attempt++) {
        const fresh = await getTextFile(session.token, session.repo, REVIEW_DECISIONS_PATH, branch);
        base = fresh ? (JSON.parse(fresh.text) as DecisionsFile) : { version: 1, decisions: [] };
        merged = mergeDecisions(base.decisions ?? [], staged);
        const n = staged.size;
        try {
          result = await putTextFile(
            session.token,
            session.repo,
            REVIEW_DECISIONS_PATH,
            branch,
            serializeDecisions(base, merged),
            `admin: ${n} ${n === 1 ? "решение" : "решения"} за цени`,
            fresh?.sha ?? null,
          );
        } catch (e) {
          // someone else changed the file in the meantime: re-read and try once more
          if (!(e instanceof GitHubError && (e.status === 409 || e.status === 422)) || attempt === 1) throw e;
        }
      }
      setFile({ ...base, decisions: merged });
      setStaged(new Map());
      setNotice({
        ok: true,
        text: "Записано. Данните на сайта се преизчисляват автоматично (GitHub Actions), после Cloudflare Pages публикува новата версия — обикновено до 10 минути.",
        url: result?.commitUrl,
      });
    } catch (e) {
      setNotice({ ok: false, text: `Не е записано: ${explain(e)}` });
    } finally {
      setSaving(false);
    }
  }

  function logout() {
    saveSession(null, false);
    setSession(null);
    setReview(null);
    setFile(null);
    setStaged(new Map());
  }

  if (!ready) return null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Преглед на съмнителни цени</h1>
          <p className="text-muted">
            Цени, които са много под или над медианата за продуктовата група. „Скритите“ не се показват на сайта, докато
            не ги одобрите.
          </p>
        </div>
        {session && (
          <div className="text-right text-sm">
            <p className="text-muted">{session.repo}</p>
            <button type="button" onClick={logout} className="font-medium text-primary underline">
              Изход
            </button>
          </div>
        )}
      </header>

      {!session ? (
        <Login
          defaultRepo={defaultRepo}
          onLogin={(s, remember) => {
            saveSession(s, remember);
            setSession(s);
          }}
        />
      ) : loadError ? (
        <div role="alert" className="space-y-3 rounded-lg border border-up p-4">
          <p className="font-medium text-up">{loadError}</p>
          <button type="button" onClick={() => void load(session)} className={`${btn} border border-control`}>
            Опитай пак
          </button>
        </div>
      ) : !review || !file ? (
        <p aria-live="polite">Зареждане…</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            Данни към {formatDate(review.data_date)} · генерирани {formatTimestamp(review.generated_at)} · праг: под{" "}
            {Math.round(review.thresholds.low * 100)}% или над {review.thresholds.high}× медианата (скриване под{" "}
            {Math.round(review.thresholds.hold_low * 100)}% или над {review.thresholds.hold_high}×)
          </p>

          <div role="tablist" aria-label="Изглед" className="flex gap-2 border-b border-line">
            {(
              [
                ["queue", `Чакащи (${queue.length})`],
                ["decided", `Решения (${file.decisions.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`-mb-px min-h-11 border-b-4 px-3 font-semibold ${tab === k ? "border-primary text-primary" : "border-transparent text-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "queue" ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="adm-filter" className="font-medium">
                  Покажи
                </label>
                <select
                  id="adm-filter"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as Filter)}
                  className="min-h-11 rounded-md border border-control px-3"
                >
                  <option value="all">всички ({queue.length})</option>
                  <option value="held">само скритите ({heldCount})</option>
                  <option value="shown">само показваните ({queue.length - heldCount})</option>
                </select>
              </div>
              {shownQueue.length === 0 ? (
                <p className="rounded-lg bg-bg2 p-4">Няма чакащи цени за преглед. 🎉</p>
              ) : (
                <ul className="space-y-3">
                  {shownQueue.map((it) => (
                    <ItemCard key={it.id} item={it} staged={staged.get(it.id)} onDecide={decide} />
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <section className="space-y-3">
              {file.decisions.length === 0 ? (
                <p className="rounded-lg bg-bg2 p-4">Още няма взети решения.</p>
              ) : (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {file.decisions.map((d) => {
                    const k = decisionKey(d);
                    const removing = staged.has(k) && staged.get(k) === null;
                    return (
                      <li key={k} className={`flex flex-wrap items-center justify-between gap-3 p-3 ${removing ? "opacity-50" : ""}`}>
                        <div className="min-w-0">
                          <p className="font-semibold break-words">
                            <span className={d.decision === "approved" ? "text-primary" : "text-up"}>
                              {d.decision === "approved" ? "✓ Одобрена" : "✕ Отхвърлена"}
                            </span>{" "}
                            · {d.name ?? d.code}
                          </p>
                          <p className="text-sm text-muted">
                            {d.chain_name ?? d.chain} · {d.group} · код {d.code}
                            {d.unit_price != null && ` · ${d.unit_price.toLocaleString("bg-BG")} €/ед.`}
                            {d.decided_at && ` · ${formatDate(d.decided_at)}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-pressed={removing}
                          onClick={() => stageRemoval(d)}
                          className={`${btn} border border-control`}
                        >
                          {removing ? "Остави" : "Отмени решението"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {notice && (
            <div role="status" className={`rounded-lg border p-4 ${notice.ok ? "border-primary bg-best" : "border-up bg-red-50"}`}>
              <p className="font-medium">{notice.text}</p>
              {notice.url && (
                <p className="mt-1 text-sm">
                  <a href={notice.url} target="_blank" rel="noopener" className="text-primary underline">
                    Промяната в GitHub
                  </a>{" "}
                  ·{" "}
                  <a
                    href={`https://github.com/${session.repo}/actions`}
                    target="_blank"
                    rel="noopener"
                    className="text-primary underline"
                  >
                    Обновяване на данните (Actions)
                  </a>
                </p>
              )}
            </div>
          )}
        </>
      )}

      {session && staged.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="font-semibold">
              {staged.size} {staged.size === 1 ? "незаписана промяна" : "незаписани промени"}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setStaged(new Map())} disabled={saving} className={`${btn} border border-control`}>
                Откажи
              </button>
              <button type="button" onClick={() => void save()} disabled={saving} className={`${btn} bg-primary text-white`}>
                {saving ? "Записване…" : "Запази и обнови сайта"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
