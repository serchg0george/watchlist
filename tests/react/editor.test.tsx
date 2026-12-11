import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { TmdbSelection } from "../../src/domain/types.js";
import { draftKey, readDraft, saves } from "../../src/state/saving.js";
import { state } from "../../src/state/store.js";
import { WatchlistTMDB } from "../../src/tmdb.js";
import { Editor } from "../../src/ui/react/Editor.js";
import { renderLive, seed } from "./harness.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const LABEL = "Название или ссылка TMDB / IMDb";

const selection: TmdbSelection = {
  title: "Матрица",
  genres: ["фантастика", "боевик"],
  tmdb: {
    id: 603,
    mediaType: "movie",
    originalTitle: "The Matrix",
    year: 1999,
    overview: "Хакер Нео узнаёт правду о мире.",
    posterPath: "/poster.jpg",
    runtime: 136,
    imdbId: "tt0133093"
  }
};

describe("Editor TMDB refresh", () => {
  test("prefills TMDB link when item already has tmdb and leaves empty otherwise", () => {
    seed([
      { id: "a", title: "Матрица", tmdb: selection.tmdb },
      { id: "b", title: "Без ссылки" }
    ], { token: "t", login: "serchg0george", person: "S" });

    const { unmount } = renderLive(() => <Editor item={state.data!.items[0]!} />);
    expect((screen.getByLabelText(LABEL) as HTMLInputElement).value).toBe("https://www.themoviedb.org/movie/603");
    unmount();

    renderLive(() => <Editor item={state.data!.items[1]!} />);
    expect((screen.getByLabelText(LABEL) as HTMLInputElement).value).toBe("");
  });

  test("loads preview, applies fields + pendingTmdb into draft, and saves preserving comments and ratings", async () => {
    seed([
      {
        id: "m1",
        title: "Матрица (старое)",
        type: "series",
        status: "watched",
        ratings: { S: 9.5, L: 9 },
        comments: { S: "Классика", L: "Топ" },
        replies: [{ id: "r1", to: "S", by: "L", text: "Да", at: "2026-01-01T00:00:00Z" }],
        reactions: { S: { L: ["fire"] } },
        genres: ["старый"],
        watchedAt: "2026-02-02"
      }
    ], { token: "t", login: "serchg0george", person: "S", editingId: "m1" });

    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(selection);
    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});

    const { container } = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "https://www.imdb.com/title/tt0133093/" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));

    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    expect(lookupSpy).toHaveBeenCalledWith("https://www.imdb.com/title/tt0133093/", expect.any(AbortSignal));

    const preview = container.querySelector(".tmdb-preview") as HTMLElement;
    expect(preview.querySelector("del")?.textContent).toBe("Матрица (старое)");
    expect(preview.textContent).toContain("Матрица");
    expect(preview.textContent).toContain("1999");
    expect(preview.textContent).toContain("136 мин");
    expect(preview.textContent).toContain("фантастика · боевик");
    expect(preview.textContent).toContain("Хакер Нео узнаёт правду о мире.");

    fireEvent.click(within(preview).getByRole("button", { name: "Применить" }));
    expect(container.querySelector(".tmdb-preview")).toBeNull();
    expect((screen.getByLabelText("Название") as HTMLInputElement).value).toBe("Матрица");
    expect((screen.getByLabelText("Тип") as HTMLSelectElement).value).toBe("movie");
    expect((screen.getByLabelText("Жанры через запятую") as HTMLInputElement).value).toBe("фантастика, боевик");

    const draft = readDraft(draftKey("item", "m1"));
    expect(draft?.pendingTmdb).toEqual(selection.tmdb);

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(enqueueSpy).toHaveBeenCalledTimes(1);

    const saved = state.data!.items[0]!;
    expect(saved.title).toBe("Матрица");
    expect(saved.type).toBe("movie");
    expect(saved.genres).toEqual(["фантастика", "боевик"]);
    expect(saved.tmdb).toEqual(selection.tmdb);
    expect(saved.ratings).toEqual({ S: 9.5, L: 9 });
    expect(saved.comments).toEqual({ S: "Классика", L: "Топ" });
    expect(saved.replies).toHaveLength(1);
    expect(saved.reactions).toEqual({ S: { L: ["fire"] } });
    expect(saved.watchedAt).toBe("2026-02-02");
  });

  test("disables Apply and warns when another item already owns the tmdb id", async () => {
    seed([
      { id: "m1", title: "Карточка 1" },
      { id: "m2", title: "Уже добавленный фильм", tmdb: selection.tmdb }
    ], { token: "t", login: "serchg0george", person: "S" });

    vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(selection);
    const { container } = renderLive(() => <Editor item={state.data!.items[0]!} />);

    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "https://www.themoviedb.org/movie/603" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));

    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    expect(screen.getByText("Уже в списке: «Уже добавленный фильм»")).toBeTruthy();
    const applyBtn = within(container.querySelector(".tmdb-preview") as HTMLElement).getByRole("button", { name: "Применить" }) as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);
  });

  test("shows lookup error and aborts in-flight lookup on unmount", async () => {
    seed([{ id: "m1", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockRejectedValueOnce(new Error("Этот фильм или сериал не найден в TMDB."));

    const view = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "https://www.themoviedb.org/movie/1" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Этот фильм или сериал не найден в TMDB."));

    let capturedSignal: AbortSignal | undefined;
    lookupSpy.mockImplementationOnce((_link, signal) => {
      capturedSignal = signal;
      return new Promise(() => {});
    });
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "https://www.themoviedb.org/movie/603" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    expect(capturedSignal?.aborted).toBe(false);

    view.unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });

  test("a link skips the results list and does not call search", async () => {
    seed([{ id: "s0", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    const searchSpy = vi.spyOn(WatchlistTMDB, "search");
    vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(selection);
    const { container } = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "https://www.imdb.com/title/tt0133093/" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    expect(searchSpy).not.toHaveBeenCalled();
    expect(container.querySelector(".tmdb-results")).toBeNull();
  });

  test("title search lists results with year, a click loads the preview, Apply fills the fields, Save commits", async () => {
    seed([
      {
        id: "s1",
        title: "Матрица (ручная)",
        type: "series",
        status: "watched",
        ratings: { S: 8, L: 7 },
        comments: { S: "Хорошо", L: "" },
        watchedAt: "2026-02-02"
      }
    ], { token: "t", login: "serchg0george", person: "S", editingId: "m1" });

    const searchSpy = vi.spyOn(WatchlistTMDB, "search").mockResolvedValue([
      { id: 603, mediaType: "movie", title: "Матрица", year: 1999, posterPath: "/poster.jpg" },
      { id: 604, mediaType: "movie", title: "Матрица: Перезагрузка", year: 2003, posterPath: null },
      { id: 9, mediaType: "tv", title: "Матрица", year: 2010, posterPath: null }
    ]);
    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(selection);
    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});

    const { container } = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "Матрица" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));

    await waitFor(() => expect(container.querySelectorAll(".tmdb-results .tmdb-result")).toHaveLength(3));
    expect(searchSpy).toHaveBeenCalledWith("Матрица", expect.any(AbortSignal));
    expect(lookupSpy).not.toHaveBeenCalled();
    expect(container.querySelector(".tmdb-preview")).toBeNull();
    const rows = [...container.querySelectorAll(".tmdb-result")].map((el) => el.textContent);
    expect(rows[0]).toContain("Матрица");
    expect(rows[0]).toContain("Фильм · 1999");
    expect(rows[2]).toContain("Сериал · 2010");
    expect(screen.getByRole("status").textContent).toBe("Найдено: 3. Выберите нужный вариант.");

    fireEvent.click(screen.getByRole("button", { name: "Выбрать: Матрица (1999)" }));
    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    expect(lookupSpy).toHaveBeenCalledWith("https://www.themoviedb.org/movie/603", expect.any(AbortSignal));
    expect(container.querySelector(".tmdb-results")).toBeNull();

    const preview = container.querySelector(".tmdb-preview") as HTMLElement;
    expect(preview.querySelector("del")?.textContent).toBe("Матрица (ручная)");
    fireEvent.click(within(preview).getByRole("button", { name: "Применить" }));
    expect(container.querySelector(".tmdb-preview")).toBeNull();
    expect(container.querySelector(".tmdb-results")).toBeNull();
    expect((screen.getByLabelText("Название") as HTMLInputElement).value).toBe("Матрица");
    expect((screen.getByLabelText("Тип") as HTMLSelectElement).value).toBe("movie");
    expect(readDraft(draftKey("item", "s1"))?.pendingTmdb).toEqual(selection.tmdb);

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    const saved = state.data!.items[0]!;
    expect(saved.title).toBe("Матрица");
    expect(saved.tmdb).toEqual(selection.tmdb);
    expect(saved.ratings).toEqual({ S: 8, L: 7 });
    expect(saved.comments).toEqual({ S: "Хорошо", L: "" });
    expect(saved.watchedAt).toBe("2026-02-02");
  });

  test("Cancel in the preview returns to the results; empty search shows a hint; editing the field clears the list", async () => {
    seed([{ id: "s2", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    const searchSpy = vi.spyOn(WatchlistTMDB, "search").mockResolvedValueOnce([
      { id: 603, mediaType: "movie", title: "Матрица", year: 1999, posterPath: null }
    ]);
    vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue(selection);
    const { container } = renderLive(() => <Editor item={state.data!.items[0]!} />);

    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "Матрица" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    await waitFor(() => expect(container.querySelectorAll(".tmdb-result")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Выбрать: Матрица (1999)" }));
    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    fireEvent.click(within(container.querySelector(".tmdb-preview") as HTMLElement).getByRole("button", { name: "Отмена" }));
    expect(container.querySelector(".tmdb-preview")).toBeNull();
    expect(container.querySelectorAll(".tmdb-result")).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "Матриц" } });
    expect(container.querySelector(".tmdb-results")).toBeNull();

    searchSpy.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Ничего не найдено"));
    expect(container.querySelector(".tmdb-results")).toBeNull();
  });

  test("search errors show the add-form text and an empty field asks for input", async () => {
    seed([{ id: "s3", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    vi.spyOn(WatchlistTMDB, "search").mockRejectedValueOnce(new Error("Добавьте токен TMDB в настройках ⚙ или используйте ручное добавление."));
    renderLive(() => <Editor item={state.data!.items[0]!} />);

    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    expect(screen.getByRole("alert").textContent).toBe("Введите название или ссылку.");

    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "Матрица" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Добавьте токен TMDB"));
  });

  test("aborts an in-flight search on unmount", () => {
    seed([{ id: "s4", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    let captured: AbortSignal | undefined;
    vi.spyOn(WatchlistTMDB, "search").mockImplementationOnce((_q, signal) => { captured = signal; return new Promise(() => {}); });
    const view = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "Матрица" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    expect(captured?.aborted).toBe(false);
    view.unmount();
    expect(captured?.aborted).toBe(true);
  });
});
