import type { TmdbMetadata } from "./domain/types.js";
import { parseStoredMetadata } from "./stored-metadata.js";
import { WatchlistTMDB } from "./tmdb.js";

const KEY = "watchlist.titleDetails.v1";
const TTL = 7 * 24 * 60 * 60 * 1000;
const LIMIT = 60;
const pending = new Map<string, Promise<TmdbMetadata>>();
const keyOf = (meta: TmdbMetadata): string => `${meta.mediaType}/${meta.id}`;

function entries(): { at: number; meta: TmdbMetadata }[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (Array.isArray(data)) {
      const now = Date.now();
      return data.slice(0, LIMIT).filter(row => typeof row?.at === "number" && row.at <= now && now - row.at < TTL && row.meta);
    }
  } catch { /* Storage can be disabled or corrupt. */ }
  return [];
}

export function cachedTitle(meta: TmdbMetadata): TmdbMetadata | undefined {
  if (!Number.isSafeInteger(meta.id) || meta.id < 1) return meta;
  if (meta.backdropPath && (meta.mediaType === "tv" ? meta.seasons?.length : meta.cast?.length && meta.director)) return meta;
  const hit = entries().find(row => keyOf(row.meta) === keyOf(meta));
  return parseStoredMetadata(hit?.meta) ?? undefined;
}

// A hover, a tap and a dialog opening can all share the same bounded request.
export function loadTitle(meta: TmdbMetadata): Promise<TmdbMetadata> {
  const cached = cachedTitle(meta);
  if (cached) return Promise.resolve(cached);
  const key = keyOf(meta);
  const active = pending.get(key);
  if (active) return active;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const request = WatchlistTMDB.lookup(`https://www.themoviedb.org/${key}`, controller.signal, true)
    .then(({ tmdb }) => {
      if (keyOf(tmdb) !== key) throw new Error("Unexpected TMDB title");
      const rows = entries().filter(row => keyOf(row.meta) !== key);
      rows.unshift({ at: Date.now(), meta: tmdb });
      try { localStorage.setItem(KEY, JSON.stringify(rows.slice(0, LIMIT))); } catch { /* Quota or private mode. */ }
      return tmdb;
    }).finally(() => {
      clearTimeout(timeout);
      pending.delete(key);
    });
  pending.set(key, request);
  return request;
}

export const backdropUrl = (path: string): string => `https://image.tmdb.org/t/p/w1280${path}`;

export async function warmTitle(meta: TmdbMetadata): Promise<void> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData || !navigator.onLine) return;
  const title = await loadTitle(meta).catch(() => meta);
  const path = WatchlistTMDB.safePoster(meta.backdropPath || title.backdropPath);
  if (!path) return;
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = backdropUrl(path);
}
