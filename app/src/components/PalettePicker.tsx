import { useEffect, useId, useRef, useState } from 'react';
import { EFFECTS, setEffect, useEffects } from '../lib/effects';
import { PALETTES, PALETTE_CHANGED, PALETTE_KEY, applyPalette, currentPalette, readPalette, type PaletteId } from '../lib/palettes';

/** One choice for the whole site, wherever it is made: the button in the header and the list in the phone menu agree. */
export function PaletteList() {
  const name = useId();
  const [chosen, setChosen] = useState<PaletteId>(currentPalette);
  const on = useEffects();
  useEffect(() => {
    const sync = () => setChosen(currentPalette());
    window.addEventListener(PALETTE_CHANGED, sync);
    return () => window.removeEventListener(PALETTE_CHANGED, sync);
  }, []);

  return (
    <fieldset className="palette">
      <legend>Colors of the site</legend>
      <div className="palette__list">
        {PALETTES.map((p) => (
          <label key={p.id} className="palette__choice">
            <input
              type="radio"
              name={name}
              value={p.id}
              checked={chosen === p.id}
              onChange={() => {
                applyPalette(p.id);
              }}
            />
            <span className="palette__dots" aria-hidden="true">
              {p.dots.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </span>
            {p.name}
          </label>
        ))}
      </div>
      <div className="palette__effects">
        {EFFECTS.map((e) => (
          <label key={e.id} className="palette__switch">
            {e.name}
            <input type="checkbox" role="switch" checked={on[e.id]} onChange={(ev) => setEffect(e.id, ev.target.checked)} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The button in the header, with the present colours on it; the list opens under it. */
export function PaletteButton() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Chosen in another tab of the site: this one follows.
    const follow = (e: StorageEvent) => e.key === PALETTE_KEY && applyPalette(readPalette());
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    box.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="palette-menu" ref={box}>
      <button
        ref={button}
        type="button"
        className="palette-menu__button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 2-.8 2-1.8 0-1.3-1-1.6-1-2.7 0-.9.7-1.5 1.7-1.5h2.3a3.5 3.5 0 0 0 3.5-3.5C20.5 6.7 16.7 3.5 12 3.5z" />
          <circle cx="7.6" cy="11.5" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="10.6" cy="7.6" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="15.3" cy="8.1" r="1.1" fill="currentColor" stroke="none" />
        </svg>
        <span className="palette-menu__word">Colors</span>
      </button>
      {open && (
        <div className="palette-menu__panel">
          <PaletteList />
        </div>
      )}
    </div>
  );
}
