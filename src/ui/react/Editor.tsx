import { useEffect, useRef, useState } from "react";
import { commitEdit, deleteItem } from "../../actions.js";
import { STATUS_LABELS } from "../../config.js";
import { todayStr } from "../../domain/dates.js";
import { asRecord, isStatus } from "../../domain/guards.js";
import type { Item, ParsedQuery, TmdbCandidate, TmdbMetadata, TmdbSeason, TmdbSelection } from "../../domain/types.js";
import { clearDraftAfterSave, draftKey, readDraft, writeDraft } from "../../state/saving.js";
import { getTypes, render, state } from "../../state/store.js";
import { showToast } from "../../state/toast.js";
import { WatchlistTMDB } from "../../tmdb.js";

interface Fields {
  title: string;
  type: string;
  status: string;
  note: string;
  genres: string;
  date: string;
  dateEdited: boolean;
  tmdbUrl: string;
  pendingTmdb: TmdbMetadata | null;
}

const dateKeyFor = (status: string): "watchedAt" | "droppedAt" | null => status === "watched" ? "watchedAt" : status === "dropped" ? "droppedAt" : null;
// At status change the date resets to today (new status) or the stored date (back to the original status).
const defaultDate = (item: Item, status: string): string => {
  const key = dateKeyFor(status);
  return key ? (status !== item.status ? todayStr() : item[key] || "") : "";
};

function defaultTmdbUrl(item: Item): string {
  const tmdb = item.tmdb;
  if (!tmdb || (tmdb.mediaType !== "movie" && tmdb.mediaType !== "tv") || !Number.isSafeInteger(tmdb.id) || tmdb.id <= 0) return "";
  return `https://www.themoviedb.org/${tmdb.mediaType}/${tmdb.id}`;
}

function parsePendingTmdb(raw: unknown): TmdbMetadata | null {
  const tmdb = asRecord(raw);
  if (!tmdb || typeof tmdb.id !== "number" || !Number.isSafeInteger(tmdb.id) || tmdb.id <= 0) return null;
  if (tmdb.mediaType !== "movie" && tmdb.mediaType !== "tv") return null;
  let seasons: TmdbSeason[] | undefined;
  if (tmdb.mediaType === "tv" && Array.isArray(tmdb.seasons)) {
    seasons = [];
    for (const entry of tmdb.seasons) {
      const s = asRecord(entry);
      if (!s || typeof s.number !== "number" || !Number.isInteger(s.number) || s.number < 1) continue;
      const episodes = typeof s.episodes === "number" && Number.isInteger(s.episodes) && s.episodes >= 0 ? s.episodes : 0;
      const year = s.year === null || (typeof s.year === "number" && Number.isInteger(s.year)) ? s.year : null;
      seasons.push({ number: s.number, episodes, year });
    }
  }
  return {
    id: tmdb.id,
    mediaType: tmdb.mediaType,
    originalTitle: String(tmdb.originalTitle || ""),
    year: typeof tmdb.year === "number" && Number.isInteger(tmdb.year) ? tmdb.year : null,
    overview: String(tmdb.overview || ""),
    posterPath: WatchlistTMDB.safePoster(tmdb.posterPath),
    ...(WatchlistTMDB.safePoster(tmdb.backdropPath) ? { backdropPath: String(tmdb.backdropPath) } : {}),
    ...(typeof tmdb.director === "string" ? { director: tmdb.director } : {}),
    ...(Array.isArray(tmdb.cast) ? { cast: tmdb.cast.filter((v): v is string => typeof v === "string") } : {}),
    runtime: typeof tmdb.runtime === "number" && Number.isInteger(tmdb.runtime) ? tmdb.runtime : null,
    ...(typeof tmdb.imdbId === "string" && /^tt\d+$/.test(tmdb.imdbId) ? { imdbId: tmdb.imdbId } : {}),
    ...(seasons ? { seasons } : {})
  };
}

function initialFields(item: Item, key: string): Fields {
  const types = getTypes();
  const type = types.some((t) => t.key === item.type) ? item.type : types[0]?.key ?? item.type;
  const base: Fields = {
    title: item.title,
    type,
    status: item.status,
    note: item.note || "",
    genres: (item.genres || []).join(", "),
    date: defaultDate(item, item.status),
    dateEdited: false,
    tmdbUrl: defaultTmdbUrl(item),
    pendingTmdb: null
  };
  const draft = readDraft(key);
  if (!draft) return base;
  const text = (value: unknown, fallback: string): string => typeof value === "string" ? value : fallback;
  const status = isStatus(draft.status) ? draft.status : item.status;
  return {
    title: text(draft.title, item.title),
    type: typeof draft.type === "string" && types.some((t) => t.key === draft.type) ? draft.type : type,
    status,
    note: text(draft.note, item.note),
    genres: text(draft.genres, base.genres),
    date: text(draft.date, defaultDate(item, status)),
    dateEdited: !!draft.dateEdited,
    tmdbUrl: text(draft.tmdbUrl, base.tmdbUrl),
    pendingTmdb: parsePendingTmdb(draft.pendingTmdb)
  };
}

