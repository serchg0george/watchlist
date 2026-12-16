import { afterEach, expect, test, vi } from "vitest";
import { LS_DATA_CACHE } from "../../src/config.js";
import { GitHubRepository } from "../../src/data/github.js";
import type { LoadedData } from "../../src/data/repository.js";
import { normalize } from "../../src/domain/normalize.js";
import { applyAndSave, loadAll, saves } from "../../src/state/saving.js";
import { readLocal, state } from "../../src/state/store.js";
import { seed } from "./harness.js";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

test("a slow refresh cannot overwrite the rating or cache after a save has finished", async () => {
  const items = [{ id: "one", title: "Test", type: "movie", ratings: { S: 4, L: null } }];
  seed(items, { token: "fixture", login: "S", person: "S" });
  let finish!: (data: LoadedData) => void;
  const response = new Promise<LoadedData>(resolve => { finish = resolve; });
  vi.spyOn(GitHubRepository.prototype, "load").mockReturnValue(response);
  vi.spyOn(GitHubRepository.prototype, "save").mockImplementation(async (_token, apply) => {
    const data = normalize({ items });
    apply(data);
    return { data, branch: "current" };
  });
  const refresh = loadAll({ silent: true });
  applyAndSave({ kind: "rate", itemId: "one", person: "S", rating: 9 });
  await saves.wait();
  finish({ data: normalize({ items }), branch: "stale" });
  await refresh;
  expect(state.data?.items[0]?.ratings.S).toBe(9);
  expect(readLocal(LS_DATA_CACHE)).toMatchObject({ branch: "current", data: { items: [{ ratings: { S: 9 } }] } });
});
