import { PEOPLE } from "../../config.js";
import { defaultSort, sortItems, type SortKey } from "../../domain/order.js";
import type { Item, Status } from "../../domain/types.js";
import { state } from "../../state/store.js";

export type ListContent =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "empty" }
  | { kind: "items"; items: Item[] };

export interface ListView {
  content: ListContent;
  // Per-status counts for chips and tab badges; null while loading or on error (badges keep their last text).
  counts: Record<string, number> | null;
}

export function listStatus(): Status {
  if (state.tab === "watched" || state.tab === "dropped") return state.tab;
  return state.statusFilter === "watching" ? "watching" : "planned";
}

export function currentSort(status: Status): SortKey {
  return state.sorts[status] ?? (state.data?.manualOrder?.[status] ? "manual" : defaultSort(status));
}

function countByStatus(base: Item[]): Record<string, number> {
  const counts: Record<string, number> = { all: 0, planned: 0, watching: 0, watched: 0, dropped: 0 };
  base.forEach((it) => { counts[it.status] = (counts[it.status] ?? 0) + 1; });
  counts.all = counts.planned ?? 0;
  return counts;
}

export function computeListView(): ListView {
  if (state.loading) return { content: { kind: "loading" }, counts: null };
  if (state.error) return { content: { kind: "error", message: state.error }, counts: null };
  if (!state.data || state.data.items.length === 0) return { content: { kind: "empty" }, counts: countByStatus([]) };
  const q = state.search.trim().toLowerCase();
  // Base list respects type + search filters (not the status filter).
  const base = state.data.items.filter((it) => {
    if (state.typeFilter !== "all" && it.type !== state.typeFilter) return false;
    if (q && !(it.title.toLowerCase().includes(q) || String(it.tmdb?.originalTitle || "").toLowerCase().includes(q) || it.note.toLowerCase().includes(q) || PEOPLE.some((p) => it.comments[p].toLowerCase().includes(q)) || it.replies.some((r) => r.text.toLowerCase().includes(q)))) return false;
    return true;
  });
  const status = listStatus();
  const items = sortItems(base.filter(it => it.status === status), currentSort(status), status, state.data.manualOrder?.[status]);
  return { content: { kind: "items", items }, counts: countByStatus(base) };
}
