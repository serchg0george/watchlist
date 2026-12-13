import type { MouseEvent } from "react";
import { closeEditors } from "../../actions.js";
import { render } from "../../state/store.js";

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
