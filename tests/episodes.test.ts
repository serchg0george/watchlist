import assert from "node:assert/strict";
import { test } from "node:test";
import { progress } from "../src/domain/episodes.js";
import { normalize } from "../src/domain/normalize.js";
import { applyOp, isOp } from "../src/domain/ops.js";
import { validateData } from "../src/domain/validate.js";
import { WatchlistTMDB } from "../src/tmdb.js";

const season = (number: number, episodes: number) => ({ number, episodes, year: null });
const series = () => normalize({ items: [{
  id: "tv", title: "Test", type: "series", watchedSeasons: [1],
  tmdb: { mediaType: "tv", id: 8, seasons: [season(1, 3), season(2, 2)] }
}] });
const mark = (season: number, episode: number, watched = true) =>
  ({ kind: "setEpisodeWatched" as const, itemId: "tv", season, episode, watched });

test("old season flags expand on uncheck, first missing episode wins and a replay preserves other edits", () => {
  const data = series();
  const item = data.items[0]!;
  assert.deepEqual(progress(item), { total: 5, watched: 3, next: { season: 2, number: 1 } });
  const op = mark(1, 2, false);
  assert.ok(isOp(JSON.parse(JSON.stringify(op))));
  applyOp(data, op, "s");
  applyOp(data, mark(2, 2), "l");
  applyOp(data, op, "s");
  assert.deepEqual(item.watchedEpisodes, { 1: [1, 3], 2: [2] });
  assert.deepEqual(progress(item).next, { season: 1, number: 2 });
  assert.deepEqual(validateData(data).errors, []);
  applyOp(data, mark(1, 2), "s");
  applyOp(data, mark(2, 1), "l");
  assert.deepEqual(item.watchedSeasons, [1, 2]);
  assert.equal(item.watchedEpisodes, undefined);
  assert.equal(progress(item).next, undefined);
  assert.equal(item.status, "planned");
});

test("whole-season operations clear partial state and metadata growth does not auto-watch new episodes", () => {
  const data = series();
  const item = data.items[0]!;
  applyOp(data, mark(2, 2), "s");
  applyOp(data, { kind: "setSeasonWatched", itemId: "tv", season: 2, watched: true }, "l");
  assert.equal(item.watchedEpisodes, undefined);
  applyOp(data, { kind: "setTmdbSeasons", itemId: "tv", seasons: [season(1, 4)] }, "s");
  assert.deepEqual(item.watchedEpisodes, { 1: [1, 2, 3] });
  assert.deepEqual(progress(item).next, { season: 1, number: 4 });
  applyOp(data, mark(1, 5), "l");
  applyOp(data, mark(2, 2), "s");
  assert.equal(progress(item).watched, 3);
  data.items = [];
  applyOp(data, mark(1, 1), "s");
  assert.equal(data.items.length, 0);
});

test("manual seasons round-trip without TMDB and spoiler comments retain their episode", () => {
  const data = normalize({ items: [{ id: "tv", title: "Test", type: "series" }] });
  const op = { kind: "setManualSeason" as const, itemId: "tv", season: 1, episodes: 2 };
  applyOp(data, op, "s");
  applyOp(data, mark(1, 1), "s");
  applyOp(data, op, "s");
  applyOp(data, { kind: "addReply", itemId: "tv", reply: {
    id: "abc", to: "tv", at: "2026-01-10T00:00:00Z", by: "S", text: "Test", episode: { season: 1, number: 1 }, spoiler: true
  } }, "s");
  const item = normalize(JSON.parse(JSON.stringify(data))).items[0]!;
  assert.deepEqual(progress(item), { total: 2, watched: 1, next: { season: 1, number: 2 } });
  assert.equal(item.replies[0]?.spoiler, true);
  assert.deepEqual(item.replies[0]?.episode, { season: 1, number: 1 });
  applyOp(data, mark(1, 2), "s");
  assert.deepEqual(validateData(data).errors, []);
});

test("TMDB credits and safe backdrops are extracted without retaining the raw response", () => {
  const raw = { id: 1, title: "Test", backdrop_path: "/ok.jpg",
    credits: { crew: [{ job: "Director", name: "D" }], cast: [{ name: "A" }, null] } };
  const meta = WatchlistTMDB.asMetadata(raw, "movie").tmdb;
  assert.equal(meta.backdropPath, "/ok.jpg");
  assert.equal(meta.director, "D");
  assert.deepEqual(meta.cast, ["A"]);
  assert.equal(WatchlistTMDB.asMetadata({ ...raw, backdrop_path: "//invalid" }, "movie").tmdb.backdropPath, undefined);
});
