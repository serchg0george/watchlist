import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

test("a manual switch lasts until the next system change in either direction", async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  localStorage.setItem("watchlist.appearance", JSON.stringify({ palette: "obsolete", buttons: "toString" }));
  const { initAppearance, toggleTheme, chooseStyle } = await import("../../src/state/appearance.js");
  initAppearance();
  const root = document.documentElement.dataset;
  expect(root.palette).toBe("graphite");
  expect(root.buttons).toBe("auto");
  expect(root.mode).toBe("light");
  chooseStyle("palette", "plum");
  chooseStyle("buttons", "outline");
  expect([root.palette, root.buttons]).toEqual(["plum", "outline"]);
  expect(localStorage.getItem("watchlist.appearance")).toBe(JSON.stringify({ palette: "plum", buttons: "outline" }));

  for (const dark of [true, false]) {
    const target = dark ? "dark" : "light";
    toggleTheme();
    expect(root.mode).toBe(target);
    expect(sessionStorage.getItem("watchlist.temporaryTheme")).toBe(target);
    media.matches = dark;
    media.dispatchEvent(new Event("change"));
    expect(root.mode).toBe(target);
    expect(sessionStorage.getItem("watchlist.temporaryTheme")).toBeNull();
  }
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(root.mode).toBe("dark");
  expect([root.palette, root.buttons]).toEqual(["plum", "outline"]);
});
