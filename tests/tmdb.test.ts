import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { WatchlistTMDB } from "../src/tmdb.js";

interface RecordedCall {
  url: string;
  headers: Record<string, string>;
}

type FetchHandler = (url: string) => Response;

async function withMocks(
  token: string | null,
  handler: FetchHandler,
  run: (calls: RecordedCall[]) => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = globalThis.localStorage;
  const calls: RecordedCall[] = [];
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    return Promise.resolve(handler(url));
  };
  globalThis.localStorage = {
    getItem: (key: string) => (key === "watchlist.tmdbToken" ? token : null),
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0
  } as Storage;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  }
}

describe("WatchlistTMDB.lookup", () => {
  test("looks up a TMDB movie link with append_to_response=external_ids and Bearer token", async () => {
    await withMocks("test-tmdb-token", () => new Response(JSON.stringify({
      id: 550,
      title: "Бойцовский клуб",
      original_title: "Fight Club",
      release_date: "1999-10-15",
      overview: "Описание",
      poster_path: "/poster.jpg",
      runtime: 139,
      genres: [{ name: "Драма" }, { name: "Триллер" }],
      external_ids: { imdb_id: "tt0137523" }
    }), { status: 200 }), async (calls) => {
      const result = await WatchlistTMDB.lookup("https://www.themoviedb.org/movie/550-fight-club");
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "https://api.themoviedb.org/3/movie/550?language=ru-RU&append_to_response=external_ids");
      assert.equal(calls[0].headers.Authorization, "Bearer test-tmdb-token");
      assert.equal(result.title, "Бойцовский клуб");
      assert.deepEqual(result.genres, ["Драма", "Триллер"]);
      assert.deepEqual(result.tmdb, {
        id: 550,
        mediaType: "movie",
        originalTitle: "Fight Club",
        year: 1999,
        overview: "Описание",
        posterPath: "/poster.jpg",
        runtime: 139,
        imdbId: "tt0137523"
      });
    });
  });

  test("looks up a TMDB tv link", async () => {
    await withMocks("test-tmdb-token", () => new Response(JSON.stringify({
      id: 1399,
      name: "Игра престолов",
      original_name: "Game of Thrones",
      first_air_date: "2011-04-17",
      episode_run_time: [57],
      genres: [{ name: "Фэнтези" }]
    }), { status: 200 }), async (calls) => {
      const result = await WatchlistTMDB.lookup("https://www.themoviedb.org/tv/1399");
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "https://api.themoviedb.org/3/tv/1399?language=ru-RU&append_to_response=external_ids");
      assert.equal(result.title, "Игра престолов");
      assert.equal(result.tmdb.mediaType, "tv");
      assert.equal(result.tmdb.id, 1399);
    });
  });

  test("looks up an IMDb link via /find then /movie", async () => {
    await withMocks("test-tmdb-token", (url) => {
      if (url.includes("/3/find/tt0137523")) {
        return new Response(JSON.stringify({
          movie_results: [{ id: 550 }],
          tv_results: []
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        id: 550,
        title: "Бойцовский клуб",
        original_title: "Fight Club",
        release_date: "1999-10-15",
        genres: []
      }), { status: 200 });
    }, async (calls) => {
      const result = await WatchlistTMDB.lookup("https://www.imdb.com/title/tt0137523/");
      assert.equal(calls.length, 2);
      assert.equal(calls[0].url, "https://api.themoviedb.org/3/find/tt0137523?language=ru-RU&external_source=imdb_id");
      assert.equal(calls[1].url, "https://api.themoviedb.org/3/movie/550?language=ru-RU&append_to_response=external_ids");
      assert.equal(result.tmdb.id, 550);
      assert.equal(result.tmdb.mediaType, "movie");
    });
  });

  test("rejects plain title without a link", async () => {
    await withMocks("test-tmdb-token", () => new Response("{}", { status: 200 }), async () => {
      await assert.rejects(() => WatchlistTMDB.lookup("Dune"), /Нужна ссылка TMDB \/ IMDb/);
    });
  });

  test("rejects when TMDB token is missing", async () => {
    await withMocks(null, () => new Response("{}", { status: 200 }), async () => {
      await assert.rejects(() => WatchlistTMDB.lookup("https://www.themoviedb.org/movie/550"), /Добавьте токен TMDB/);
    });
  });

  test("rejects when /find returns no movie or tv results", async () => {
    await withMocks("test-tmdb-token", () => new Response(JSON.stringify({
      movie_results: [],
      tv_results: []
    }), { status: 200 }), async () => {
      await assert.rejects(() => WatchlistTMDB.lookup("https://www.imdb.com/title/tt0137523/"), /не найден в TMDB/);
    });
  });

  test("looks up an IMDb tv link via /find tv_results and forwards AbortSignal", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | null | undefined;
    const originalFetch = globalThis.fetch;
    const originalLocalStorage = globalThis.localStorage;
    globalThis.fetch = (_input: RequestInfo | URL, init?: RequestInit) => {
      seenSignal = init?.signal;
      const url = String(_input);
      if (url.includes("/3/find/tt0944947")) {
        return Promise.resolve(new Response(JSON.stringify({ movie_results: [], tv_results: [{ id: 1399 }] }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ id: 1399, name: "Игра престолов", genres: [] }), { status: 200 }));
    };
    globalThis.localStorage = {
      getItem: (key: string) => (key === "watchlist.tmdbToken" ? "test-tmdb-token" : null),
      setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 0
    } as Storage;
    try {
      const result = await WatchlistTMDB.lookup("https://www.imdb.com/title/tt0944947/", controller.signal);
      assert.equal(result.tmdb.mediaType, "tv");
      assert.equal(result.tmdb.id, 1399);
      assert.equal(seenSignal, controller.signal);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.localStorage = originalLocalStorage;
    }
  });
});

