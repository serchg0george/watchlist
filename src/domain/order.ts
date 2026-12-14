import { avgRating } from "./items.js";
import type { Item, Status, WatchlistData } from "./types.js";

type AutoSort = "added-desc" | "watched-desc" | "rating-desc" | "title-asc";
export type SortKey = AutoSort | "manual";

export interface MoveItem {
  kind: "moveItem";
  itemId: string;
  status: Status;
  anchorId: string;
  side: "before" | "after";
  // First drag starts with the displayed sort. Later moves use the latest shared order.
  sort: SortKey;
  reset?: boolean;
}

export function defaultSort(status: Status): AutoSort {
  return status === "watched" || status === "dropped" ? "watched-desc" : "added-desc";
}

export function sortItems(items: Item[], key: SortKey, status: Status, order?: string[]): Item[] {
  const finishField = status === "dropped" ? "droppedAt" : "watchedAt";
  if (key === "manual") {
    const rank = new Map(order?.map((id, i) => [id, i]));
    const fallback = sortItems(items, defaultSort(status), status);
    // Stable sort leaves new arrivals after the explicitly ordered cards.
    return fallback.sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size));
  }
  const arr = items.slice();
  switch (key) {
    case "watched-desc":
      // Finish date, then the exact status-change time (date-only items tie on the former), then addedAt.
      arr.sort((a, b) => (b[finishField] || "").localeCompare(a[finishField] || "") || (b.statusAt || "").localeCompare(a.statusAt || "") || b.addedAt.localeCompare(a.addedAt));
      break;
    case "rating-desc":
      arr.sort((a, b) => (avgRating(b) ?? -1) - (avgRating(a) ?? -1) || a.title.localeCompare(b.title, "ru"));
      break;
    case "title-asc":
      arr.sort((a, b) => a.title.localeCompare(b.title, "ru"));
      break;
    case "added-desc":
    default:
      // Stable sort: same-day items keep file order (new items are prepended).
      arr.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }
  return arr;
}

// Move relative to a stable id, so replay after a conflict keeps unrelated edits.
export function moveItem(data: WatchlistData, op: MoveItem): void {
  if (op.itemId === op.anchorId) return;
  const items = data.items.filter(item => item.status === op.status);
  const saved = data.manualOrder?.[op.status];
  const key = saved && !op.reset ? "manual" : op.sort;
  const ids = sortItems(items, key, op.status, saved).map(item => item.id);
  const from = ids.indexOf(op.itemId);
  if (from < 0) return;
  ids.splice(from, 1);
  const anchor = ids.indexOf(op.anchorId);
  if (anchor < 0) return;
  ids.splice(anchor + (op.side === "after" ? 1 : 0), 0, op.itemId);
  data.manualOrder = { ...data.manualOrder, [op.status]: ids };
}
