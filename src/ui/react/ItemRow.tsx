import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { closeEditors, rateItem, setSeasonWatched, setStatus, setTmdbSeasons, toggleWatched } from "../../actions.js";
import { PEOPLE, STATUSES, STATUS_LABELS } from "../../config.js";
import type { Item, Status, TmdbMetadata, TmdbSeason } from "../../domain/types.js";
import { collapsedCards, expandedOverviews, getTypeColor, getTypeLabel, openComments, render, selectedIds, state } from "../../state/store.js";
import { warmTitle } from "../../title-cache.js";
import { WatchlistTMDB } from "../../tmdb.js";
import { episodeCode, progress } from "../../domain/episodes.js";
import { currentTitle, openTitle, titleHref } from "./titleRoute.js";
import { Comments } from "./Comments.js";
import { Editor } from "./Editor.js";
import { MoveHandle } from "./MoveHandle.js";
import { Stars } from "./Stars.js";

const STATUS_ICONS: Record<Status, string> = {
  planned: "M6 4h12v17l-6-4-6 4Z",
  watching: "M6 3l14 9-14 9Z",
  watched: "m4 12 5 5L20 6",
  dropped: "M5 5l14 14M19 5 5 19"
};

function toggleIn(set: Set<string>, id: string): void {
  if (set.has(id)) set.delete(id); else set.add(id);
  render();
}

function Overview({ item, text }: { item: Item; text: string }) {
  const isExpanded = expandedOverviews.has(item.id);
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const node = paragraph.current;
    if (isExpanded || !node) return;
    const measure = (): void => setCut(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, isExpanded]);

  return (
    <div className="catalog-description">
      <p ref={paragraph} className={`catalog-overview ${isExpanded ? "expanded" : "clamp"}`}>{text}</p>
      <button type="button" className="link-btn overview-toggle" aria-expanded={isExpanded} hidden={!isExpanded && !cut}
        onClick={() => toggleIn(expandedOverviews, item.id)}>{isExpanded ? "Свернуть описание" : "Ещё"}</button>
    </div>
  );
}

