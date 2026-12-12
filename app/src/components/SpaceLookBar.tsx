import { useCallback, useEffect, useState } from 'react';
import { RENDER_APPEARANCES, STYLES } from '../scene/styles';
import { HERO_LABELS, HERO_KINDS, type HeroKind } from '../scene/hero';
import type { RenderAppearance, StyleId } from '../scene/types';
import { LOOKS, STYLE_IDS, ownLook, readChosenLook, saveChosenLook, type SpaceKindName, type SpaceLook } from '../lib/spaceLook';

/** A space's look: its own (fixed by its address), unless this visitor picked another on this screen. */
export function useSpaceLook(spaceId: string, styleId?: SpaceLook['styleId']): [SpaceLook, (change: Partial<SpaceLook> | null) => void, boolean] {
  const [chosen, setChosen] = useState<Partial<SpaceLook>>(() => readChosenLook(spaceId));
  useEffect(() => setChosen(readChosenLook(spaceId)), [spaceId]);
  const change = useCallback(
    (c: Partial<SpaceLook> | null) => {
      setChosen((prev) => {
        const next = c === null ? {} : { ...prev, ...c };
        saveChosenLook(spaceId, c === null ? null : next);
        return next;
      });
    },
    [spaceId],
  );
  return [{ ...ownLook(spaceId), ...(styleId ? { styleId } : {}), ...chosen }, change, Object.keys(chosen).length > 0];
}

const STYLE_LABEL = (id: StyleId) => `${STYLES[id].code} · ${STYLES[id].name}`;
const LOOK_LABEL = (id: RenderAppearance) => RENDER_APPEARANCES[id]?.label ?? id;

/** The slim bar under a space's scene: try another style, look, floor or centre. Only this visitor's screen changes. */
export function SpaceLookBar({
  kind,
  look,
  onChange,
  changed,
}: {
  kind: SpaceKindName;
  look: SpaceLook;
  onChange: (change: Partial<SpaceLook> | null) => void;
  changed: boolean;
}) {
  return (
    <div className="space-look" role="group" aria-label="The look of this space">
      <span className="space-look__label">Try another look</span>
      <label className="space-look__field">
        <span className="sr-only">Style</span>
        <select value={look.styleId} onChange={(e) => onChange({ styleId: e.target.value as StyleId })}>
          {STYLE_IDS.map((id) => (
            <option key={id} value={id}>
              {STYLE_LABEL(id)}
            </option>
          ))}
        </select>
      </label>
      <label className="space-look__field">
        <span className="sr-only">Render</span>
        <select value={look.renderAppearance} onChange={(e) => onChange({ renderAppearance: e.target.value as RenderAppearance })}>
          {LOOKS.map((id) => (
            <option key={id} value={id}>
              {LOOK_LABEL(id)}
            </option>
          ))}
        </select>
      </label>
      {kind !== 'altar' && (
        <label className="space-look__field">
          <span className="sr-only">Centre</span>
          <select value={look.hero} onChange={(e) => onChange({ hero: e.target.value as HeroKind })}>
            {HERO_KINDS.map((k) => (
              <option key={k} value={k}>
                Centre: {HERO_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'shrine' && (
        <button
          type="button"
          className={`space-look__toggle${look.floorMode === 'grass' ? ' is-on' : ''}`}
          aria-pressed={look.floorMode === 'grass'}
          onClick={() => onChange({ floorMode: look.floorMode === 'grass' ? 'water' : 'grass' })}
        >
          {look.floorMode === 'grass' ? 'Grass: touch it' : 'Touch grass'}
        </button>
      )}
      {changed && (
        <button type="button" className="space-look__reset" onClick={() => onChange(null)}>
          Its own look
        </button>
      )}
      <span className="space-look__note">only on Your screen</span>
    </div>
  );
}
