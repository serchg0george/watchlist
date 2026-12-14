import { useState } from "react";
import { CHIPS, SORTS, getTypes, render, selectedIds, state } from "../../state/store.js";
import { openCategories } from "./dialogs.js";
import { ItemRow } from "./ItemRow.js";
import { currentSort, listStatus, type ListView } from "./listView.js";
import { pickRandom } from "./titleRoute.js";

// The add form's inner nodes are driven by tmdb.ts (it binds to these ids once and fills results/preview itself),
// so they stay mounted and React never renders children into #tmdb-results / #tmdb-preview.
function AddForm({ hidden }: { hidden: boolean }) {
  const [manual, setManual] = useState(false);
  return (
    <form id="add-form" className="add-form" hidden={hidden}>
      <label htmlFor="add-title">Добавить в список</label>
      <div className="add-query-row">
        <input id="add-title" type="text" placeholder="Название или ссылка TMDB / IMDb" aria-label="Название или ссылка" autoComplete="off" enterKeyHint="search" required />
        <button id="tmdb-search-btn" type="submit" className="btn btn-primary">Найти</button>
        <button type="button" className="btn mobile-options" aria-label="Ручное добавление и черновик"
          aria-expanded={manual} aria-controls="manual-options" onClick={() => setManual(!manual)}>•••</button>
      </div>
      <div id="manual-options" className="add-manual-row">
        <select id="add-type" aria-label="Тип добавляемого">
          {getTypes().map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <button id="manual-add-btn" type="button" className="btn">Добавить вручную</button>
        <button id="add-clear-btn" type="button" className="btn">Очистить черновик</button>
      </div>
      <p id="tmdb-status" className="add-hint" role="status" aria-live="polite"></p>
      <div id="tmdb-results" className="tmdb-results" aria-label="Результаты поиска"></div>
      <div id="tmdb-preview" className="tmdb-preview" hidden></div>
    </form>
  );
}

function Filters({ counts }: { counts: Record<string, number> | null }) {
  const [expanded, setExpanded] = useState(false);
  const isList = state.tab === "list";
  const finished = state.tab === "watched" || state.tab === "dropped";
  const status = listStatus();
  const sortKey = currentSort(status);
  const filtered = state.typeFilter !== "all" || sortKey !== (finished ? "watched-desc" : "added-desc");
  const types = getTypes();
  const typeValue = state.typeFilter === "all" || types.some((t) => t.key === state.typeFilter) ? state.typeFilter : "all";
  return (
    <div className="filters" data-expanded={expanded}>
      <div id="chips" className="chips" role="group" aria-label="Фильтр по статусу" hidden={!isList}>
        {CHIPS.map((c) => (
          <button key={c.key} type="button" className={`chip${state.statusFilter === c.key ? " active" : ""}`} data-key={c.key} onClick={() => { state.statusFilter = c.key; render(); }}>
            {c.label}<span className="count">{counts ? String(counts[c.key]) : ""}</span>
          </button>
        ))}
      </div>
      <div className="filter-row">
        <select id="type-filter" aria-label="Тип" value={typeValue} onChange={(e) => {
          if (e.target.value === "__manage__") { openCategories(); return; }
          state.typeFilter = e.target.value;
          render();
        }}>
          <option value="all">Все типы</option>
          {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          <option value="__manage__">⚙ Настроить категории…</option>
        </select>
        <input id="search" type="search" placeholder="Поиск…" autoComplete="off" value={state.search} onChange={(e) => { state.search = e.target.value; render(); }} />
        <button type="button" className={`btn mobile-options${filtered ? " active" : ""}`} aria-expanded={expanded}
          aria-controls="type-filter sort reset-filters" onClick={() => setExpanded(!expanded)}>Фильтры</button>
        <select id="sort" aria-label="Сортировка" value={sortKey} onChange={(e) => {
          const next = SORTS.find((s) => s.key === e.target.value)?.key ?? sortKey;
          state.sorts[status] = next;
          render();
        }}>
          {SORTS.map((s) => <option key={s.key} value={s.key}>{state.tab === "dropped" && s.key === "watched-desc" ? "Недавно брошенные" : s.label}</option>)}
        </select>
      </div>
      <button id="random-btn" type="button" className="btn random-btn" title="Что посмотреть сегодня?" hidden={!isList} onClick={pickRandom}><img src="emoji/dice.webp" alt="" width="22" height="22" /> Что посмотреть сегодня?</button>
      <button id="select-btn" type="button" className="btn select-btn" hidden={!state.token} onClick={() => {
        state.selecting = !state.selecting;
        if (!state.selecting) selectedIds.clear();
        render();
      }}>{state.selecting ? "Готово" : "Выбрать"}</button>
      <button id="reset-filters" type="button" className="btn" onClick={() => { state.statusFilter = "all"; state.typeFilter = "all"; state.search = ""; render(); }}>Сбросить фильтры</button>
    </div>
  );
}

export function ListTab({ view, hidden }: { view: ListView; hidden: boolean }) {
  const { content } = view;
  let items;
  if (content.kind === "loading") items = <div className="state-msg">Загрузка…</div>;
  else if (content.kind === "error") items = <div className="state-msg error">{content.message}</div>;
  else if (content.kind === "empty") items = <div className="state-msg">Список пуст</div>;
  else {
    items = (
      <div className="item-list">
        {content.items.length === 0 ? <div className="state-msg">Ничего не найдено</div> : content.items.map((it) => <ItemRow key={it.id} item={it} moveItems={content.items} />)}
      </div>
    );
  }
  return (
    <section id="list-tab" className="tab-panel" hidden={hidden}>
      <AddForm hidden={!state.token || state.tab !== "list"} />
      <Filters counts={view.counts} />
      <div id="items" className="items">{items}</div>
    </section>
  );
}
