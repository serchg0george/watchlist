import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ListTab } from "../../src/ui/react/ListTab.js";
import { computeListView, currentSort } from "../../src/ui/react/listView.js";
import { canPickAnother, currentTitle, pickRandom } from "../../src/ui/react/titleRoute.js";
import { getToast, hideToast } from "../../src/state/toast.js";
import { saves } from "../../src/state/saving.js";
import { state } from "../../src/state/store.js";
import { renderLive, seed } from "./harness.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const items = [
  { id: "p", title: "Planned one", status: "planned" },
  { id: "g", title: "Going", status: "watching" },
  { id: "w", title: "Done", status: "watched" }
];

describe("ListTab", () => {
  test("chips filter planned vs watching and show counts", () => {
    seed(items);
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["Planned one"]);
    fireEvent.click(screen.getByRole("button", { name: /Смотрим/ }));
    expect(state.statusFilter).toBe("watching");
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["Going"]);
    expect(container.querySelector('.chip[data-key="all"] .count')?.textContent).toBe("1");
  });

  test("search narrows the list and shows the empty message", () => {
    seed(items);
    renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    fireEvent.change(screen.getByPlaceholderText("Поиск…"), { target: { value: "nothing" } });
    expect(screen.getByText("Ничего не найдено")).toBeTruthy();
  });

  test("watched tab lists watched items", () => {
    seed(items, { tab: "watched" });
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["Done"]);
  });

  test("watched tab: same watchedAt is ordered by statusAt, not addedAt", () => {
    seed([
      { id: "late", title: "Added later", status: "watched", addedAt: "2026-11-20", watchedAt: "2026-11-22", statusAt: "2026-11-22T09:00:00.000Z" },
      { id: "early", title: "Added earlier", status: "watched", addedAt: "2026-11-01", watchedAt: "2026-11-22", statusAt: "2026-11-22T21:00:00.000Z" },
      { id: "old", title: "Older", status: "watched", addedAt: "2026-11-21", watchedAt: "2026-11-10" }
    ], { tab: "watched" });
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["Added earlier", "Added later", "Older"]);
  });

  test("dropped tab sorts by droppedAt and has its own sort state", () => {
    seed([
      { id: "a", title: "A", status: "dropped", addedAt: "2026-11-01", droppedAt: "2026-11-05" },
      { id: "b", title: "B", status: "dropped", addedAt: "2026-11-02", droppedAt: "2026-11-09" }
    ], { tab: "dropped" });
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["B", "A"]);
    fireEvent.change(screen.getByLabelText("Сортировка"), { target: { value: "title-asc" } });
    expect(currentSort("dropped")).toBe("title-asc");
    expect(currentSort("planned")).toBe("added-desc");
    expect([...container.querySelectorAll(".item-title")].map((n) => n.textContent)).toEqual(["A", "B"]);
  });
});

describe("Random title", () => {
  afterEach(() => {
    history.replaceState(null, "", location.pathname);
    hideToast();
  });

  test("opens a planned title of the selected type and rerolls in the same history entry", () => {
    const view = { typeFilter: "movie", statusFilter: "watching", search: "Going", sorts: { watching: "title-asc" } } as const;
    seed([
      { id: "one", title: "One", type: "movie", status: "planned" },
      { id: "two", title: "Two", type: "movie", status: "planned" },
      { id: "other", title: "Other", type: "series", status: "planned" },
      { id: "going", title: "Going", type: "movie", status: "watching" }
    ], view);
    const length = history.length;
    expect(canPickAnother("one")).toBe(false);
    pickRandom();
    const first = currentTitle();
    expect(["one", "two"]).toContain(first);
    expect(canPickAnother(first)).toBe(true);
    pickRandom();
    expect(currentTitle()).toBe(first === "one" ? "two" : "one");
    expect(history.length).toBe(length + 1);
    expect(history.state.fromList).toBe(true);
    expect(state).toMatchObject({ ...view, highlightId: null });
  });

  test("does not offer another pick when only one title matches", () => {
    seed([{ id: "a/b", title: "Only", status: "planned" }]);
    pickRandom();
    expect(currentTitle()).toBe("a/b");
    expect(canPickAnother("a/b")).toBe(false);
  });

  test("keeps the list open and shows a message if there is nothing to pick", () => {
    seed(items, { typeFilter: "series" });
    pickRandom();
    expect(currentTitle()).toBe("");
    expect(getToast().message).toBe("В списке «Все» пусто");
  });
});

describe("Card order", () => {
  const cards = [
    { id: "1", title: "Series A", type: "series", status: "watching" },
    { id: "2", title: "Movie", type: "movie", status: "watching" },
    { id: "3", title: "Series B", type: "series", status: "watching" }
  ];

  test("reorders a filtered list without omitting hidden items or overwriting other sorts", () => {
    seed(cards, { token: "test", statusFilter: "watching", search: "Series", sorts: { planned: "rating-desc" } });
    const save = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    const ids = () => [...container.querySelectorAll(".item-row")].map(row => row.getAttribute("data-id"));
    fireEvent.keyDown(screen.getByRole("button", { name: "Переместить: Series B" }), { key: "Home" });
    expect(ids()).toEqual(["3", "1"]);
    expect(currentSort("watching")).toBe("manual");
    expect(currentSort("planned")).toBe("rating-desc");
    expect(state.data?.manualOrder?.watching).toEqual(["3", "1", "2"]);
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Сортировка"), { target: { value: "title-asc" } });
    expect(ids()).toEqual(["1", "3"]);
    fireEvent.change(screen.getByLabelText("Сортировка"), { target: { value: "manual" } });
    expect(ids()).toEqual(["3", "1"]);
    expect(save).toHaveBeenCalledTimes(1);
  });

  test("guests see the shared order but cannot move cards", () => {
    seed(cards, { statusFilter: "watching" });
    state.data!.manualOrder = { watching: ["3", "2", "1"] };
    const { container } = renderLive(() => <ListTab view={computeListView()} hidden={false} />);
    expect(container.querySelector(".item-title")?.textContent).toBe("Series B");
    expect(container.querySelector(".move-handle")).toBeNull();
  });
});
