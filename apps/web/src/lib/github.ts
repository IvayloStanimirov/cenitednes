// Minimal GitHub REST client for the admin page (browser only). The token is a fine-grained personal
// access token limited to this repository with "Contents: Read and write"; it never leaves the browser
// except in requests to api.github.com.

const API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = ((await res.json()) as { message?: string }).message ?? "";
    } catch {
      /* not JSON */
    }
    throw new GitHubError(detail || res.statusText || `HTTP ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}

function encodePath(p: string): string {
  return p.split("/").map(encodeURIComponent).join("/");
}

function fromBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export interface RepoInfo {
  full_name: string;
  default_branch: string;
  permissions?: { push?: boolean };
}

export function getRepo(token: string, repo: string): Promise<RepoInfo> {
  return call<RepoInfo>(token, `/repos/${repo}`);
}

/** A text file and its blob sha (needed to update it). `null` when the file does not exist. */
export async function getTextFile(
  token: string,
  repo: string,
  path: string,
  ref: string,
): Promise<{ text: string; sha: string } | null> {
  try {
    const f = await call<{ content: string; sha: string; encoding: string }>(
      token,
      `/repos/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
    );
    return { text: fromBase64Utf8(f.content), sha: f.sha };
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null;
    throw e;
  }
}

/** Create or update a file in one commit. Fails with 409/422 when `sha` is no longer current. */
export async function putTextFile(
  token: string,
  repo: string,
  path: string,
  branch: string,
  text: string,
  message: string,
  sha: string | null,
): Promise<{ commitUrl: string }> {
  const res = await call<{ commit: { html_url: string } }>(token, `/repos/${repo}/contents/${encodePath(path)}`, {
    method: "PUT",
    body: JSON.stringify({ message, content: toBase64Utf8(text), branch, ...(sha ? { sha } : {}) }),
  });
  return { commitUrl: res.commit.html_url };
}
