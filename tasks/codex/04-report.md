# Watchlist 2.0.8

Based on master at 22085cb. The existing card layout and default ivory/graphite theme remain in place.

- `src/state/appearance.ts` applies palette and button preferences stored locally, including changes from other tabs. Manual light/dark mode lives in session storage until the system theme changes.
- `Header.tsx`, `SettingsDialog.tsx`, `style.css`, `index.html` and `main.tsx` connect the controls, color tokens and browser theme color. Five palette designs and seven button styles come from the earlier mockups. Added light counterparts for monochrome, sage and plum, plus cherry and terracotta pairs.
- `src/state/saving.ts` ignores stale loads after a successful save or a newer load. With a delayed fixture response, the UI and cache previously reverted from 9 to 4 after a successful save. Both now retain 9.
- Added regression tests in `tests/react/appearance.test.tsx` and `tests/react/refresh.test.tsx`.

Local verification used TypeScript 6.0.3, the Node suite (154 passed), data validation and an isolated Edge fixture with compiled source and local React. Checked both directions of the system/manual handoff, reloads, primary button contrast for all 112 combinations, and widths from 320 to 1366 px. The local npm cache lacked packages, so the locked dependency build and Vitest suite run in PR CI. No live edits or production deployment.
