import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { saves } from "../../src/state/saving.js";
import { state } from "../../src/state/store.js";
import { WatchlistTMDB } from "../../src/tmdb.js";
import { ItemRow } from "../../src/ui/react/ItemRow.js";
import { renderLive, seed } from "./harness.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const tmdb = { id: 1, mediaType: "movie", overview: "Long overview", year: 2020 };
const tvSeasons = [
  { number: 1, episodes: 10, year: 2020 },
  { number: 2, episodes: 8, year: 2022 },
  { number: 3, episodes: 8, year: 2024 }
];
const tvTmdb = { id: 42, mediaType: "tv", overview: "Series overview", year: 2020, seasons: tvSeasons };

describe("ItemRow", () => {
  test("watched card keeps both ratings visible and opens comments on demand", () => {
    seed([{ id: "w", title: "Seen", status: "watched", ratings: { S: 8, L: 7.5 }, comments: { S: "Good", L: "" }, tmdb }]);
    const { container } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    expect(container.querySelector(".catalog-overview")?.classList.contains("clamp")).toBe(true);
    expect(container.querySelectorAll(".rating-line")).toHaveLength(2);
    expect(screen.queryByText("Good")).toBeNull();
    const comments = screen.getByRole("button", { name: "Комментарии (1)" });
    expect(comments.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(comments);
    expect(screen.getByText("Good")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Скрыть комментарии" }));
    expect(screen.queryByText("Good")).toBeNull();
    expect(container.querySelectorAll(".rating-line")).toHaveLength(2);
  });

  test("dropped cards open only the requested discussion", () => {
    seed(["a", "b"].map(id => ({ id, title: id, status: "dropped", comments: { S: "Text " + id }, tmdb })));
    renderLive(() => <>{state.data!.items.map(item => <ItemRow key={item.id} item={item} />)}</>);
    const toggles = screen.getAllByRole("button", { name: "Комментарии (1)" });
    fireEvent.click(toggles[1]!);
    expect(screen.queryByText("Text a")).toBeNull();
    expect(screen.getByText("Text b")).toBeTruthy();
  });

  test("collapse toggle hides the body and survives re-renders", () => {
    seed([{ id: "w", title: "Seen", status: "watched", ratings: { S: 8, L: null }, tmdb }]);
    const { container } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    const toggle = screen.getByRole("button", { name: "Свернуть" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(container.querySelector(".item-body")).toBeNull();
    expect(screen.getByRole("button", { name: "Развернуть" }).getAttribute("aria-expanded")).toBe("false");
  });

  test("other statuses keep the clamped overview and have no collapse toggle", () => {
    seed([{ id: "p", title: "Later", status: "planned", tmdb }]);
    const { container } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    expect(container.querySelector(".catalog-overview")?.classList.contains("clamp")).toBe(true);
    expect(container.querySelector(".card-toggle")).toBeNull();
  });

  test("tv card shows one toggle button per season; watched seasons are pressed and independent", () => {
    seed([
      { id: "tv1", title: "Сериал", type: "series", status: "dropped", tmdb: tvTmdb, watchedSeasons: [2] },
      { id: "m1", title: "Фильм", type: "movie", status: "watching", tmdb }
    ], { token: "t", login: "serchg0george", person: "S" });

    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const { container, unmount } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);

    expect(container.querySelector("select")).toBeNull();
    const group = screen.getByRole("group", { name: "Просмотренные сезоны: Сериал" });
    const buttons = [...group.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Сезон 1", "✓Сезон 2", "Сезон 3"]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    expect(buttons[1]!.classList.contains("watched")).toBe(true);
    expect(buttons[0]!.title).toBe("Серий: 10 · 2020");

    // Season 3 can be watched without season 1.
    fireEvent.click(screen.getByRole("button", { name: "Сезон 3" }));
    expect(state.data!.items[0]!.watchedSeasons).toEqual([2, 3]);
    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    expect(enqueueSpy.mock.calls[0]![0]).toMatchObject({ op: { kind: "setSeasonWatched", itemId: "tv1", season: 3, watched: true } });

    fireEvent.click(screen.getByRole("button", { name: "Сезон 2" }));
    expect(state.data!.items[0]!.watchedSeasons).toEqual([3]);
    expect(enqueueSpy.mock.calls[1]![0]).toMatchObject({ op: { kind: "setSeasonWatched", season: 2, watched: false } });
    expect(screen.getByRole("button", { name: "Сезон 2" }).getAttribute("aria-pressed")).toBe("false");
    unmount();

    renderLive(() => <ItemRow item={state.data!.items[1]!} />);
    expect(screen.queryByRole("group", { name: /Просмотренные сезоны/ })).toBeNull();
  });

  test("a single-season series still gets its button; read-only visitors see disabled buttons", () => {
    seed([{ id: "tv1", title: "Мини", type: "series", status: "watched", tmdb: { ...tvTmdb, seasons: [tvSeasons[0]] }, watchedSeasons: [1] }]);
    renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    const btn = screen.getByRole("button", { name: "Сезон 1" }) as HTMLButtonElement;
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.disabled).toBe(true);
  });

  test("without seasons: 'Загрузить сезоны' fetches once, saves them and renders buttons", async () => {
    seed([
      { id: "tv1", title: "Без сезонов", type: "series", status: "watching", tmdb: { id: 99, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40 } }
    ], { token: "t", login: "serchg0george", person: "S" });

    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue({
      title: "Без сезонов",
      genres: [],
      tmdb: { id: 99, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40, seasons: tvSeasons.slice(0, 2) }
    });

    renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    fireEvent.click(screen.getByRole("button", { name: "Загрузить сезоны" }));
    fireEvent.click(screen.getByRole("button", { name: "Загружаю сезоны…" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Сезон 2" })).toBeTruthy());
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledWith("https://www.themoviedb.org/tv/99", expect.any(AbortSignal));
    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    expect(enqueueSpy.mock.calls[0]![0]).toMatchObject({ op: { kind: "setTmdbSeasons", itemId: "tv1" } });
    expect(screen.queryByRole("button", { name: "Загрузить сезоны" })).toBeNull();
  });

  test("missing TMDB token shows the hint; an empty TMDB result creates no op; no button for visitors", async () => {
    const show = { id: "tv1", title: "Шоу", type: "series", status: "watching", tmdb: { id: 100, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40 } };
    seed([show], { token: "t", login: "serchg0george", person: "S" });

    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const { unmount } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    fireEvent.click(screen.getByRole("button", { name: "Загрузить сезоны" }));
    await waitFor(() => expect(screen.getByText("Добавьте токен TMDB в ⚙")).toBeTruthy());
    expect(enqueueSpy).toHaveBeenCalledTimes(0);
    unmount();

    vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue({
      title: "Шоу",
      genres: [],
      tmdb: { id: 100, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40, seasons: [] }
    });
    const second = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    fireEvent.click(screen.getByRole("button", { name: "Загрузить сезоны" }));
    await waitFor(() => expect(screen.getByText("В TMDB у этого сериала нет сезонов.")).toBeTruthy());
    expect(enqueueSpy).toHaveBeenCalledTimes(0);
    second.unmount();

    seed([show]);
    renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    expect(screen.queryByRole("button", { name: "Загрузить сезоны" })).toBeNull();
  });

  test("auto-loads seasons once when the card scrolls into view, without retrying a failure", async () => {
    const observers: { cb: IntersectionObserverCallback; disconnected: boolean }[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      private entry: { cb: IntersectionObserverCallback; disconnected: boolean };
      constructor(cb: IntersectionObserverCallback) { this.entry = { cb, disconnected: false }; observers.push(this.entry); }
      observe(): void {}
      disconnect(): void { this.entry.disconnected = true; }
    });
    const show = { id: "tv7", title: "Авто", type: "series", status: "watching", tmdb: { id: 777, mediaType: "tv", originalTitle: "Auto", year: 2021, overview: "", posterPath: null, runtime: 40 } };
    seed([show], { token: "t", login: "serchg0george", person: "S" });
    vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockRejectedValue(new Error("TMDB недоступен."));

    const first = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    expect(lookupSpy).not.toHaveBeenCalled();
    const visible = [{ isIntersecting: true }] as unknown as IntersectionObserverEntry[];
    observers.at(-1)!.cb(visible, {} as IntersectionObserver);
    await waitFor(() => expect(lookupSpy).toHaveBeenCalledTimes(1));
    // A silent failure: no hint, the button stays for a manual retry.
    await waitFor(() => expect(screen.getByRole("button", { name: "Загрузить сезоны" })).toBeTruthy());
    expect(screen.queryByText("TMDB недоступен.")).toBeNull();
    first.unmount();

    renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    observers.at(-1)?.cb(visible, {} as IntersectionObserver);
    await Promise.resolve();
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
