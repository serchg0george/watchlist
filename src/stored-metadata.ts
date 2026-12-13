import { asRecord } from "./domain/guards.js";
import type { TmdbMetadata, TmdbSeason } from "./domain/types.js";
import { WatchlistTMDB } from "./tmdb.js";

export function parseStoredMetadata(raw: unknown): TmdbMetadata | null {
  const tmdb = asRecord(raw);
  if (!tmdb || typeof tmdb.id !== "number" || !Number.isSafeInteger(tmdb.id) || tmdb.id <= 0) return null;
  if (tmdb.mediaType !== "movie" && tmdb.mediaType !== "tv") return null;
  let seasons: TmdbSeason[] | undefined;
  if (tmdb.mediaType === "tv" && Array.isArray(tmdb.seasons)) {
    seasons = [];
    for (const entry of tmdb.seasons) {
      const s = asRecord(entry);
      if (!s || typeof s.number !== "number" || !Number.isInteger(s.number) || s.number < 1) continue;
      const episodes = typeof s.episodes === "number" && Number.isInteger(s.episodes) && s.episodes >= 0 ? s.episodes : 0;
      const year = s.year === null || (typeof s.year === "number" && Number.isInteger(s.year)) ? s.year : null;
      seasons.push({ number: s.number, episodes, year });
    }
  }
  return {
    id: tmdb.id,
    mediaType: tmdb.mediaType,
    originalTitle: String(tmdb.originalTitle || ""),
    year: typeof tmdb.year === "number" && Number.isInteger(tmdb.year) ? tmdb.year : null,
    overview: String(tmdb.overview || ""),
    posterPath: WatchlistTMDB.safePoster(tmdb.posterPath),
    ...(WatchlistTMDB.safePoster(tmdb.backdropPath) ? { backdropPath: String(tmdb.backdropPath) } : {}),
    ...(typeof tmdb.director === "string" ? { director: tmdb.director } : {}),
    ...(Array.isArray(tmdb.cast) ? { cast: tmdb.cast.filter((v): v is string => typeof v === "string") } : {}),
    runtime: typeof tmdb.runtime === "number" && Number.isInteger(tmdb.runtime) ? tmdb.runtime : null,
    ...(typeof tmdb.imdbId === "string" && /^tt\d+$/.test(tmdb.imdbId) ? { imdbId: tmdb.imdbId } : {}),
    ...(seasons ? { seasons } : {})
  };
}
