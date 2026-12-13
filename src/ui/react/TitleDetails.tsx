import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { rateItem, setStatus, setTmdbSeasons } from "../../actions.js";
import { PEOPLE, STATUSES, STATUS_LABELS } from "../../config.js";
import { isSeries, seasonsOf } from "../../domain/episodes.js";
import { isStatus } from "../../domain/guards.js";
import type { Item, TmdbMetadata } from "../../domain/types.js";
import { saves } from "../../state/saving.js";
import { getTypeLabel, state } from "../../state/store.js";
import { WatchlistTMDB } from "../../tmdb.js";
import { Comments } from "./Comments.js";
import { Episodes } from "./Episodes.js";
import { Toast } from "./Toast.js";
import { dismissTitle } from "./titleRoute.js";

function seasonWord(count: number): string {
  const form = new Intl.PluralRules("ru").select(count);
  return form === "one" ? "сезон" : form === "few" ? "сезона" : "сезонов";
}

function Ratings({ item, editable }: { item: Item; editable: boolean }) {
  return <div className="title-ratings">
    {PEOPLE.map(p => {
      const mine = editable && state.person === p;
      const value = item.ratings[p];
      return <label key={p} className={`person-${p.toLowerCase()}`}>
        <span className="person-tag">{p}</span><span className="gold" aria-hidden="true">★</span>
        <span>{value?.toFixed(1).replace(".", ",") ?? (mine ? "Оценить" : "—")}</span>
        {mine && <select aria-label={`Оценка ${p}`} value={value ?? ""} onChange={event => {
          const rating = Number(event.target.value) || value;
          if (rating) rateItem(item.id, p, rating);
        }}>
          <option value="">Без оценки</option>
          {Array.from({ length: 20 }, (_, i) => <option key={i} value={10 - i / 2}>{String(10 - i / 2).replace(".", ",")}</option>)}
        </select>}
      </label>;
    })}
  </div>;
}

function FilmInfo({ item, meta }: { item: Item; meta?: TmdbMetadata }) {
  const poster = WatchlistTMDB.safePoster(meta?.posterPath);
  const fields = [
    ["Режиссёр", meta?.director],
    ["В ролях", meta?.cast?.join(", ")],
    ["Жанры", item.genres.join(", ")],
    ["Добавлено", item.addedAt],
    ["Посмотрели", item.status === "watched" && item.watchedAt]
  ];
  return <section>
    <h3>О фильме</h3>
    <div className="film-info">
      {poster && <img alt={`Постер: ${item.title}`} src={`https://image.tmdb.org/t/p/w342${poster}`} onError={e => { e.currentTarget.hidden = true; }} />}
      <div>
        <dl>{fields.map(([name, value]) => value && <div key={String(name)}>
          <dt>{name}</dt><dd>{name === "Добавлено" || name === "Посмотрели" ? String(value).split("-").reverse().join(".") : value}</dd>
        </div>)}</dl>
        {meta && <div className="detail-links">
          {meta.imdbId && /^tt\d+$/.test(meta.imdbId) && <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.imdb.com/title/${meta.imdbId}/`}>IMDb ↗</a>}
          <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.themoviedb.org/${meta.mediaType}/${meta.id}`}>TMDB ↗</a>
        </div>}
      </div>
    </div>
  </section>;
}

