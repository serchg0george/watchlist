import { useEffect, useState } from "react";
import { afterRender, isListTab, render, selectedIds, visibleIds } from "../../state/store.js";
import type { Tab } from "../../state/store.js";
import { BulkBar } from "./BulkBar.js";
import { CategoriesDialog } from "./CategoriesDialog.js";
import { Header, Tabs } from "./Header.js";
import { ListTab } from "./ListTab.js";
import { computeListView } from "./listView.js";
import { SettingsDialog } from "./SettingsDialog.js";
import { Stats } from "./Stats.js";
import { Toast } from "./Toast.js";
import { TitleDetails } from "./TitleDetails.js";
import { currentTitle, syncTitle } from "./titleRoute.js";
import { useWatchlist } from "./useWatchlist.js";

// Scroll position per tab, so switching tabs returns to where the user was.
const tabScroll: Record<Tab, number> = { list: 0, watched: 0, dropped: 0, stats: 0 };

function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight / 2);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  if (!visible) return null;
  return (
    <button type="button" className="btn scroll-top" onClick={() => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? "instant" : "smooth" });
    }}>↑ Вверх страницы</button>
  );
}

export function App() {
  const state = useWatchlist();
  const isList = isListTab(state.tab);
  const titleId = currentTitle();
  const detail = titleId && state.data?.items.find(i => i.id === titleId);
  useEffect(() => {
    window.addEventListener("popstate", syncTitle);
    window.addEventListener("hashchange", syncTitle);
    return () => {
      window.removeEventListener("popstate", syncTitle);
      window.removeEventListener("hashchange", syncTitle);
    };
  }, []);
  // Losing the token or leaving the list ends selection mode.
  if (!state.token || !isList) { state.selecting = false; selectedIds.clear(); }
  const view = computeListView();
  visibleIds.length = 0;
  if (view.content.kind === "items") for (const it of view.content.items) visibleIds.push(it.id);

  useEffect(() => { document.body.classList.toggle("selecting", state.selecting); });

  const selectTab = (tab: Tab): void => {
    tabScroll[state.tab] = window.scrollY;
    state.tab = tab;
    render();
    afterRender(() => window.scrollTo(0, tabScroll[tab] || 0));
  };

  return (
    <>
      <Header />
      <Tabs counts={view.counts} onSelect={selectTab} />
      <main id="content" className="wrap">
        <ListTab view={view} hidden={!isList} />
        <Stats hidden={state.tab !== "stats"} />
      </main>
      <button id="mobile-add-btn" type="button" className="btn btn-primary mobile-add-btn" hidden={!state.token || state.tab !== "list"}>＋ Добавить</button>
      <ScrollToTop />
      <SettingsDialog />
      <CategoriesDialog />
      <BulkBar />
      {detail ? <TitleDetails key={detail.id} item={detail} /> : <Toast />}
    </>
  );
}
