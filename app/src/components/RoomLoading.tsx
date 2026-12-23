import { BrandMark } from './BrandMark';

const STEPS: ReadonlyArray<readonly [number, string]> = [
  [0, 'Opening the doors'],
  [0.15, 'Lighting the lanterns'],
  [0.45, 'Setting out the offerings'],
  [0.8, 'Dusting the statue'],
  [0.99, 'Almost there'],
];

/**
 * Lies over a room until all of it is here. The ring and the sparks are moved by the graphics card alone, so they go on
 * while the browser is busy building and can answer nothing else.
 */
export function RoomLoading({ name, share, leaving }: { name: string; share: number; leaving: boolean }) {
  const line = STEPS.filter(([from]) => share >= from).at(-1)![1];
  return (
    <div className="room-loading" role="status" data-leaving={leaving ? '' : undefined}>
      <div className="scene-fallback__glyph" aria-hidden="true">
        <BrandMark size={48} />
        <span className="room-loading__sparks">
          <i />
          <i />
          <i />
          <i />
        </span>
      </div>
      <p className="scene-fallback__title">{name}</p>
      <div className="room-loading__bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${Math.max(0.04, share)})` }} />
      </div>
      <p className="scene-fallback__sub">{line}…</p>
    </div>
  );
}
