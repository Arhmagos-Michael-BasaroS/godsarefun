import { useId, type ReactNode } from 'react';

/**
 * Short films drawn by the page itself. A film is a pure function of time: the same second always gives the same picture.
 * So the page plays it without a video file, in the visitor's own palette, and scripts/render-guide-films.mjs turns the
 * very same film into an MP4 for other places.
 */
export interface FilmScene {
  seconds: number;
  /** The one sentence of this scene: the subtitle, the step beside the film, and what a screen reader reads. */
  say: string;
  /** `t`: seconds since this scene began. */
  draw: (t: number) => ReactNode;
}

export interface Film {
  id: string;
  title: string;
  scenes: readonly FilmScene[];
  /** The second whose picture stands there before anyone presses play. */
  poster: number;
}

/** Scenes are drawn above `stage`; the rest of the picture belongs to the subtitle of an exported film. On the page it stands below. */
export const FRAME = { width: 1280, height: 720, stage: 580 } as const;

export const filmSeconds = (film: Film): number => film.scenes.reduce((sum, s) => sum + s.seconds, 0);
export const sceneStart = (film: Film, index: number): number => film.scenes.slice(0, index).reduce((sum, s) => sum + s.seconds, 0);

/** Which scene runs at `time`, and how long it has been running. After the end, the last picture stays. */
export function sceneAt(film: Film, time: number): { index: number; t: number } {
  let rest = Math.max(0, time);
  for (let index = 0; index < film.scenes.length; index++) {
    const { seconds } = film.scenes[index];
    if (rest < seconds) return { index, t: rest };
    rest -= seconds;
  }
  const index = film.scenes.length - 1;
  return { index, t: film.scenes[index].seconds };
}

/** "0:07" */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// ---- time ----

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 before `from`, 1 after `len` seconds more; quick at first, then settling. */
export const ease = (t: number, from = 0, len = 0.8): number => 1 - (1 - clamp((t - from) / len)) ** 3;
/** The same, but it also starts gently: for things that travel. */
export const glide = (t: number, from = 0, len = 1): number => {
  const x = clamp((t - from) / len);
  return x * x * (3 - 2 * x);
};
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

// ---- colours (styles/palettes.css) and pieces ----

export const ink = (name: string, alpha = 1): string => (alpha === 1 ? `rgb(var(--c-${name}))` : `rgb(var(--c-${name}) / ${alpha})`);

/** Comes in at `at`, from a little below (or wherever `dx`, `dy` say), and leaves at `until`. */
export function Show({ t, at = 0, until, dx = 0, dy = 26, children }: { t: number; at?: number; until?: number; dx?: number; dy?: number; children: ReactNode }) {
  const k = ease(t, at, 0.7);
  const gone = until === undefined ? 0 : ease(t, until, 0.5);
  if (k <= 0 || gone >= 1) return null;
  return (
    <g opacity={k * (1 - gone)} transform={`translate(${dx * (1 - k)} ${dy * (1 - k)})`}>
      {children}
    </g>
  );
}

