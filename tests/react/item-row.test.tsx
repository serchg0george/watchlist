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
  test("watched card is expanded: full overview without clamp, ratings and comments", () => {
    seed([{ id: "w", title: "Seen", status: "watched", ratings: { S: 8, L: 7.5 }, comments: { S: "Good", L: "" }, tmdb }]);
    const { container } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    expect(container.querySelector(".catalog-overview")?.classList.contains("clamp")).toBe(false);
    expect(container.querySelector(".overview-toggle")).toBeNull();
    expect(container.querySelectorAll(".rating-line")).toHaveLength(2);
    expect(screen.getByText("Good")).toBeTruthy();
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

  test("tv card renders season select and changes/clears season without duplicate ops", () => {
    seed([
      { id: "tv1", title: "Сериал", type: "series", status: "watching", tmdb: tvTmdb, season: 2 },
      { id: "m1", title: "Фильм", type: "movie", status: "watching", tmdb }
    ], { token: "t", login: "serchg0george", person: "S" });

    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const { unmount } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);

    const select = screen.getByLabelText("Сезон: Сериал") as HTMLSelectElement;
    expect(select.value).toBe("2");
    expect([...select.options].map((o) => o.textContent)).toEqual(["—", "Сезон 1 из 3", "Сезон 2 из 3", "Сезон 3 из 3"]);

    // Selecting the same value creates no op.
    fireEvent.change(select, { target: { value: "2" } });
    expect(enqueueSpy).toHaveBeenCalledTimes(0);

    // Changing to season 3 creates setSeason op.
    fireEvent.change(select, { target: { value: "3" } });
    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    expect(state.data!.items[0]!.season).toBe(3);

    // Clearing to "—" sets season to null.
    fireEvent.change(select, { target: { value: "" } });
    expect(enqueueSpy).toHaveBeenCalledTimes(2);
    expect(state.data!.items[0]!.season).toBeNull();

    // Clearing again when already null creates no op.
    fireEvent.change(select, { target: { value: "" } });
    expect(enqueueSpy).toHaveBeenCalledTimes(2);
    unmount();

    // Movie card has no season select.
    renderLive(() => <ItemRow item={state.data!.items[1]!} />);
    expect(screen.queryByLabelText("Сезон: Фильм")).toBeNull();
  });

  test("tv card lazily fetches seasons on first focus/open and populates options", async () => {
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
    const select = screen.getByLabelText("Сезон: Без сезонов") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["—"]);

    fireEvent.focus(select);
    await waitFor(() => expect([...select.options].map((o) => o.textContent)).toEqual(["—", "Сезон 1 из 2", "Сезон 2 из 2"]));
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledWith("https://www.themoviedb.org/tv/99", expect.any(AbortSignal));
    expect(enqueueSpy).toHaveBeenCalledTimes(1);

    // Subsequent focus does not re-fetch or create ops.
    fireEvent.focus(select);
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(enqueueSpy).toHaveBeenCalledTimes(1);
  });

  test("missing TMDB token shows hint and empty seasons result creates no op", async () => {
    seed([
      { id: "tv1", title: "Шоу", type: "series", status: "watching", tmdb: { id: 100, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40 } }
    ], { token: "t", login: "serchg0george", person: "S" });

    const enqueueSpy = vi.spyOn(saves, "enqueue").mockImplementation(() => {});
    const { unmount } = renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    fireEvent.focus(screen.getByLabelText("Сезон: Шоу"));

    await waitFor(() => expect(screen.getByText("Добавьте токен TMDB в ⚙")).toBeTruthy());
    expect(enqueueSpy).toHaveBeenCalledTimes(0);
    unmount();

    vi.spyOn(WatchlistTMDB, "lookup").mockResolvedValue({
      title: "Шоу",
      genres: [],
      tmdb: { id: 100, mediaType: "tv", originalTitle: "Show", year: 2021, overview: "", posterPath: null, runtime: 40, seasons: [] }
    });
    renderLive(() => <ItemRow item={state.data!.items[0]!} />);
    fireEvent.mouseDown(screen.getByLabelText("Сезон: Шоу"));
    await waitFor(() => expect(WatchlistTMDB.lookup).toHaveBeenCalledTimes(1));
    expect(enqueueSpy).toHaveBeenCalledTimes(0);
  });
});