export function TitleDetails({ item }: { item: Item }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [extra, setExtra] = useState<TmdbMetadata>();
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const series = isSeries(item);
  const editable = !!state.token && !state.selecting;
  const meta = item.tmdb;
  const info = extra && extra.id === meta?.id && extra.mediaType === meta.mediaType ? extra : meta;
  const poster = WatchlistTMDB.safePoster(info?.posterPath);
  const backdrop = WatchlistTMDB.safePoster(info?.backdropPath);
  const image = backdrop || poster;
  const count = PEOPLE.filter(p => item.comments[p]).length + item.replies.length;
  const duration = info?.runtime;
  const seasonCount = seasonsOf(item).length;
  const overview = info?.overview || "";
  const metadata = [info?.originalTitle !== item.title && info?.originalTitle, info?.year,
    series && seasonCount ? `${seasonCount} ${seasonWord(seasonCount)}` : getTypeLabel(item.type),
    duration && duration > 0 ? (series ? `${duration} мин / серия` :
      [duration >= 60 && `${Math.floor(duration / 60)} ч`, duration % 60 > 0 && `${duration % 60} мин`].filter(Boolean).join(" ")) : "",
    ...item.genres.slice(0, 3)].filter(Boolean).join(" · ");

  useLayoutEffect(() => {
    const node = dialog.current!;
    const y = window.scrollY;
    node.showModal();
    return () => { node.close(); window.scrollTo(0, y); };
  }, []);

  useEffect(() => {
    if (!meta || !Number.isSafeInteger(meta.id) || meta.id < 1) return;
    if (meta.backdropPath && (series ? meta.seasons?.length : meta.cast?.length && meta.director)) return;
    const controller = new AbortController();
    const url = `https://www.themoviedb.org/${meta.mediaType}/${meta.id}`;
    void WatchlistTMDB.lookup(url, controller.signal, true).then(({ tmdb }) => {
      if (controller.signal.aborted || tmdb.id !== meta.id) return;
      setExtra({ ...meta, ...tmdb });
      setFailed(false);
      if (editable && tmdb.seasons?.length && !seasonsOf(item).length) setTmdbSeasons(item.id, tmdb.seasons);
    }).catch(() => { /* Metadata is optional, including offline and without a TMDB token. */ });
    return () => controller.abort();
  }, [meta?.id, meta?.mediaType, editable]);

  return <dialog ref={dialog} className="title-details" aria-labelledby="detail-heading"
    onCancel={e => { e.preventDefault(); dismissTitle(); }}
    onClick={e => { if (e.target === e.currentTarget) dismissTitle(); }}>
    <div className="detail-shell">
      <div className="detail-close-wrap"><button type="button" className="detail-close" aria-label="Закрыть" onClick={dismissTitle}>×</button></div>
      <header className="title-hero">
        {image && !failed && <img className={backdrop ? "hero-art" : "hero-art poster-art"} alt=""
          src={`https://image.tmdb.org/t/p/${backdrop ? "w1280" : "w500"}${image}`} onError={() => setFailed(true)} />}
        <div className="hero-content">
          <label className="title-status">
            {item.status === "watched" ? "✓" : "●"} {STATUS_LABELS[item.status]}{editable && " ▾"}
            {editable && <select aria-label="Статус" value={item.status} onChange={e => {
              if (isStatus(e.target.value) && e.target.value !== item.status) setStatus(item.id, e.target.value);
            }}>
              {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>}
          </label>
          <h2 id="detail-heading">{item.title}</h2>
          <div className="title-meta">{metadata}</div>
          {overview && <p>{!expanded && overview.length > 230 ? overview.slice(0, 230) + "…" : overview}
            {overview.length > 230 && <button className="link-btn" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? "Свернуть" : "Ещё"}</button>}
          </p>}
          <Ratings item={item} editable={editable} />
        </div>
      </header>
      {!!saves.error && <div className="detail-error">Изменения не сохранены. <button className="btn" onClick={() => saves.retry()}>Повторить</button></div>}
      <div className="detail-columns">
        <div>
          {series ? <Episodes item={item} editable={editable} /> : <FilmInfo item={item} meta={info} />}
          {item.note && <p className="detail-note">{item.note}</p>}
        </div>
        <section className="detail-discussion">
          <h3>Комментарии <span>{count}</span></h3>
          {!count && <p>Пока нет комментариев</p>}
          <Comments item={item} canEdit={editable} />
        </section>
      </div>
      <Toast />
    </div>
  </dialog>;
}