export function Words({ x, y, size = 46, color = 'text', weight = 800, anchor = 'middle', children }: { x: number; y: number; size?: number; color?: string; weight?: number; anchor?: 'start' | 'middle' | 'end'; children: string | string[] }) {
  const lines = Array.isArray(children) ? children : [children];
  return (
    <text x={x} y={y} fontSize={size} fontWeight={weight} textAnchor={anchor} fill={ink(color)} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : size * 1.2}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** A photograph of one of Our rooms, slowly coming nearer. */
export function Room({ src, x, y, w, h, t = 0, r = 26 }: { src: string; x: number; y: number; w: number; h: number; t?: number; r?: number }) {
  const id = useId();
  const zoom = 1 + 0.012 * t;
  return (
    <g>
      <clipPath id={id}>
        <rect x={x} y={y} width={w} height={h} rx={r} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <image href={src} x={x - (w * (zoom - 1)) / 2} y={y - (h * (zoom - 1)) / 2} width={w * zoom} height={h * zoom} preserveAspectRatio="xMidYMid slice" />
      </g>
      <rect x={x} y={y} width={w} height={h} rx={r} fill="none" stroke={ink('accent', 0.55)} strokeWidth={3} />
    </g>
  );
}

/** One of Our cut-out pieces, standing with its foot at `y`. */
export function Piece({ name, x, y, size, glow = false }: { name: string; x: number; y: number; size: number; glow?: boolean }) {
  return (
    <g>
      {glow && <ellipse cx={x} cy={y - size * 0.45} rx={size * 0.72} ry={size * 0.66} fill="url(#film-glow)" />}
      <image href={`/thumbs/cut/thumb_${name}.webp`} x={x - size / 2} y={y - size} width={size} height={size} preserveAspectRatio="xMidYMax meet" />
    </g>
  );
}

/** A piece that is really on sale, with the picture its own listing names. Its foot stands at `y`. */
export function Card({ picture, x, y, size, glow = false, children }: { picture: string; x: number; y: number; size: number; glow?: boolean; children?: string }) {
  const id = useId();
  const label = children ? size * 0.2 : 0;
  return (
    <g>
      {glow && <ellipse cx={x} cy={y - size * 0.55} rx={size * 0.85} ry={size * 0.8} fill="url(#film-glow)" />}
      <clipPath id={id}>
        <rect x={x - size / 2} y={y - size - label} width={size} height={size + label} rx={size * 0.09} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={x - size / 2} y={y - size - label} width={size} height={size + label} fill={ink('raised')} />
        <image href={`/relics/${picture}.png`} x={x - size / 2} y={y - size - label} width={size} height={size} preserveAspectRatio="xMidYMid slice" />
      </g>
      <rect x={x - size / 2} y={y - size - label} width={size} height={size + label} rx={size * 0.09} fill="none" stroke={ink('accent', 0.7)} strokeWidth={Math.max(2.5, size * 0.014)} />
      {children && (
        <text x={x} y={y - label * 0.34} textAnchor="middle" fontSize={size * 0.088} fontWeight={750} fill={ink('title')}>
          {children}
        </text>
      )}
    </g>
  );
}

export function Panel({ x, y, w, h, r = 26, tone = 'panel', edge = 'accent' }: { x: number; y: number; w: number; h: number; r?: number; tone?: string; edge?: string }) {
  return <rect x={x} y={y} width={w} height={h} rx={r} fill={ink(tone, 0.94)} stroke={ink(edge, 0.5)} strokeWidth={3} />;
}

/** The light that says "look here". */
export function Lit({ t, at = 0, x, y, w, h, r = 28 }: { t: number; at?: number; x: number; y: number; w: number; h: number; r?: number }) {
  const k = ease(t, at, 0.5);
  if (k <= 0) return null;
  const grow = 10 + 4 * Math.sin((t - at) * 3.2) + 26 * (1 - k);
  return (
    <g opacity={k}>
      <rect x={x - grow} y={y - grow} width={w + 2 * grow} height={h + 2 * grow} rx={r + grow} fill="none" stroke={ink('bright', 0.3)} strokeWidth={16} />
      <rect x={x - grow} y={y - grow} width={w + 2 * grow} height={h + 2 * grow} rx={r + grow} fill="none" stroke={ink('bright')} strokeWidth={5} />
    </g>
  );
}

export function Coin({ x, y, r, children, tone = 'fill' }: { x: number; y: number; r: number; children?: string; tone?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={ink(tone)} stroke={ink('bright')} strokeWidth={r * 0.07} />
      <circle cx={x} cy={y} r={r * 0.8} fill="none" stroke={ink('on-accent', 0.35)} strokeWidth={r * 0.045} />
      {children && (
        <text x={x} y={y + r * 0.2} textAnchor="middle" fontSize={r * Math.min(0.68, 2 / children.length)} fontWeight={800} fill={ink('on-accent')}>
          {children}
        </text>
      )}
    </g>
  );
}

/** A mouse that travels along `path` (`[second, x, y]`) and presses at the seconds in `press`. */
export function Mouse({ t, path, press = [] }: { t: number; path: ReadonlyArray<readonly [number, number, number]>; press?: readonly number[] }) {
  const first = path[0];
  if (t < first[0]) return null;
  let [, x, y] = first;
  for (let i = 1; i < path.length; i++) {
    const [from, to] = [path[i - 1], path[i]];
    if (t < from[0]) break;
    const k = glide(t, from[0], to[0] - from[0]);
    [x, y] = [mix(from[1], to[1], k), mix(from[2], to[2], k)];
  }
  const hit = press.find((p) => t >= p && t < p + 0.55);
  return (
    <g opacity={ease(t, first[0], 0.4)}>
      {hit !== undefined && <circle cx={x} cy={y} r={14 + 80 * (t - hit)} fill="none" stroke={ink('bright', 1 - (t - hit) / 0.55)} strokeWidth={6} />}
      <path transform={`translate(${x} ${y}) scale(${hit !== undefined && t - hit < 0.18 ? 2 : 2.3})`} d="M0 0 L0 20 L5 15.4 L8.4 23 L12 21.4 L8.7 14 L15 14 Z" fill={ink('text')} stroke={ink('deep')} strokeWidth={1.4} strokeLinejoin="round" />
    </g>
  );
}

/** Two or three words that say what something is. */
export function Tag({ x, y, size = 32, tone = 'accent', children }: { x: number; y: number; size?: number; tone?: string; children: string }) {
  const w = children.length * size * 0.6 + size * 1.7;
  return (
    <g>
      <rect x={x - w / 2} y={y - size * 1.12} width={w} height={size * 1.72} rx={size * 0.86} fill={ink('deep', 0.86)} stroke={ink(tone, 0.8)} strokeWidth={3} />
      <text x={x} y={y + size * 0.1} textAnchor="middle" fontSize={size} fontWeight={700} fill={ink(tone === 'accent' ? 'bright-text' : `${tone}-text`)}>
        {children}
      </text>
    </g>
  );
}

/** Lines of at most `max` letters, for the subtitles inside an exported film. */
export function wrap(text: string, max = 50): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** As few lines as `wrap`, but about equally long: no last word stands alone. */
export function balance(text: string, max = 50): string[] {
  let lines = wrap(text, max);
  for (let m = max - 1; m > 0; m--) {
    const closer = wrap(text, m);
    if (closer.length > lines.length || closer.some((line) => line.length > m)) break;
    lines = closer;
  }
  return lines;
}

/** Sparks that rise slowly behind everything. */
function Night({ time }: { time: number }) {
  return (
    <g>
      <rect width={FRAME.width} height={FRAME.height} fill={ink('deep')} />
      <rect width={FRAME.width} height={FRAME.height} fill="url(#film-night)" />
      {Array.from({ length: 26 }, (_, i) => {
        const speed = 12 + (i % 5) * 6;
        const y = FRAME.height - ((i * 137 + time * speed) % (FRAME.height + 40));
        const x = (i * 263) % FRAME.width + 14 * Math.sin(time * 0.6 + i);
        return <circle key={i} cx={x} cy={y} r={1.6 + (i % 4)} fill={ink(i % 3 ? 'accent' : 'violet', 0.18 + 0.12 * Math.sin(time * 1.3 + i * 2))} />;
      })}
    </g>
  );
}

/** One picture of a film. */
export function FilmFrame({ film, time, subtitle = false }: { film: Film; time: number; subtitle?: boolean }) {
  const { index, t } = sceneAt(film, time);
  const scene = film.scenes[index];
  const last = index === film.scenes.length - 1;
  const seen = Math.min(index === 0 ? 1 : ease(t, 0, 0.45), last ? 1 : ease(scene.seconds - t, 0, 0.4));
  const lines = subtitle ? balance(scene.say) : [];
  return (
    <svg className="film__frame" viewBox={`0 0 ${FRAME.width} ${subtitle ? FRAME.height : FRAME.stage}`} role="img" aria-label={scene.say}>
      <defs>
        <radialGradient id="film-night" cx="0.5" cy="0.1" r="1">
          <stop offset="0" stopColor={ink('glow')} />
          <stop offset="1" stopColor={ink('deep')} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="film-glow">
          <stop offset="0" stopColor={ink('bright')} stopOpacity="0.5" />
          <stop offset="1" stopColor={ink('second')} stopOpacity="0" />
        </radialGradient>
      </defs>
      <Night time={time} />
      <g opacity={seen}>{scene.draw(t)}</g>
      {lines.length > 0 && (
        <g>
          <rect y={FRAME.height - 62 - lines.length * 44} width={FRAME.width} height={62 + lines.length * 44} fill={ink('deep', 0.82)} />
          <Words x={FRAME.width / 2} y={FRAME.height + 11 - lines.length * 44} size={36} weight={650}>
            {lines}
          </Words>
        </g>
      )}
    </svg>
  );
}
