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
    expect((screen.getByLabelText("Ссылка TMDB / IMDb") as HTMLInputElement).value).toBe("https://www.themoviedb.org/movie/603");
    unmount();

    renderLive(() => <Editor item={state.data!.items[1]!} />);
    expect((screen.getByLabelText("Ссылка TMDB / IMDb") as HTMLInputElement).value).toBe("");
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
    fireEvent.change(screen.getByLabelText("Ссылка TMDB / IMDb"), { target: { value: "https://www.imdb.com/title/tt0133093/" } });
    fireEvent.click(screen.getByRole("button", { name: "Загрузить" }));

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

    fireEvent.change(screen.getByLabelText("Ссылка TMDB / IMDb"), { target: { value: "https://www.themoviedb.org/movie/603" } });
    fireEvent.click(screen.getByRole("button", { name: "Загрузить" }));

    await waitFor(() => expect(container.querySelector(".tmdb-preview")).toBeTruthy());
    expect(screen.getByText("Уже в списке: «Уже добавленный фильм»")).toBeTruthy();
    const applyBtn = within(container.querySelector(".tmdb-preview") as HTMLElement).getByRole("button", { name: "Применить" }) as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);
  });

  test("shows lookup error and aborts in-flight lookup on unmount", async () => {
    seed([{ id: "m1", title: "Фильм" }], { token: "t", login: "serchg0george", person: "S" });
    const lookupSpy = vi.spyOn(WatchlistTMDB, "lookup").mockRejectedValueOnce(new Error("Нужна ссылка TMDB / IMDb."));

    const view = renderLive(() => <Editor item={state.data!.items[0]!} />);
    fireEvent.change(screen.getByLabelText("Ссылка TMDB / IMDb"), { target: { value: "Матрица" } });
    fireEvent.click(screen.getByRole("button", { name: "Загрузить" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Нужна ссылка TMDB / IMDb."));

    let capturedSignal: AbortSignal | undefined;
    lookupSpy.mockImplementationOnce((_link, signal) => {
      capturedSignal = signal;
      return new Promise(() => {});
    });
    fireEvent.change(screen.getByLabelText("Ссылка TMDB / IMDb"), { target: { value: "https://www.themoviedb.org/movie/603" } });
    fireEvent.click(screen.getByRole("button", { name: "Загрузить" }));
    expect(capturedSignal?.aborted).toBe(false);

    view.unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });
});
