import { STYLES } from '../scene/styles';
import type { StyleId } from '../scene/types';
import { previewUri, type SpaceKindName } from '../lib/spaceLook';

const KIND_LABEL: Record<SpaceKindName, string> = { temple: 'Temple', shrine: 'Shrine', altar: 'Altar' };

/** The picture at the top of a card: the space in its own style, with its kind and style on it. */
export function SpacePreview({ kind, styleId, label }: { kind: SpaceKindName; styleId: StyleId; label?: string }) {
  const style = STYLES[styleId];
  return (
    <div className="space-preview">
      <img
        src={previewUri(kind, styleId)}
        alt={`${KIND_LABEL[kind]} in the ${style.name} style`}
        width={640}
        height={360}
        loading="lazy"
        decoding="async"
      />
      <span className={`space-preview__kind space-preview__kind--${kind}`}>{label ?? KIND_LABEL[kind]}</span>
      <span className="space-preview__style">
        {style.code} · {style.name}
      </span>
    </div>
  );
}
