import "server-only";

interface Entry<T> { value: T; expires: number; storedAt: number; }
type G = typeof globalThis & { __aeronexCache?: Map<string, Entry<unknown>> };
const g = globalThis as G;
const store = (g.__aeronexCache ??= new Map());

/**
 * In-process TTL cache with stale-on-error: if the loader fails and a stale value exists, it is returned
 * with `stale: true` so the UI can show its age instead of fabricating data.
 */
export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<{ value: T; cachedAt: number; stale: boolean }> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > now) return { value: hit.value, cachedAt: hit.storedAt, stale: false };
  try {
    const value = await loader();
    store.set(key, { value, expires: now + ttlMs, storedAt: now });
    if (store.size > 2000) for (const k of [...store.keys()].slice(0, 500)) store.delete(k);
    return { value, cachedAt: now, stale: false };
  } catch (e) {
    if (hit) return { value: hit.value, cachedAt: hit.storedAt, stale: true };
    throw e;
  }
}

export const USER_AGENT = "AERONEX-EFB/0.1 (flight-simulation planning tool)";

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), init.timeoutMs ?? 12000);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal, headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) }, cache: "no-store" });
    if (res.status === 204) return [] as unknown as T;
    if (!res.ok) {
      // Include the provider's short explanation (JSON "reason"/"error" or plain text), never the URL (may carry a key).
      const body = (await res.text().catch(() => "")).slice(0, 400);
      let why = "";
      try { const j = JSON.parse(body); why = String(j.reason ?? j.error ?? j.message ?? j.fetch?.status ?? ""); } catch { why = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); }
      throw new Error(`${new URL(url).host} responded HTTP ${res.status}${why ? `: ${why.slice(0, 160)}` : ""}`);
    }
    const text = await res.text();
    if (!text.trim()) return [] as unknown as T;
    return JSON.parse(text) as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error(`${new URL(url).host} timed out`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}
