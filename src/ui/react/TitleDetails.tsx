import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { rateItem, setStatus, setTmdbSeasons } from "../../actions.js";
import { PEOPLE, STATUSES, STATUS_LABELS } from "../../config.js";
import { isSeries, seasonsOf } from "../../domain/episodes.js";
import { isStatus } from "../../domain/guards.js";
import type { Item, TmdbMetadata } from "../../domain/types.js";
import { saves } from "../../state/saving.js";
import { getTypeLabel, state } from "../../state/store.js";
import { backdropUrl, cachedTitle, loadTitle } from "../../title-cache.js";
import { WatchlistTMDB } from "../../tmdb.js";
import { Comments } from "./Comments.js";
import { Episodes } from "./Episodes.js";
import { Toast } from "./Toast.js";
import { canPickAnother, dismissTitle, pickRandom } from "./titleRoute.js";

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

function ExternalLink() {
  return <svg width="1em" height="1em" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M4 16 16 4M5 4h11v11" />
  </svg>;
}

function FilmInfo({ item, meta, poster }: { item: Item; meta?: TmdbMetadata; poster: string | null }) {
  const fields = [
    ["Режиссёр", meta?.director],
    ["В ролях", meta?.cast?.join(", ")],
    ["Жанры", item.genres.join(", ")],
    ["Добавлено", item.status !== "watched" && item.addedAt],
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
          {meta.imdbId && /^tt\d+$/.test(meta.imdbId) && <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.imdb.com/title/${meta.imdbId}/`}>IMDb <ExternalLink /></a>}
          <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.themoviedb.org/${meta.mediaType}/${meta.id}`}>TMDB <ExternalLink /></a>
        </div>}
      </div>
    </div>
  </section>;
}

export function TitleDetails({ item }: { item: Item }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const meta = item.tmdb;
  const [extra, setExtra] = useState(() => meta && cachedTitle(meta));
  const [plainImage, setPlainImage] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [failedBackdrop, setFailedBackdrop] = useState<string>();
  const [failedPoster, setFailedPoster] = useState<string>();
  const series = isSeries(item);
  const editable = !!state.token && !state.selecting;
  const resolved = extra && extra.id === meta?.id && extra.mediaType === meta.mediaType;
  const info = resolved ? { ...meta, ...extra } : meta;
  const poster = WatchlistTMDB.safePoster(info?.posterPath);
  const backdrop = WatchlistTMDB.safePoster(meta?.backdropPath || info?.backdropPath);
  const wide = backdrop && backdrop !== failedBackdrop ? backdrop : null;
  const cover = poster && poster !== failedPoster ? poster : null;
  const pending = meta && !resolved && !wide;
  const count = PEOPLE.filter(p => item.comments[p]).length + item.replies.length;
  const duration = info?.runtime;
  const seasonCount = seasonsOf(item).length;
  const overview = info?.overview?.trim() || "";
  const sentence = overview.match(/^.{90,190}?[.!?](?=\s)/u)?.[0];
  const summary = overview.length > 200 ? sentence ?? overview.slice(0, 180).replace(/\s+\S*$/, "").trimEnd() + "…" : overview;
  const metadata = [info?.originalTitle !== item.title && info?.originalTitle, info?.year,
    series && seasonCount ? `${seasonCount} ${seasonWord(seasonCount)}` : getTypeLabel(item.type),
    duration && duration > 0 ? (series ? `${duration} мин / серия` :
      [duration >= 60 && `${Math.floor(duration / 60)} ч`, duration % 60 > 0 && `${duration % 60} мин`].filter(Boolean).join(" ")) : "",
    ...item.genres.slice(0, 3)].filter(Boolean).join(" · ");

  useLayoutEffect(() => {
    const node = dialog.current!;
    const y = window.scrollY;
    node.showModal();
    node.focus({ preventScroll: true });
    return () => { node.close(); window.scrollTo(0, y); };
  }, []);

  useEffect(() => {
    if (!meta) return;
    let active = true;
    void loadTitle(meta).then(tmdb => {
      if (!active) return;
      setExtra(tmdb);
      if (editable && tmdb.seasons?.length && !seasonsOf(item).length) setTmdbSeasons(item.id, tmdb.seasons);
    }, () => { if (active) setExtra(meta); });
    return () => { active = false; };
  }, [meta?.id, meta?.mediaType, editable]);

  return <dialog ref={dialog} tabIndex={-1} className="title-details" aria-labelledby="detail-heading"
    onCancel={e => { e.preventDefault(); dismissTitle(); }}
    onClick={e => { if (e.target === e.currentTarget) dismissTitle(); }}>
    <div className="detail-shell">
      <div className="detail-close-wrap"><button type="button" className="detail-close" aria-label="Закрыть" onClick={dismissTitle}>
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="m4 4 16 16M20 4 4 20" />
        </svg>
      </button></div>
      <header className="title-hero" aria-busy={!!pending}>
        {wide ? <img className="hero-art" alt="" fetchPriority="high"
          key={String(plainImage)} crossOrigin={plainImage ? undefined : "anonymous"} src={backdropUrl(wide)}
          onError={() => plainImage ? setFailedBackdrop(wide) : setPlainImage(true)} /> :
          !pending && cover && <>
            <img className="hero-blur" alt="" src={`https://image.tmdb.org/t/p/w500${cover}`} />
            <img className="hero-poster" alt={`Постер: ${item.title}`} src={`https://image.tmdb.org/t/p/w500${cover}`}
              onError={() => setFailedPoster(cover)} />
          </>}
        <div className="hero-content">
          <div className="hero-actions">
            <label className="title-status">
              <span aria-hidden="true">{item.status === "watched" ? "✓" : "●"}</span>{STATUS_LABELS[item.status]}
              {editable && <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>}
              {editable && <select aria-label="Статус" value={item.status} onChange={e => {
                if (isStatus(e.target.value) && e.target.value !== item.status) setStatus(item.id, e.target.value);
              }}>
                {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>}
            </label>
            {canPickAnother(item.id) && <button type="button" className="btn btn-primary random-btn" onClick={pickRandom}>
              <img src="emoji/dice.webp" alt="" width="22" height="22" /> Выбрать другой
            </button>}
          </div>
          <h2 id="detail-heading">{item.title}</h2>
          <div className="title-meta">{metadata}</div>
          {overview && <p>{expanded ? overview : summary}
            {summary !== overview && <button aria-expanded={expanded} className="link-btn" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? "Свернуть" : "Ещё"}</button>}
          </p>}
          <Ratings item={item} editable={editable} />
        </div>
      </header>
      {!!saves.error && <div className="detail-error">Изменения не сохранены. <button className="btn" onClick={() => saves.retry()}>Повторить</button></div>}
      <div className="detail-columns">
        <div>
          {series ? <Episodes item={item} editable={editable} /> : <FilmInfo item={item} meta={info} poster={wide || pending ? cover : null} />}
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
