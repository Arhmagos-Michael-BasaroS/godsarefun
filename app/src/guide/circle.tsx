import { useId } from 'react';
import { BrandMark } from '../components/BrandMark';
import { Piece, Room, Tag, Words, ease, glide, ink, mix, type Film, type FilmScene } from './film';

const W = 330;
const H = 206;
const TOP = 92;
const X = [70, 475, 880] as const;
const MID = X.map((x) => x + W / 2);
/** When each step begins, in seconds. */
const AT = [0, 2.8, 5.4] as const;
const STEPS = [['Place an offering'], ['Receive Grace'], ['Choose an NFT', 'for Your Altar']] as const;

const Arrow = ({ t, at, x }: { t: number; at: number; x: number }) => {
  const k = ease(t, at, 0.6);
  return k <= 0 ? null : (
    <g opacity={k} stroke={ink('bright')} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={`M${x} ${TOP + H / 2} h${52 * k}`} />
      <path d={`M${x + 52 * k - 16} ${TOP + H / 2 - 16} l16 16 l-16 16`} />
    </g>
  );
};

/** The Vigil Wax Candle as it is sold: the picture of the NFT itself. */
const Candle = ({ x, y, size }: { x: number; y: number; size: number }) => {
  const id = useId();
  return (
    <g>
      <ellipse cx={x} cy={y - size / 2} rx={size * 0.8} ry={size * 0.74} fill="url(#film-glow)" />
      <clipPath id={id}>
        <rect x={x - size / 2} y={y - size} width={size} height={size} rx={size * 0.1} />
      </clipPath>
      <image href="/relics/vigil-candle.png" x={x - size / 2} y={y - size} width={size} height={size} clipPath={`url(#${id})`} />
    </g>
  );
};

const draw: FilmScene['draw'] = (t) => {
  const given = glide(t, 0.5, 1.5);
  const grace = ease(t, 3, 1.1);
  const chosen = glide(t, 6, 1.2);
  const again = glide(t, 7.6, 1);
  return (
    <>
      {STEPS.map((words, i) => {
        const now = ease(t, AT[i], 0.6) * (i === 2 ? 1 : 1 - 0.5 * ease(t, AT[i + 1], 0.6));
        return (
          <g key={words[0]} opacity={0.42 + 0.58 * now}>
            {i === 1 ? (
              <rect x={X[1]} y={TOP} width={W} height={H} rx={26} fill={ink('well', 0.9)} stroke={ink('accent', 0.55)} strokeWidth={3} />
            ) : (
              <Room src={i === 0 ? '/previews/space_light.webp' : '/previews/altar_s2_ivory.webp'} x={X[i]} y={TOP} w={W} h={H} t={t} />
            )}
            <circle cx={MID[i]} cy={TOP + H + 48} r={26} fill={ink(now > 0.6 ? 'fill' : 'raised')} />
            <Words x={MID[i]} y={TOP + H + 59} size={31} color={now > 0.6 ? 'on-accent' : 'soft'}>
              {String(i + 1)}
            </Words>
            <Words x={MID[i]} y={TOP + H + 120} size={34} color={now > 0.6 ? 'title' : 'soft'}>
              {[...words]}
            </Words>
          </g>
        );
      })}
      <Arrow t={t} at={2.4} x={X[0] + W + 11} />
      <Arrow t={t} at={5} x={X[1] + W + 11} />
      {/* and round again */}
      {again > 0 && (
        <g fill="none" stroke={ink('bright', 0.85)} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${MID[2]} ${TOP - 18} C${MID[2]} 18 ${MID[2] - 90} 22 ${MID[2] - 190} 22 H${MID[0] + 190} C${MID[0] + 90} 22 ${MID[0]} 18 ${MID[0]} ${TOP - 20}`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - again} />
          {again > 0.96 && <path d={`M${MID[0] - 15} ${TOP - 36} l15 16 l15 -16`} />}
        </g>
      )}

      <Candle x={mix(MID[0] - 190, MID[0], given)} y={mix(TOP + H + 30, TOP + H - 14, given)} size={mix(176, 112, given)} />
      {/* Grace is a sign, not money: one quiet light with Our flame */}
      {grace > 0 && (
        <g opacity={grace}>
          <circle cx={MID[1]} cy={TOP + H / 2} r={132 + 6 * Math.sin(t * 2)} fill="url(#film-glow)" />
          <g transform={`translate(${MID[1]} ${TOP + H / 2 + 14 * (1 - grace)}) scale(${0.86 + 0.14 * grace})`}>
            <g transform="translate(-58 -58)">
              <BrandMark size={116} />
            </g>
          </g>
        </g>
      )}
      {chosen > 0 && (
        <g opacity={Math.min(1, chosen * 3)}>
          <Piece glow name="artifact_moon_medallion" x={MID[2]} y={mix(TOP + 60, TOP + H - 8, chosen)} size={132} />
        </g>
      )}

      {/* there from the first moment: nobody shall think that all three work */}
      {(['today', 'planned', 'planned'] as const).map((when, i) => (
        <Tag key={i} x={MID[i]} y={524} size={25} tone={i === 0 ? 'good' : 'violet'}>
          {when}
        </Tag>
      ))}
    </>
  );
};

/**
 * Arhmagos's frame (24 Dec 2026): "place an offering , receive Grace , buy NFT for Your Altar". The small signs say what
 * works already; change one as soon as its step opens. No amounts: they aren't decided.
 */
export const CIRCLE: Film = {
  id: 'circle',
  title: 'Offering, Grace, Altar',
  poster: 8.9,
  scenes: [{ seconds: 9.5, draw, say: 'Place an offering, receive Grace, choose an NFT for Your Altar. The first step works today. The others are planned.' }],
};
