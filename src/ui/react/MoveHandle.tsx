import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { Item } from "../../domain/types.js";
import { applyAndSave } from "../../state/saving.js";
import { afterRender, state } from "../../state/store.js";
import { currentSort, listStatus } from "./listView.js";

const directions = [
  ["Home", "В начало"], ["ArrowUp", "На одну выше"],
  ["ArrowDown", "На одну ниже"], ["End", "В конец"]
] as const;

function move(id: string, anchorId: string, side: "before" | "after"): void {
  if (id === anchorId || !state.token || !state.data || state.selecting) return;
  const status = listStatus();
  const sort = currentSort(status);
  const previous = state.sorts[status];
  state.sorts[status] = "manual";
  const reset = sort !== "manual" && !!state.data.manualOrder?.[status];
  if (!applyAndSave({ kind: "moveItem", itemId: id, anchorId, side, status, sort, reset })) {
    state.sorts[status] = previous;
  }
}

// Only the handle captures touches. Keep the actual list still until drop, even on long cards.
function startDrag(event: PointerEvent<HTMLButtonElement>, onDrag: () => void): () => void {
  const button: HTMLButtonElement = event.currentTarget;
  const row = button.closest<HTMLElement>(".item-row")!;
  const list = row.parentElement!;
  const { clientY: start, pointerId } = event;
  let y = start;
  let frame = 0;
  const header = document.querySelector(".app-header");
  let target: HTMLElement | null = null;
  let side: "before" | "after" = "before";
  const label = document.createElement("div");
  label.className = "move-preview";
  label.textContent = row.querySelector(".item-title")?.textContent ?? "";
  const listeners = new AbortController();
  const options = { signal: listeners.signal };

  function update(): void {
    const top = header?.getBoundingClientRect().bottom ?? 0;
    const edge = 70;
    const speed = Math.max(-18, Math.min(18, (y < top + edge ? y - top - edge : Math.max(0, y - innerHeight + edge)) / 4));
    if (speed) window.scrollBy(0, speed);
    label.style.top = Math.max(top + 20, Math.min(innerHeight - 22, y)) + "px";
    const source = row.getBoundingClientRect();
    let next: HTMLElement | null = null;
    if (y < source.top || y > source.bottom) {
      side = y < source.top ? "before" : "after";
      // Cards have variable heights. Find the row under the pointer without measuring every card.
      let lo = 0, hi = list.children.length - 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (list.children[mid].getBoundingClientRect().bottom < y) lo = mid + 1;
        else hi = mid;
      }
      const hit = list.children[lo];
      if (hit instanceof HTMLElement && hit !== row) next = hit;
    }
    if (target !== next) {
      if (target) delete target.dataset.drop;
      target = next;
    }
    if (target && target.dataset.drop !== side) target.dataset.drop = side;
    frame = requestAnimationFrame(update);
  }

  function cancel(): void {
    listeners.abort();
    cancelAnimationFrame(frame);
    if (target) delete target.dataset.drop;
    delete row.dataset.dragging;
    label.remove();
    if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
  }
  button.setPointerCapture(pointerId);
  button.addEventListener("pointermove", e => {
    if (e.pointerId !== pointerId) return;
    y = e.clientY;
    if (!frame && Math.abs(y - start) >= 5) {
      onDrag();
      row.dataset.dragging = "true";
      document.body.append(label);
      update();
    }
  }, options);
  button.addEventListener("pointerup", e => {
    if (e.pointerId !== pointerId) return;
    if (frame) {
      y = e.clientY;
      cancelAnimationFrame(frame);
      update();
    }
    const anchor = target?.dataset.id;
    cancel();
    if (anchor && row.dataset.id) move(row.dataset.id, anchor, side);
  }, options);
  button.addEventListener("lostpointercapture", cancel, options);
  button.addEventListener("pointercancel", cancel, options);
  window.addEventListener("blur", cancel, options);
  window.addEventListener("keydown", e => { if (e.key === "Escape") cancel(); }, options);
  return cancel;
}

export function MoveHandle({ item, items }: { item: Item; items: Item[] }) {
  const [menu, setMenu] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const dragged = useRef(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  function jump(key: string): void {
    const index = items.findIndex(it => it.id === item.id);
    const to = key === "Home" ? 0 : key === "End" ? items.length - 1 : index + (key === "ArrowUp" ? -1 : 1);
    setMenu(false);
    if (index < 0 || !items[to] || index === to) return;
    move(item.id, items[to].id, to < index ? "before" : "after");
    afterRender(() => {
      handle.current?.focus({ preventScroll: true });
      handle.current?.closest(".item-row")?.scrollIntoView?.({ block: "nearest" });
    });
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>): void {
    if (!directions.some(([key]) => key === event.key)) return;
    event.preventDefault();
    jump(event.key);
  }

  return <>
    <button className="move-handle icon-btn" type="button" ref={handle}
      aria-label={`Переместить: ${item.title}`} title="Перетащите или нажмите для перемещения"
      aria-haspopup="dialog" aria-keyshortcuts="ArrowUp ArrowDown Home End"
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        stop.current?.();
        dragged.current = false;
        stop.current = startDrag(e, () => { dragged.current = true; });
      }}
      onKeyDown={onKey}
      onClick={e => { if (!dragged.current || !e.detail) setMenu(true); }}>
      <svg width="18" height="22" viewBox="0 0 18 22" fill="currentColor" aria-hidden="true">
        <circle cx="6" cy="5" r="1.7" /><circle cx="12" cy="5" r="1.7" />
        <circle cx="6" cy="11" r="1.7" /><circle cx="12" cy="11" r="1.7" />
        <circle cx="6" cy="17" r="1.7" /><circle cx="12" cy="17" r="1.7" />
      </svg>
    </button>
    {menu && <dialog className="move-menu" aria-label="Переместить карточку"
      ref={node => { if (node && !node.open) node.showModal(); }}
      onCancel={() => setMenu(false)} onClick={e => { if (e.target === e.currentTarget) setMenu(false); }}>
      <div>
        <strong>{item.title}</strong>
        {directions.map(([key, text]) => <button key={key} type="button" className="btn"
          disabled={key === "Home" || key === "ArrowUp" ? items[0] === item : items[items.length - 1] === item}
          onClick={() => jump(key)}>{text}</button>)}
        <button type="button" className="btn" onClick={() => setMenu(false)}>Отмена</button>
      </div>
    </dialog>}
  </>;
}