describe("WatchlistTMDB.asMetadata seasons", () => {
  test("extracts tv seasons excluding season 0, sorted by number", () => {
    const res = WatchlistTMDB.asMetadata({
      id: 1399,
      name: "Игра престолов",
      original_name: "Game of Thrones",
      first_air_date: "2011-04-17",
      seasons: [
        { season_number: 2, episode_count: 10, air_date: "2012-04-01" },
        { season_number: 0, episode_count: 53, air_date: "2010-12-05" },
        { season_number: 1, episode_count: 10, air_date: "2011-04-17" },
        { season_number: 3, episode_count: 10, air_date: null }
      ],
      genres: []
    }, "tv");
    assert.deepEqual(res.tmdb.seasons, [
      { number: 1, episodes: 10, year: 2011 },
      { number: 2, episodes: 10, year: 2012 },
      { number: 3, episodes: 10, year: null }
    ]);
  });

  test("does not attach seasons for movies", () => {
    const res = WatchlistTMDB.asMetadata({
      id: 550,
      title: "Бойцовский клуб",
      seasons: [{ season_number: 1, episode_count: 1, air_date: "1999-10-15" }],
      genres: []
    }, "movie");
    assert.equal(res.tmdb.seasons, undefined);
  });
});

describe("WatchlistTMDB.search", () => {
  test("searches /search/multi with ru-RU, include_adult=false and keeps only movie and tv", async () => {
    await withMocks("test-tmdb-token", () => new Response(JSON.stringify({
      results: [
        { id: 603, media_type: "movie", title: "Матрица", release_date: "1999-03-30", poster_path: "/matrix.jpg" },
        { id: 1399, media_type: "tv", name: "Игра престолов", first_air_date: "2011-04-17", poster_path: "/../evil.jpg" },
        { id: 287, media_type: "person", name: "Киану Ривз" },
        { id: -5, media_type: "movie", title: "Плохой id" },
        { id: 7, media_type: "movie", original_title: "No Date" }
      ]
    }), { status: 200 }), async (calls) => {
      const found = await WatchlistTMDB.search("Матрица");
      assert.equal(calls.length, 1);
      const url = new URL(calls[0].url);
      assert.equal(url.origin + url.pathname, "https://api.themoviedb.org/3/search/multi");
      assert.equal(url.searchParams.get("query"), "Матрица");
      assert.equal(url.searchParams.get("language"), "ru-RU");
      assert.equal(url.searchParams.get("include_adult"), "false");
      assert.equal(calls[0].headers.Authorization, "Bearer test-tmdb-token");
      assert.deepEqual(found, [
        { id: 603, mediaType: "movie", title: "Матрица", year: 1999, posterPath: "/matrix.jpg" },
        { id: 1399, mediaType: "tv", title: "Игра престолов", year: 2011, posterPath: null },
        { id: 7, mediaType: "movie", title: "No Date", year: null, posterPath: null }
      ]);
    });
  });

  test("returns an empty list when nothing matches", async () => {
    await withMocks("t", () => new Response(JSON.stringify({ results: [] }), { status: 200 }), async () => {
      assert.deepEqual(await WatchlistTMDB.search("zzzz"), []);
    });
  });

  test("resolves an IMDb link through /find into movie and tv candidates", async () => {
    await withMocks("t", () => new Response(JSON.stringify({
      movie_results: [{ id: 10, title: "Фильм", release_date: "2001-01-01" }],
      tv_results: [{ id: 20, name: "Сериал", first_air_date: "2005-05-05" }]
    }), { status: 200 }), async (calls) => {
      const found = await WatchlistTMDB.search("https://www.imdb.com/title/tt0133093/");
      assert.equal(new URL(calls[0].url).pathname, "/3/find/tt0133093");
      assert.equal(new URL(calls[0].url).searchParams.get("external_source"), "imdb_id");
      assert.deepEqual(found.map((c) => [c.id, c.mediaType, c.year]), [[10, "movie", 2001], [20, "tv", 2005]]);
    });
  });

  test("rejects a TMDB id link, empty input and missing token; maps HTTP errors", async () => {
    await withMocks("t", () => new Response("{}", { status: 200 }), async () => {
      await assert.rejects(() => WatchlistTMDB.search("https://www.themoviedb.org/movie/603"), /загрузку по ссылке/);
      await assert.rejects(() => WatchlistTMDB.search("   "), /Введите название или ссылку/);
    });
    await withMocks(null, () => new Response("{}", { status: 200 }), async () => {
      await assert.rejects(() => WatchlistTMDB.search("Матрица"), /Добавьте токен TMDB/);
    });
    await withMocks("t", () => new Response("{}", { status: 401 }), async () => {
      await assert.rejects(() => WatchlistTMDB.search("Матрица"), /TMDB не принял токен/);
    });
    await withMocks("t", () => new Response("{}", { status: 429 }), async () => {
      await assert.rejects(() => WatchlistTMDB.search("Матрица"), /Слишком много запросов/);
    });
  });

  test("forwards the AbortSignal to fetch", async () => {
    const originalFetch = globalThis.fetch;
    const originalLocalStorage = globalThis.localStorage;
    let seen: AbortSignal | null | undefined;
    globalThis.fetch = (_input: RequestInfo | URL, init?: RequestInit) => {
      seen = init?.signal;
      return Promise.resolve(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    };
    globalThis.localStorage = { getItem: () => "t", setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 0 } as Storage;
    try {
      const controller = new AbortController();
      await WatchlistTMDB.search("Матрица", controller.signal);
      assert.equal(seen, controller.signal);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.localStorage = originalLocalStorage;
    }
  });
});
