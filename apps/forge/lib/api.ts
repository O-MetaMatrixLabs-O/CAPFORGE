/** Server-side access to the CAPFORGE control-plane API. Called from server components only, never from the browser. */

export const API_URL = process.env.CAPFORGE_API_URL ?? "http://127.0.0.1:4317";

export type Fetched<T> = { ok: true; data: T } | { ok: false; error: string; status?: number };

export async function api<T>(path: string): Promise<Fetched<T>> {
  try {
    const res = await fetch(`${API_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body.error?.message) detail = body.error.message;
      } catch {
        /* keep the status line */
      }
      return { ok: false, error: detail, status: res.status };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
