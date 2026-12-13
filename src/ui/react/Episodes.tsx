import { useState } from "react";
import { setSeasonWatched, setStatus } from "../../actions.js";
import { progress, seasonsOf } from "../../domain/episodes.js";
import type { Item } from "../../domain/types.js";
import { applyAndSave } from "../../state/saving.js";

function Check() {
  return <svg className="episode-check" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="m4 12 6 6L20 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function Episodes({ item, editable }: { item: Item; editable: boolean }) {
  const seasons = seasonsOf(item);
  const { total, watched, next } = progress(item);
  const [selected, select] = useState<number>();
  const season = seasons.find(s => s.number === (selected ?? next?.season)) ?? seasons[0];
  const full = !!season && !!item.watchedSeasons?.includes(season.number);
  const partial = new Set(season && item.watchedEpisodes?.[season.number]);
  const mark = (season: number, episode: number, watched: boolean): void => {
    applyAndSave({ kind: "setEpisodeWatched", itemId: item.id, season, episode, watched });
  };
  return <section className="episode-panel">
    <div className="detail-line">
      <h3>Прогресс</h3>
      <span aria-live="polite">{watched} из {total} серий</span>
    </div>
    {total > 0 && <progress aria-label="Просмотрено серий" value={watched} max={total} />}
    {season && <>
      <div className="season-tabs">
        {seasons.map(s => <button key={s.number} type="button" aria-pressed={s.number === season.number}
          onClick={() => select(s.number)}>Сезон {s.number}{item.watchedSeasons?.includes(s.number) && <Check />}</button>)}
        {editable && season.episodes > 0 && <button type="button" className="season-all"
          onClick={() => setSeasonWatched(item.id, season.number, !full)}>{full ? "Снять отметки" : "Отметить весь сезон"}</button>}
      </div>
      {season.episodes === 0 ? <p>Серий пока нет.</p> :
        <div className="episode-grid" role="group" aria-label={`Сезон ${season.number}`}>
          {Array.from({ length: season.episodes }, (_, i) => {
            const n = i + 1;
            const done = full || partial.has(n);
            return <button type="button" key={n} disabled={!editable} aria-pressed={done}
              aria-label={`Сезон ${season.number}, серия ${n}`}
              aria-current={next?.season === season.number && next.number === n ? "step" : undefined}
              onClick={() => { select(season.number); mark(season.number, n, !done); }}>
              {done && <Check />}{n}
            </button>;
          })}
        </div>}
      {total > 0 && <div className="detail-line next-episode">
        {next ? <>
          <div><small>Дальше</small><strong>Сезон {next.season}, серия {next.number}</strong></div>
          {editable && <button type="button" className="btn btn-primary" onClick={() => {
            select(undefined);
            mark(next.season, next.number, true);
          }}><Check />Отметить серию</button>}
        </> : <>
          <strong>Все серии просмотрены</strong>
          {editable && item.status !== "watched" && <button type="button" className="btn btn-primary"
            onClick={() => setStatus(item.id, "watched")}>В «Просмотрено»</button>}
        </>}
      </div>}
    </>}
    {!season && <p>Нет данных о сезонах.{editable && " Укажите число серий вручную."}</p>}
    {editable && !item.tmdb?.seasons?.length && <details className="manual-seasons" open={!season}>
      <summary>Добавить или изменить сезон</summary>
      <form key={seasons.length} onSubmit={e => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const n = Number(values.get("season"));
        const episodes = Number(values.get("episodes"));
        const old = seasons.find(s => s.number === n);
        if (old && old.episodes > episodes && !confirm("Уменьшить число серий? Отметки за пределами сезона удалятся.")) return;
        if (applyAndSave({ kind: "setManualSeason", itemId: item.id, season: n, episodes })) select(n);
      }}>
        <label>Сезон<input type="number" name="season" min={1} max={9999} required defaultValue={(seasons.at(-1)?.number ?? 0) + 1} /></label>
        <label>Серий<input type="number" name="episodes" min={1} max={10000} required /></label>
        <button className="btn" type="submit">Сохранить</button>
      </form>
    </details>}
  </section>;
}
