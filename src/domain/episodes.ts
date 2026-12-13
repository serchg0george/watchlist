import type { Item, TmdbSeason } from "./types.js";
import { asRecord } from "./guards.js";

export function isSeries(item: Item): boolean {
  return item.tmdb ? item.tmdb.mediaType === "tv" : ["series", "show"].includes(item.type);
}

export function seasonsOf(item: Item): TmdbSeason[] {
  if (!isSeries(item)) return [];
  const source = item.tmdb?.seasons?.length ? item.tmdb.seasons : item.manualSeasons;
  if (!Array.isArray(source)) return [];
  return source.filter(s => s && Number.isSafeInteger(s.number) && s.number > 0 &&
    Number.isSafeInteger(s.episodes) && s.episodes >= 0 && s.episodes <= 10000).sort((a, b) => a.number - b.number);
}

export function episodeCode(season: number, number: number): string {
  return "S" + String(season).padStart(2, "0") + "E" + String(number).padStart(2, "0");
}

export function progress(item: Item) {
  let total = 0, watched = 0;
  let next: { season: number; number: number } | undefined;
  for (const s of seasonsOf(item)) {
    total += s.episodes;
    if (item.watchedSeasons?.includes(s.number)) { watched += s.episodes; continue; }
    const seen = new Set(item.watchedEpisodes?.[s.number]);
    watched += seen.size;
    if (!next && s.episodes > seen.size) {
      let number = 1;
      while (seen.has(number)) number++;
      next = { season: s.number, number };
    }
  }
  return { total, watched, next };
}

function range(end: number): number[] {
  return Array.from({ length: end }, (_, i) => i + 1);
}

export function setProgress(item: Item, season: TmdbSeason, watched: boolean, episode?: number): void {
  const full = new Set(item.watchedSeasons);
  const partial = { ...item.watchedEpisodes };
  const n = season.number;
  if (episode !== undefined) {
    if (!Number.isInteger(episode) || episode < 1 || episode > season.episodes) return;
    const seen = new Set(full.has(n) ? range(season.episodes) : partial[n]);
    if (watched) seen.add(episode); else seen.delete(episode);
    watched = seen.size === season.episodes;
    if (seen.size && !watched) partial[n] = [...seen].sort((a, b) => a - b);
    else delete partial[n];
  } else delete partial[n];
  if (watched) full.add(n); else full.delete(n);
  if (full.size) item.watchedSeasons = [...full].sort((a, b) => a - b);
  else delete item.watchedSeasons;
  if (Object.keys(partial).length) item.watchedEpisodes = partial;
  else delete item.watchedEpisodes;
}

// Keep the old episode count when an in-progress series gains new episodes.
export function reconcileProgress(item: Item, previous: TmdbSeason[]): void {
  const seasons = seasonsOf(item);
  const full = new Set(item.watchedSeasons?.filter(n => seasons.some(s => s.number === n)));
  const partial: Record<number, number[]> = {};
  const raw = asRecord(item.watchedEpisodes);
  for (const s of seasons) {
    const n = s.number;
    const old = previous.find(x => x.number === n);
    if (full.has(n)) {
      if (!old || old.episodes >= s.episodes) continue;
      full.delete(n);
      if (old.episodes) partial[n] = range(old.episodes);
      continue;
    }
    const entries = raw?.[n];
    if (!Array.isArray(entries)) continue;
    const seen = new Set<number>(entries.filter(e => Number.isInteger(e) && e > 0 && e <= s.episodes));
    if (seen.size && seen.size === s.episodes) full.add(n);
    else if (seen.size) partial[n] = [...seen].sort((a, b) => a - b);
  }
  if (full.size) item.watchedSeasons = [...full].sort((a, b) => a - b);
  else delete item.watchedSeasons;
  if (Object.keys(partial).length) item.watchedEpisodes = partial;
  else delete item.watchedEpisodes;
}
