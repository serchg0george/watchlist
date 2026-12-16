import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appearance, palettes } from "../../src/state/appearance.js";
import { Header } from "../../src/ui/react/Header.js";
import { renderLive } from "./harness.js";

const originalModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");

afterEach(() => {
  cleanup();
  if (originalModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  localStorage.clear();
  sessionStorage.clear();
});

test("the brush opens previews that follow the selected buttons and theme without a login", () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; }
  });
  const { container } = renderLive(() => <Header />);
  expect(container.querySelector(".palette-preview")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Оформление" }));
  const dialog = screen.getByRole("dialog", { name: "Оформление" });
  const cards = [...dialog.querySelectorAll<HTMLElement>(".palette-preview")];
  expect(cards.map(card => card.dataset.palette)).toEqual(Object.keys(palettes));

  fireEvent.click(screen.getByRole("radio", { name: "Лагуна" }));
  fireEvent.click(screen.getByRole("radio", { name: "Контур" }));
  expect(document.documentElement.dataset.palette).toBe("lagoon");
  expect(cards.every(card => card.dataset.buttons === "outline")).toBe(true);
  const oldMode = appearance.mode;
  fireEvent.click(dialog.querySelector<HTMLButtonElement>(".appearance-heading button")!);
  expect(appearance.mode).not.toBe(oldMode);
  expect(cards.every(card => card.dataset.mode === appearance.mode)).toBe(true);
  expect(JSON.parse(localStorage.getItem("watchlist.appearance")!)).toEqual({ palette: "lagoon", buttons: "outline" });

  fireEvent(dialog, new Event("close"));
  expect(container.querySelector(".palette-preview")).toBeNull();
});
