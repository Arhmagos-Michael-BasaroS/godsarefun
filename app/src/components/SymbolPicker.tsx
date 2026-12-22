import { useId } from 'react';
import { MEMORIAL_SYMBOLS } from '../lib/memorialSymbols';
import '../styles/symbol-picker.css';

/**
 * The sign a memorial would carry, as a wish: `null` = nothing chosen, and the memorial keeps the flame. For the mode
 * "memorial" only. Flat pictures, no 3D: a form must open at once, on a small phone too.
 */
export function SymbolPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const name = useId();
  return (
    <fieldset className="symbol-picker">
      <legend>A symbol for this memorial (a wish)</legend>
      <p className="symbol-picker__note">If the family claims the memorial, We choose it together with them.</p>
      <div className="symbol-picker__list">
        {MEMORIAL_SYMBOLS.map((s) => (
          <label key={s.id} className="symbol-picker__choice">
            <input type="radio" name={name} value={s.id} checked={value === s.id} onChange={() => onChange(s.id)} />
            <img src={s.thumbUri.replace(/^\/thumbs\/(\w+)\.jpg$/, '/thumbs/cut/$1.webp')} alt="" width={96} height={96} loading="lazy" decoding="async" />
            <span className="symbol-picker__name">{s.name}</span>
            <span className="symbol-picker__meaning">{s.meaning}</span>
          </label>
        ))}
      </div>
      {value !== null && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange(null)}>
          No wish: keep the flame
        </button>
      )}
    </fieldset>
  );
}
