import type { MouseEvent } from "react";
import { closeEditors } from "../../actions.js";
import type { Item } from "../../domain/types.js";
import { render, state } from "../../state/store.js";
import { showToast } from "../../state/toast.js";

export function titleHref(id: string): string {
  return "#title/" + encodeURIComponent(id);
}

export function currentTitle(): string {
  if (!location.hash.startsWith("#title/")) return "";
  try { return decodeURIComponent(location.hash.slice(7)); } catch { return ""; }
}

export function openTitle(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return;
  event.preventDefault();
  history.pushState({ fromList: true }, "", event.currentTarget.href);
  render();
}

let lastPickId: string | null = null;

function matchesRandomFilter(item: Item): boolean {
  return item.status === "planned" && (state.typeFilter === "all" || item.type === state.typeFilter);
}

export function canPickAnother(id: string): boolean {
  return history.state?.randomPick === id && !!state.data?.items.some(item => item.id !== id && matchesRandomFilter(item));
}

export function pickRandom(): void {
  if (!state.data) return;
  const current = currentTitle();
  const reroll = current && history.state?.randomPick === current;
  const pool = state.data.items.filter(matchesRandomFilter);
  if (!pool.length) { showToast("В списке «Все» пусто"); return; }
  const exclude = reroll ? current : lastPickId;
  const candidates = pool.length > 1 ? pool.filter(item => item.id !== exclude) : pool;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  if (!pick || (reroll && pick.id === current)) return;
  lastPickId = pick.id;

  // Keep the entire sequence one Back action away from the original list.
  const entry = { fromList: true, randomPick: pick.id };
  if (reroll) history.replaceState(entry, "", titleHref(pick.id));
  else history.pushState(entry, "", titleHref(pick.id));
  syncTitle();
}

export function dismissTitle(): void {
  if (history.state?.fromList) history.back();
  else {
    history.replaceState(null, "", location.pathname + location.search);
    syncTitle();
  }
}

export function syncTitle(): void {
  closeEditors();
  render();
}
