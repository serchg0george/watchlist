import { asRecord } from "../domain/guards.js";
import { readLocal, render, writeLocal } from "./store.js";

export const palettes = {
  graphite: "Графит и шампань",
  mono: "Чёрный и белый",
  sage: "Тёмный шалфей",
  plum: "Слива и лаванда",
  blue: "Синий и циан",
  cherry: "Вишня и роза",
  clay: "Терракота и песок",
  cobalt: "Кобальт",
  lagoon: "Лагуна",
  coffee: "Мёд и кофе",
  lime: "Лайм и уголь",
  coral: "Коралл и индиго"
};
export const buttons = {
  auto: "Авто", graphite: "Графит", sage: "Шалфей", clay: "Терракота",
  cherry: "Вишня", plum: "Слива", outline: "Контур", champagne: "Шампань"
};
const KEY = "watchlist.appearance";
const OVERRIDE = "watchlist.temporaryTheme";
const system = window.matchMedia?.("(prefers-color-scheme: dark)");
const systemMode = () => system?.matches ? "dark" : "light";

function preferences() {
  const saved = asRecord(readLocal(KEY));
  return {
    palette: typeof saved?.palette === "string" && Object.hasOwn(palettes, saved.palette) ? saved.palette : "graphite",
    buttons: typeof saved?.buttons === "string" && Object.hasOwn(buttons, saved.buttons) ? saved.buttons : "auto"
  };
}

export const appearance = { ...preferences(), mode: systemMode() };

function apply(): void {
  const root = document.documentElement;
  root.dataset.palette = appearance.palette;
  root.dataset.buttons = appearance.buttons;
  root.dataset.mode = appearance.mode;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue("--bg").trim();
  render();
}

export function chooseStyle(key: "palette" | "buttons", value: string): void {
  if (!Object.hasOwn(key === "palette" ? palettes : buttons, value)) return;
  appearance[key] = value;
  writeLocal(KEY, { palette: appearance.palette, buttons: appearance.buttons });
  apply();
}

function setMode(mode: "dark" | "light"): void {
  appearance.mode = mode;
  try {
    if (mode === systemMode()) sessionStorage.removeItem(OVERRIDE);
    else sessionStorage.setItem(OVERRIDE, mode);
  } catch { /* The in-memory override still works. */ }
  apply();
}

export function toggleTheme(): void {
  setMode(appearance.mode === "dark" ? "light" : "dark");
}

export function initAppearance(): void {
  // The override survives reloads in this tab, never the next OS theme change.
  let saved: string | null = null;
  try { saved = sessionStorage.getItem(OVERRIDE); } catch { /* Storage is optional. */ }
  setMode(saved === "light" || saved === "dark" ? saved : systemMode());
  system?.addEventListener("change", () => setMode(systemMode()));
  window.addEventListener("storage", event => {
    if (event.key !== KEY && event.key !== null) return;
    Object.assign(appearance, preferences());
    apply();
  });
}