export function Editor({ item }: { item: Item }) {
  const key = draftKey("item", item.id);
  const [fields, setFields] = useState(() => initialFields(item, key));
  const [preview, setPreview] = useState<TmdbSelection | null>(null);
  const [loading, setLoading] = useState("");
  const [results, setResults] = useState<TmdbCandidate[] | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [posterFailed, setPosterFailed] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    const ctrl = controllerRef.current;
    controllerRef.current = null;
    ctrl?.abort();
  }, []);

  const update = (patch: Partial<Fields>): void => {
    const next = { ...fields, ...patch };
    setFields(next);
    writeDraft(key, next);
  };

  // One request at a time: a new one aborts the previous; 12 s timeout; aborted on unmount.
  const runTmdb = async (label: string, work: (signal: AbortSignal, current: () => boolean) => Promise<void>): Promise<void> => {
    const prev = controllerRef.current;
    controllerRef.current = null;
    prev?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 12000);
    setLoading(label);
    setError("");
    setNotice("");
    try {
      await work(controller.signal, () => controllerRef.current === controller);
    } catch (err) {
      if (controllerRef.current !== controller) return;
      setPreview(null);
      setError(timedOut
        ? "TMDB долго не отвечает. Повторите поиск или добавьте вручную."
        : err instanceof Error && err.name === "AbortError"
          ? "Поиск отменён."
          : err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timer);
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading("");
      }
    }
  };

  const showSelection = (selection: TmdbSelection): void => {
    setPreview(selection);
    setPosterFailed(false);
  };

  // A TMDB / IMDb link goes straight to the preview; anything else is a title search with a result list.
  const findTmdb = async (): Promise<void> => {
    let parsed: ParsedQuery;
    try { parsed = WatchlistTMDB.parseQuery(fields.tmdbUrl); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); return; }
    setResults(null);
    await runTmdb(
      "query" in parsed ? "Ищу в TMDB…" : "Загружаю подробности…",
      async (signal, current) => {
      if ("query" in parsed) {
        const found = await WatchlistTMDB.search(parsed.query, signal);
        if (!current()) return;
        setPreview(null);
        setResults(found);
        setNotice(found.length ? `Найдено: ${found.length}. Выберите нужный вариант.` : "Ничего не найдено. Попробуйте оригинальное название или добавьте вручную.");
        return;
      }
      const selection = await WatchlistTMDB.lookup(fields.tmdbUrl, signal);
      if (!current()) return;
      showSelection(selection);
    });
  };

  const pickResult = async (candidate: TmdbCandidate): Promise<void> => {
    await runTmdb("Загружаю подробности…", async (signal, current) => {
      const selection = await WatchlistTMDB.lookup(`https://www.themoviedb.org/${candidate.mediaType}/${candidate.id}`, signal);
      if (!current()) return;
      setNotice("");
      showSelection(selection);
    });
  };

  const duplicate = preview
    ? (state.data?.items || []).find((other) => other.id !== item.id && other.tmdb?.id === preview.tmdb.id && other.tmdb?.mediaType === preview.tmdb.mediaType)
    : undefined;

  const applyPreview = (): void => {
    if (!preview || duplicate) return;
    const preferred = preview.tmdb.mediaType === "tv" ? "series" : "movie";
    const nextType = fields.type !== preferred && getTypes().some((t) => t.key === preferred) ? preferred : fields.type;
    update({
      title: preview.title,
      genres: preview.genres.join(", "),
      type: nextType,
      pendingTmdb: preview.tmdb
    });
    setPreview(null);
    setResults(null);
    setError("");
    setNotice("");
  };

  const dateKey = dateKeyFor(fields.status);
  const dateLabel = fields.status === "dropped" ? "Дата отказа от просмотра" : "Дата просмотра";

  const save = (): void => {
    const title = fields.title.trim();
    if (!title) { showToast("Название не может быть пустым"); return; }
    if (dateKey && dateInput.current && !dateInput.current.checkValidity()) { dateInput.current.reportValidity(); return; }
    writeDraft(key, fields);
    commitEdit(item.id, {
      title,
      type: fields.type,
      status: isStatus(fields.status) ? fields.status : item.status,
      note: fields.note.trim(),
      genres: fields.genres.split(","),
      finishedAt: fields.date || null,
      dateEdited: fields.dateEdited,
      ...(fields.pendingTmdb ? { tmdb: fields.pendingTmdb } : {})
    });
    clearDraftAfterSave(key, fields);
  };

  const currentTitle = fields.title.trim() || item.title;
  const poster = preview ? WatchlistTMDB.safePoster(preview.tmdb.posterPath) : null;
  const previewBits = preview ? [
    preview.tmdb.mediaType === "movie" ? "Фильм" : "Сериал",
    preview.tmdb.year,
    preview.tmdb.runtime ? `${preview.tmdb.runtime} мин${preview.tmdb.mediaType === "tv" ? " / серия" : ""}` : null
  ].filter(Boolean) : [];

  return (
    <div className="editor">
      <div className="editor-grid">
        <div className="edit-tmdb-row">
          <input
            type="text"
            className="edit-tmdb-url"
            placeholder="Название или ссылка TMDB / IMDb"
            aria-label="Название или ссылка TMDB / IMDb"
            value={fields.tmdbUrl}
            onChange={(e) => { update({ tmdbUrl: e.target.value }); setError(""); setNotice(""); setResults(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void findTmdb(); } }}
          />
          <button type="button" className="btn" disabled={!!loading} onClick={() => { void findTmdb(); }}>Найти</button>
        </div>
        {(error || loading || notice || fields.pendingTmdb) && (
          <p className={error ? "add-hint error" : "add-hint"} role={error ? "alert" : "status"}>
            {error || loading || notice || "Данные TMDB будут применены при сохранении."}
          </p>
        )}
        {results && results.length > 0 && !preview && (
          <div className="tmdb-results" aria-label="Результаты поиска">
            {results.map((c) => {
              const poster = WatchlistTMDB.safePoster(c.posterPath);
              const year = c.year ? String(c.year) : "";
              return (
                <button
                  key={`${c.mediaType}-${c.id}`}
                  type="button"
                  className="tmdb-result"
                  aria-label={`Выбрать: ${c.title}${year ? ` (${year})` : ""}`}
                  disabled={!!loading}
                  onClick={() => { void pickResult(c); }}
                >
                  {poster
                    ? <img className="tmdb-poster" src={`https://image.tmdb.org/t/p/w185${poster}`} alt="" loading="lazy" width={92} height={138} />
                    : <span className="tmdb-poster tmdb-no-poster">Нет постера</span>}
                  <span className="tmdb-result-copy">
                    <strong>{c.title}</strong>
                    <small>{[c.mediaType === "movie" ? "Фильм" : "Сериал", year].filter(Boolean).join(" · ")}</small>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {preview && (
          <div className="tmdb-preview">
            {poster && !posterFailed
              ? <img className="tmdb-poster" src={`https://image.tmdb.org/t/p/w185${poster}`} alt="" width={92} height={138} onError={() => setPosterFailed(true)} />
              : <span className="tmdb-poster tmdb-no-poster">Нет постера</span>}
            <div className="tmdb-preview-main">
              <h3>
                {currentTitle && currentTitle !== preview.title && <><del className="tmdb-old-title">{currentTitle}</del>{" "}</>}
                {preview.title}
              </h3>
              {previewBits.length > 0 && <p>{previewBits.join(" · ")}</p>}
              {preview.tmdb.originalTitle && preview.tmdb.originalTitle !== preview.title && <p className="add-hint">{preview.tmdb.originalTitle}</p>}
              {preview.genres.length > 0 && <p>{preview.genres.join(" · ")}</p>}
              {duplicate && <p className="add-hint">Уже в списке: «{duplicate.title}»</p>}
              <div className="tmdb-preview-actions">
                <button type="button" className="btn btn-primary" disabled={!!duplicate || !!loading} onClick={applyPreview}>Применить</button>
                <button type="button" className="btn" onClick={() => setPreview(null)}>Отмена</button>
              </div>
            </div>
            <details className="tmdb-description">
              <summary>Описание</summary>
              <p className="tmdb-overview">{preview.tmdb.overview || "Описание пока отсутствует."}</p>
            </details>
          </div>
        )}
        <input type="text" className="edit-title" aria-label="Название" value={fields.title} onChange={(e) => update({ title: e.target.value })} />
        <select className="edit-type" aria-label="Тип" value={fields.type} onChange={(e) => update({ type: e.target.value })}>
          {getTypes().map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <select className="edit-status" aria-label="Статус" value={fields.status} onChange={(e) => update({ status: e.target.value, date: defaultDate(item, e.target.value), dateEdited: false })}>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="text" className="edit-note" placeholder="Заметка" aria-label="Заметка" value={fields.note} onChange={(e) => update({ note: e.target.value })} />
        <label className="edit-genres">
          <span>Жанры через запятую</span>
          <input type="text" placeholder="Например: комедия, драма" aria-label="Жанры через запятую" value={fields.genres} onChange={(e) => update({ genres: e.target.value })} />
        </label>
        <label className="edit-date-field" hidden={!dateKey}>
          <span>{dateLabel}</span>
          <input ref={dateInput} type="date" className="edit-date" aria-label={dateLabel} value={fields.date} onChange={(e) => update({ date: e.target.value, dateEdited: true })} />
          <small>При смене статуса дата ставится автоматически. Можно исправить вручную.</small>
        </label>
      </div>
      <div className="editor-actions">
        <button type="button" className="btn btn-primary" onClick={save}>Сохранить</button>
        <button type="button" className="btn" onClick={() => { state.editingId = null; render(); }}>Отмена</button>
        <button type="button" className="btn btn-danger" onClick={() => { if (confirm(`Удалить «${item.title}»?`)) deleteItem(item.id); }}>Удалить</button>
      </div>
    </div>
  );
}
