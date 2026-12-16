import { useEffect, useRef, useState } from "react";
import { appearance, buttons, chooseStyle, palettes, toggleTheme } from "../../state/appearance.js";

export function ThemeButton({ id }: { id?: string }) {
  const dark = appearance.mode === "dark";
  const label = dark ? "Включить светлую тему" : "Включить тёмную тему";
  return (
    <button id={id} type="button" className="icon-btn" onClick={toggleTheme}
      aria-label={label} title={label + " до следующей смены системной темы"}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>
          : <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />}
      </svg>
    </button>
  );
}

function PalettePreview({ id, name }: { id: string; name: string }) {
  return (
    <label className="palette-option">
      <input type="radio" name="palette" value={id} checked={appearance.palette === id}
        onChange={() => chooseStyle("palette", id)} />
      <span className="palette-tile">
        <span className="palette-preview" data-palette={id} data-mode={appearance.mode} data-buttons={appearance.buttons} aria-hidden="true">
          <span className="sample-card">
            <svg className="sample-poster" viewBox="0 0 42 60" fill="currentColor">
              <circle cx="27" cy="17" r="9" />
              <path opacity=".36" d="M0 22 17 33 32 21 42 30V60H0Z" />
              <path opacity=".64" d="M0 44 14 29 28 41 42 34V60H0Z" />
              <path d="M0 48 11 44 17 47 30 39 42 36V60H0Z" />
            </svg>
            <span className="sample-info">
              <strong>Горизонт</strong>
              <span className="sample-progress" />
              <span className="sample-actions">
                <span className="sample-status">Смотрим</span>
                <span className="sample-rating">★ 8</span>
              </span>
            </span>
          </span>
        </span>
        <span className="palette-caption">{name}</span>
      </span>
    </label>
  );
}

function AppearanceDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);

  return (
    <dialog ref={ref} className="appearance" aria-labelledby="appearance-title" onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="appearance-heading">
        <h2 id="appearance-title">Оформление</h2>
        <ThemeButton />
        <button type="button" className="icon-btn" aria-label="Закрыть оформление" onClick={() => ref.current?.close()}>×</button>
      </div>
      <div className="appearance-body">
        <fieldset>
          <legend>Палитра</legend>
          <div className="palette-grid">
            {Object.entries(palettes).map(([id, name]) => <PalettePreview key={id} id={id} name={name} />)}
          </div>
        </fieldset>
        <fieldset>
          <legend>Кнопки</legend>
          <div className="button-styles">
            {Object.entries(buttons).map(([id, name]) => (
              <label key={id}>
                <input type="radio" name="button-style" value={id} checked={appearance.buttons === id}
                  onChange={() => chooseStyle("buttons", id)} />
                <span data-buttons={id}>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p>Выбор сохраняется сразу в этом браузере. Ручная смена темы действует до следующей смены темы на устройстве.</p>
      </div>
    </dialog>
  );
}

export function AppearancePicker() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="appearance-btn" className="icon-btn" aria-label="Оформление" title="Оформление"
        aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8.2 13.2 18.6 2.8a1.9 1.9 0 0 1 2.7 2.7L10.9 15.9M14.4 7l2.7 2.7" />
          <path d="M10.9 15.9c.7 4.5-4.9 6.7-9 5.2 2.7-1 1-4.1 3.2-6.5a4 4 0 0 1 3.1-1.4Z" />
        </svg>
      </button>
      {open && <AppearanceDialog onClose={() => setOpen(false)} />}
    </>
  );
}