function Poster({ path, title }: { path: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return <img className="catalog-poster" src={`https://image.tmdb.org/t/p/w185${path}`} alt={`Постер: ${title}`} loading="lazy" width={92} height={138} hidden={failed} onError={() => setFailed(true)} />;
}

// Session-wide: each series is auto-loaded at most once, and auto-loads run one at a time.
const seasonAutoAttempts = new Set<string>();
let seasonAutoQueue: Promise<void> = Promise.resolve();

function seasonTitle(s: TmdbSeason): string {
  return [s.episodes > 0 ? `Серий: ${s.episodes}` : "Серий пока нет", s.year ? String(s.year) : null].filter(Boolean).join(" · ");
}

function SeasonTracker({ item, meta, canEdit, selecting }: { item: Item; meta: TmdbMetadata; canEdit: boolean; selecting: boolean }) {
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState("");
  const rowRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const seasons = meta.seasons && meta.seasons.length > 0 ? meta.seasons : null;

  const loadSeasons = async (manual: boolean): Promise<void> => {
    if (!canEdit || seasons || inFlightRef.current) return;
    inFlightRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setHint("");
    try {
      const selection = await WatchlistTMDB.lookup(`https://www.themoviedb.org/tv/${meta.id}`, controller.signal);
      if (controllerRef.current !== controller) return;
      const fetched = selection.tmdb.seasons ?? [];
      if (fetched.length > 0) setTmdbSeasons(item.id, fetched);
      else if (manual) setHint("В TMDB у этого сериала нет сезонов.");
    } catch (err) {
      if (controllerRef.current !== controller || !manual) return;
      if (err instanceof Error && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : String(err);
      setHint(msg.includes("Добавьте токен TMDB") ? "Добавьте токен TMDB в ⚙" : msg);
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };
  const loadRef = useRef(loadSeasons);
  loadRef.current = loadSeasons;

  useEffect(() => () => {
    const ctrl = controllerRef.current;
    controllerRef.current = null;
    ctrl?.abort();
  }, []);

  // Auto-load once, only when the row actually scrolls into view; failures wait for the button.
  useEffect(() => {
    const node = rowRef.current;
    const key = `tv:${meta.id}`;
    if (!node || seasons || !canEdit || seasonAutoAttempts.has(key) || typeof IntersectionObserver === "undefined") return;
    let alive = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      seasonAutoQueue = seasonAutoQueue.then(() => {
        if (!alive || seasonAutoAttempts.has(key)) return;
        seasonAutoAttempts.add(key);
        return loadRef.current(false);
      }).catch(() => {});
    });
    observer.observe(node);
    return () => { alive = false; observer.disconnect(); };
  }, [meta.id, !!seasons, canEdit]);

  if (!seasons) {
    if (!canEdit) return null;
    return (
      <div ref={rowRef} className="season-tracker season-tracker-empty">
        <button type="button" className="link-btn season-load" disabled={loading || selecting} onClick={() => { void loadSeasons(true); }}>
          {loading ? "Загружаю сезоны…" : "Загрузить сезоны"}
        </button>
        {!loading && hint && <span className="add-hint">{hint}</span>}
      </div>
    );
  }

  const watched = new Set(item.watchedSeasons ?? []);
  return (
    <div ref={rowRef} className="season-tracker" role="group" aria-label={`Просмотренные сезоны: ${item.title}`}>
      {seasons.map((s) => {
        const done = watched.has(s.number);
        return (
          <button
            key={s.number}
            type="button"
            className={`season-btn${done ? " watched" : ""}`}
            aria-pressed={done}
            title={seasonTitle(s)}
            disabled={!canEdit || selecting}
            onClick={() => setSeasonWatched(item.id, s.number, !done)}
          >
            {done && <span className="season-check" aria-hidden="true">✓</span>}
            {`Сезон ${s.number}`}
          </button>
        );
      })}
    </div>
  );
}

export function ItemRow({ item, moveItems }: { item: Item; moveItems?: Item[] }) {
  const timer = useRef<number | undefined>(undefined);
  const cancelWarmup = (): void => window.clearTimeout(timer.current);
  useEffect(() => cancelWarmup, [item.tmdb?.id, item.tmdb?.mediaType]);
  const warm = (): void => {
    cancelWarmup();
    if (item.tmdb) void warmTitle(item.tmdb);
  };
  const titleLink = {
    href: titleHref(item.id), onClick: openTitle,
    onPointerEnter: () => { cancelWarmup(); timer.current = window.setTimeout(warm, 160); },
    onPointerLeave: cancelWarmup, onFocus: warm, onPointerDown: warm
  };

  if (state.editingId === item.id && state.token) return <Editor item={item} />;

  const isFinished = item.status === "watched" || item.status === "dropped";
  const isWatched = item.status === "watched";
  const canEdit = !!state.token;
  const selecting = state.selecting;
  const isSelected = selecting && selectedIds.has(item.id);
  const collapsed = isWatched && collapsedCards.has(item.id);

  const meta = item.tmdb && ["movie", "tv"].includes(item.tmdb.mediaType) && Number.isSafeInteger(item.tmdb.id) && item.tmdb.id > 0
    ? item.tmdb : undefined;
  const poster = WatchlistTMDB.safePoster(meta?.posterPath);
  const { next, watched, total } = progress(item);
  const finishedAt = item.status === "dropped" ? item.droppedAt : isWatched ? item.watchedAt : null;
  const details = [meta?.year, meta?.runtime && meta.runtime > 0 ? `${meta.runtime} мин${meta.mediaType === "tv" ? " / серия" : ""}` : "",
    ...item.genres].filter(Boolean).join(" · ");

  const commentCount = PEOPLE.filter(p => item.comments[p]).length + item.replies.length;
  const activeEditing = state.commentingId === item.id || state.replyDraft?.itemId === item.id || item.replies.some(r => r.id === state.editingReplyId);
  const commentsExpanded = openComments.get(item.id) || activeEditing;
  const showComments = !collapsed && (commentCount > 0 || canEdit);
  const commentLabel = commentsExpanded ? "Скрыть комментарии" : commentCount ? `Комментарии (${commentCount})` : "Комментировать";

  return (
    <div className={`item-row${isSelected ? " selected" : ""}${state.highlightId === item.id ? " highlight" : ""}`} data-id={item.id}>
      <div className="item-main">
        {!collapsed && poster && (selecting ? <Poster path={poster} title={item.title} /> :
          <a className="poster-link" {...titleLink}><Poster path={poster} title={item.title} /></a>)}
        <div className="item-info">
          <div className="item-heading">
            {selecting && <label className="select-wrap">
              <input type="checkbox" className="item-select" aria-label={`Выбрать: ${item.title}`} checked={isSelected}
                onChange={e => { if (e.target.checked) selectedIds.add(item.id); else selectedIds.delete(item.id); render(); }} />
            </label>}
            <label className="check-wrap">
              <input type="checkbox" className="item-check" aria-label={`Просмотрено: ${item.title}`} checked={isFinished}
                disabled={!canEdit || selecting} onChange={() => toggleWatched(item.id)} />
            </label>
            {selecting ? <span className="item-title">{item.title}</span> :
              <a className="item-title" {...titleLink}>{item.title}</a>}
            {isWatched && <button type="button" className="link-btn card-toggle" aria-expanded={!collapsed}
              onClick={() => toggleIn(collapsedCards, item.id)}>{collapsed ? "Развернуть" : "Свернуть"}</button>}
            {canEdit && !selecting && (
              <button type="button" className="icon-btn edit-btn" aria-label="Редактировать" onClick={() => { closeEditors(); state.editingId = item.id; render(); }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 16 17 3l4 4L8 20l-5 1 1-5Zm10-10 4 4" />
                </svg>
              </button>
            )}
            {moveItems && moveItems.length > 1 && canEdit && !selecting && !state.editingId &&
              <MoveHandle item={item} items={moveItems} />}
          </div>
          <div className="item-meta">
            <span className="badge badge-type" style={{ "--cat-color": getTypeColor(item.type) } as CSSProperties}>{getTypeLabel(item.type)}</span>
            {(item.status === "watching" || item.status === "dropped") &&
              <span className={`badge badge-status-${item.status}`}>{STATUS_LABELS[item.status]}</span>}
            {details && <span className="item-genres" title={details}>{details}</span>}
            {finishedAt && <span className="item-date">{item.status === "dropped" ? "Брошено" : "Просмотрено"}: {finishedAt.split("-").reverse().join(".")}</span>}
            {meta && <a className="catalog-source" href={`https://www.themoviedb.org/${meta.mediaType}/${meta.id}`}
              target="_blank" rel="noopener noreferrer" aria-label="Открыть в TMDB">TMDB ↗</a>}
          </div>
          {!collapsed && <div className="item-body">
            {item.note && <span className="item-note">{item.note}</span>}
            {meta && <Overview item={item} text={meta.overview || "Описание пока отсутствует."} />}
            <div className="item-progress">
              {!!total && !selecting && <a className="series-summary" {...titleLink}>
                {next ? episodeCode(next.season, next.number) : "Все серии"} · {watched}/{total}
                <progress value={watched} max={total} />
              </a>}
              {meta?.mediaType === "tv" && (!item.manualSeasons?.length || meta.seasons?.length) &&
                <SeasonTracker item={item} meta={meta} canEdit={canEdit} selecting={selecting} />}
            </div>
          </div>}
        </div>
        {!collapsed && isFinished && (
          <div className="ratings">
            {PEOPLE.map((p) => {
              const mine = canEdit && state.person === p;
              return (
                <div key={p} className={`rating-line person-${p.toLowerCase()}${mine ? " mine" : ""}`}>
                  <span className="person-tag">{p}</span>
                  <Stars person={p} value={item.ratings[p]} editable={mine} onRate={(value) => rateItem(item.id, p, value)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="item-footer">
        {showComments && !activeEditing && <button type="button" className="link-btn comments-toggle" data-count={commentCount || undefined} aria-label={commentLabel} aria-expanded={commentsExpanded}
          onClick={() => { openComments.set(item.id, !commentsExpanded); render(); }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11a9 9 0 0 1-12 8.5L3 21l1.5-5A9 9 0 1 1 21 11Z" />
          </svg>
          {commentLabel}
        </button>}
        {canEdit && !selecting && (
          <div className="status-actions" role="group" aria-label="Статус">
            {STATUSES.map((s) => (
              <button key={s} type="button" className={`status-btn status-btn-${s}`} aria-pressed={item.status === s} title={STATUS_LABELS[s]} onClick={() => setStatus(item.id, s)}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={STATUS_ICONS[s]} />
                </svg>
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        )}
      </div>
      {currentTitle() !== item.id && showComments && commentsExpanded && <Comments item={item} canEdit={canEdit} />}
    </div>
  );
}
