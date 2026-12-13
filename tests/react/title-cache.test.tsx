import { afterEach, expect, test, vi } from "vitest";
import type { TmdbMetadata } from "../../src/domain/types.js";
import { cachedTitle, loadTitle } from "../../src/title-cache.js";
import { WatchlistTMDB } from "../../src/tmdb.js";

const film: TmdbMetadata = {
  id: 12, mediaType: "movie", originalTitle: "Movie", year: 2020, overview: "Story",
  posterPath: "/cover.jpg", runtime: 123
};
const hit = { title: "Movie", genres: [], tmdb: { ...film, backdropPath: "/wide.jpg" } };

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

test("hover and open share a lookup, then the first render can use stored art", async () => {
  const lookup = vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(hit);
  await Promise.all([loadTitle(film), loadTitle(film)]);
  expect(cachedTitle(film)?.backdropPath).toBe("/wide.jpg");
  expect(cachedTitle({ ...film, mediaType: "tv" })).toBeUndefined();
  await loadTitle(film);
  expect(lookup).toHaveBeenCalledTimes(1);
  const later = Date.now() + 8 * 86400000;
  vi.spyOn(Date, "now").mockReturnValue(later);
  expect(cachedTitle(film)).toBeUndefined();
});

test("offline failures and corrupt storage allow a retry", async () => {
  localStorage.setItem("watchlist.titleDetails.v1", "{");
  const lookup = vi.spyOn(WatchlistTMDB, "lookup").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(hit);
  await expect(loadTitle(film)).rejects.toThrow("offline");
  expect(cachedTitle(film)).toBeUndefined();
  await loadTitle(film);
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(cachedTitle(film)?.backdropPath).toBe("/wide.jpg");
});

test("the cache only keeps the last 60 titles", async () => {
  vi.spyOn(WatchlistTMDB, "lookup").mockImplementation(async url => ({
    ...hit, tmdb: { ...hit.tmdb, id: Number(url.split("/").pop()) }
  }));
  for (let id = 1; id <= 61; id++) await loadTitle({ ...film, id });
  expect(cachedTitle({ ...film, id: 1 })).toBeUndefined();
  expect(cachedTitle({ ...film, id: 2 })?.backdropPath).toBe("/wide.jpg");
});
