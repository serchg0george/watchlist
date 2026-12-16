# Watchlist 2.0.9

Base commit ccc9dba from master.

- Moved palette and button controls from SettingsDialog to a native dialog opened by the brush in Header. AppearancePicker mounts previews only while open. The header and the dialog share ThemeButton.
- Added five light/dark palette pairs in appearance.ts and style.css. The 12 miniatures reuse the actual page, card, progress and button colors. Existing preferences and the system override logic remain unchanged.
- Updated README and added a component test for the picker, live previews, persistence and closing.

Checked the TypeScript application, service worker, 154 Node tests and data validation locally. In Edge with fixture data, verified the preview background, card, button colors and primary button contrast for all 192 combinations. Also checked keyboard selection, Escape, return focus, persistence, system theme changes and layouts from 320 to 1366 px. The locked build and React tests run in GitHub CI. No live data or deployment changes.
