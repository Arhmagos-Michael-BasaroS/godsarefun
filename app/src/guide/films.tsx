import { EACH_PERCENT, US_PERCENT, ofHundred } from '../lib/shares';
import { BrandMark } from '../components/BrandMark';
import { Card, Coin, Lit, Mouse, Panel, Piece, Room, Show, Tag, Words, ease, glide, ink, mix, type Film, type FilmScene } from './film';
import { FILM_WORDS, type FilmId } from './words';

// The pictures of the five films. The sentences stand in words.ts (Mnemosyne's), one for each scene.

const EACH = ofHundred(EACH_PERCENT);
const US = ofHundred(US_PERCENT);
const MID = 640;

type Draw = readonly [seconds: number, draw: FilmScene['draw']];

function film(id: FilmId, poster: number, draws: readonly Draw[]): Film {
  const { title, says } = FILM_WORDS[id];
  if (says.length !== draws.length) throw new Error(`The film "${id}" has ${draws.length} pictures and ${says.length} sentences.`);
  return { id, title, poster, scenes: draws.map(([seconds, draw], i) => ({ seconds, draw, say: says[i] })) };
}

/** Our mark, large. */
const Mark = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <g transform={`translate(${x - size / 2} ${y - size / 2})`}>
    <BrandMark size={size} />
  </g>
);

const Shelf = ({ y, x = 120, w = 1040 }: { y: number; x?: number; w?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={12} rx={6} fill={ink('accent', 0.75)} />
    <rect x={x + 14} y={y + 12} width={w - 28} height={26} rx={8} fill={ink('raised', 0.9)} />
  </g>
);

const Button = ({ x, y, w, children }: { x: number; y: number; w: number; children: string }) => (
  <g>
    <rect x={x - w / 2} y={y - 34} width={w} height={68} rx={34} fill={ink('fill')} />
    <text x={x} y={y + 12} textAnchor="middle" fontSize={34} fontWeight={800} fill={ink('on-accent')}>
      {children}
    </text>
  </g>
);

/** A wallet: a dark card with a clasp. */
const Wallet = ({ x, y, w = 330, children }: { x: number; y: number; w?: number; children?: string }) => (
  <g>
    <Panel x={x - w / 2} y={y - 100} w={w} h={200} tone="raised" />
    <rect x={x + w / 2 - 74} y={y - 28} width={88} height={56} rx={28} fill={ink('fill')} />
    <circle cx={x + w / 2 - 42} cy={y} r={10} fill={ink('on-accent')} />
    {children && (
      <Words x={x - w / 2 + 30} y={y - 40} size={34} anchor="start" weight={700}>
        {children}
      </Words>
    )}
  </g>
);

// ---- 1. What is godsare.fun? ----

const LAMPS = [[250, 0.1], [420, 0.5], [560, 0.25], [720, 0.7], [860, 0.35], [1030, 0.6]] as const;
const SHELVED = ['offer_honey_cakes', 'offer_red_roses', 'offer_vigil_candles', 'offer_tea_matcha_set', 'artifact_moon_medallion'] as const;

const WHAT = film('what', 5.6, [
  [9, (t) => (
    <>
      {LAMPS.map(([x, wait], i) => {
        const k = glide(t, wait, 3.6);
        const side = i < 3 ? -1 : 1;
        return <Piece key={x} glow name="offer_paper_lantern_round" x={mix(MID + side * (520 + i * 40), x, k) + 6 * Math.sin(t + i)} y={mix(330 + 60 * (i % 3), i % 2 ? 236 : 540, k) + 9 * Math.sin(t * 1.3 + i * 2)} size={i % 2 ? 130 : 160} />;
      })}
      <Show t={t} at={2.6} dy={0}>
        <Mark x={MID} y={300} size={230 + 6 * Math.sin(t * 2)} />
      </Show>
    </>
  )],
  [9, (t) => (
    <>
      <Room src="/previews/space_bonk.webp" x={46} y={88} w={590} h={400} t={t} />
      {(['Who controls it?', 'Who holds it?', 'How deep are its pools?'] as const).map((q, i) => (
        <Show key={q} t={t} at={1 + i * 1.5} dx={60} dy={0}>
          <Panel x={672} y={88 + i * 142} w={562} h={116} />
          <circle cx={720} cy={146 + i * 142} r={18} fill={ink('accent')} />
          <Words x={756} y={157 + i * 142} size={32} anchor="start" weight={700}>{q}</Words>
        </Show>
      ))}
    </>
  )],
  [9, (t) => (
    <>
      <Room src="/previews/space_light.webp" x={190} y={40} w={900} h={500} t={t} />
      <Piece glow name="offer_paper_lantern_round" x={MID - 260 + 30 * Math.sin(t * 0.8)} y={mix(620, 190, glide(t, 0.5, 7))} size={150} />
      <Show t={t} at={1.4} dy={0}><Tag x={930} y={110} size={38}>Once a day</Tag></Show>
    </>
  )],
  [9, (t) => {
    const up = glide(t, 3, 1);
    return (
      <>
        <Shelf y={500} />
        {SHELVED.map((name, i) => i !== 2 && (
          <g key={name} opacity={1 - 0.6 * up}>
            <Piece name={name} x={210 + i * 215} y={504} size={180} />
          </g>
        ))}
        <Piece glow={up > 0.2} name={SHELVED[2]} x={MID} y={mix(504, 430, up)} size={mix(180, 340, up)} />
        <Mouse t={t} path={[[0.6, 1080, 180], [2.4, 670, 440], [4.4, 800, 300]]} press={[2.7]} />
      </>
    );
  }],
  [9, (t) => (
    <>
      <Room src="/previews/altar_s2_ivory.webp" x={190} y={40} w={900} h={500} t={t} />
      {(['offer_lotus_blossom_bowl', 'offer_vigil_candles', 'artifact_sun_disc', 'artifact_owl_figurine'] as const).map((name, i) => (
        <Show key={name} t={t} at={0.8 + i * 1.1} dy={-190}>
          <Piece glow name={name} x={370 + i * 180} y={500} size={155} />
        </Show>
      ))}
    </>
  )],
  [9, (t) => (
    <>
      <Mark x={MID} y={170} size={210 + 6 * Math.sin(t * 2)} />
      <Words x={MID} y={372} size={96} color="title">godsare.fun</Words>
      <Show t={t} at={1.6}><Tag x={MID} y={472} size={40} tone="info">Test SOL has no value</Tag></Show>
    </>
  )],
]);

// ---- 2. What do the Omens tell me? ----

const Lock = ({ x, y, open, s = 1 }: { x: number; y: number; open: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-30 -8 V-40 A30 30 0 0 1 30 -40 V-8" fill="none" stroke={ink('bright')} strokeWidth={13} strokeLinecap="round" transform={`translate(0 ${-24 * open}) rotate(${26 * open} 30 -20)`} />
    <rect x={-48} y={-14} width={96} height={76} rx={14} fill={ink('fill')} />
    <circle cx={0} cy={20} r={10} fill={ink('on-accent')} />
  </g>
);

/** One of the three signs, as a card. */
const Sign = ({ x, w = 360, name, tone, children }: { x: number; w?: number; name: string; tone: string; children: string }) => (
  <g>
    <Panel x={x} y={110} w={w} h={360} />
    <circle cx={x + w / 2} cy={210} r={46} fill={ink(tone)} />
    <Words x={x + w / 2} y={336} size={40} color="title">{name}</Words>
    <Words x={x + w / 2} y={400} size={32} color="soft" weight={650}>{children}</Words>
  </g>
);

const ADDRESS = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6x';

const OMENS = film('omens', 50, [
  [8, (t) => (
    <>
      <Panel x={170} y={130} w={940} h={110} tone="well" />
      <Words x={212} y={200} size={38} anchor="start" color="soft" weight={600}>{`${ADDRESS.slice(0, Math.floor(Math.max(0, t - 0.8) * 18))}${Math.floor(t * 2) % 2 ? '|' : ''}`}</Words>
      <Show t={t} at={2.9}><Button x={MID} y={332} w={360}>Enter the Shrine</Button></Show>
      <Mouse t={t} path={[[2.6, 1060, 500], [4.3, 700, 350]]} press={[4.5]} />
      <Show t={t} at={5.2}><Tag x={MID} y={476} size={42} tone="good">No wallet needed</Tag></Show>
    </>
  )],
  [10, (t) => {
    const cold = ease(t, 6.2, 0.8);
    return (
      <>
        <Words x={340} y={92} size={44} color="title">Make more?</Words>
        <Lock x={140} y={270} open={1} s={1.1} />
        {Array.from({ length: Math.min(3 + Math.floor(Math.max(0, t - 1.4) / 0.28), 21) }, (_, i) => (
          <Coin key={i} x={300 + (i % 3) * 100} y={500 - Math.floor(i / 3) * 50} r={40} />
        ))}
        <line x1={MID} y1={80} x2={MID} y2={530} stroke={ink('line', 0.18)} strokeWidth={3} />
        <Show t={t} at={5}>
          <Words x={960} y={92} size={44} color="title">Freeze Yours?</Words>
          <Coin x={960} y={320} r={120} />
          <g opacity={cold}>
            <rect x={960 - 170} y={150} width={340} height={340} rx={44} fill={ink('info', 0.42)} stroke={ink('info-text')} strokeWidth={7} />
            {[0, 1, 2].map((i) => <line key={i} x1={960 - 110} y1={320} x2={960 + 110} y2={320} transform={`rotate(${60 * i} 960 320)`} stroke={ink('info-text')} strokeWidth={13} strokeLinecap="round" />)}
          </g>
        </Show>
      </>
    );
  }],
  [10, (t) => {
    const group = (x: number, at: number, share: number, tone: string, label: string) => {
      const now = share * ease(t, at + 0.8, 1.5);
      return (
        <g>
          {Array.from({ length: 10 }, (_, i) => (
            <circle key={i} cx={x + 28 + i * 46} cy={96} r={17} fill={ink(tone)} opacity={ease(t, at + i * 0.08)} />
          ))}
          <Panel x={x} y={150} w={470} h={96} tone="well" />
          <rect x={x + 8} y={158} width={454 * (now / 100)} height={80} rx={18} fill={ink(tone)} />
          <Words x={x + 235} y={394} size={104} color="title">{`${Math.round(now)}%`}</Words>
          <Words x={x + 235} y={474} size={38} color="soft" weight={650}>{label}</Words>
        </g>
      );
    };
    return (
      <>
        {group(100, 0.4, 78, 'bad', 'held by ten wallets')}
        <Show t={t} at={4.4}>{group(710, 4.6, 14, 'good', 'held by ten wallets')}</Show>
        <Tag x={MID} y={556} size={28} tone="info">Example</Tag>
      </>
    );
  }],
  [10, (t) => {
    const basin = (x: number, level: number, wave: number, tone: string) => {
      const top = 500 - level + wave * Math.sin(t * 3.4);
      return (
        <g>
          <path d={`M${x} ${top} Q${x + 125} ${top - wave * 1.4 * Math.cos(t * 3.4)} ${x + 250} ${top} T${x + 500} ${top} V500 H${x} Z`} fill={ink(tone, 0.75)} />
          <path d={`M${x - 8} 190 V508 H${x + 508} V190`} fill="none" stroke={ink('accent', 0.8)} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
          <Coin x={x + 250} y={top - 30} r={42} />
        </g>
      );
    };
    const arrow = (x: number, y: number, up: boolean) => <path d="M0 26 V-26 M-22 -4 L0 -28 L22 -4" transform={`translate(${x} ${y + (up ? -6 : 6) * Math.sin(t * 4)}) rotate(${up ? 0 : 180})`} fill="none" stroke={ink(up ? 'good' : 'bad')} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />;
    return (
      <>
        <Words x={330} y={96} size={44} color="title">Shallow</Words>
        {basin(80, 70, 34, 'bad')}
        <Show t={t} at={3}>
          <Words x={950} y={96} size={44} color="title">Deep</Words>
          {basin(700, 230, 7, 'info')}
        </Show>
        <Show t={t} at={6}>
          {arrow(520, 140, false)}{arrow(140, 140, true)}
          {arrow(760, 140, true)}{arrow(1140, 140, false)}
        </Show>
      </>
    );
  }],
  [8, (t) => (
    <>
      <Panel x={270} y={150} w={740} h={250} />
      <circle cx={350} cy={275} r={34} fill={ink('cloud')} />
      <Words x={420} y={258} size={50} anchor="start" color="title">Authorities</Words>
      <Words x={420} y={322} size={38} anchor="start" color="soft" weight={650}>could not be checked</Words>
      {t > 1.6 && <Lit t={t} at={1.6} x={270} y={150} w={740} h={250} />}
    </>
  )],
  [9, (t) => (
    <>
      <Show t={t} at={0.2}><Sign x={70} name="Authorities" tone="accent">revoked</Sign></Show>
      <Show t={t} at={1.1}><Sign x={460} name="Holders" tone="accent">a few hold a lot</Sign></Show>
      <Show t={t} at={2}><Sign x={850} name="Pools" tone="accent">deep</Sign></Show>
    </>
  )],
]);

// ---- 3. How do I make my first offering? ----

const OFFERING = film('offering', 30.6, [
  [9, (t) => (
    <>
      <Button x={MID} y={100} w={490}>Devnet guide &amp; faucet</Button>
      <Mouse t={t} path={[[0.5, 1080, 460], [2, 760, 116]]} press={[2.2]} />
      <Show t={t} at={2.8} dy={60}>
        <Wallet x={MID} y={330} w={470}>Your wallet</Wallet>
      </Show>
      <Show t={t} at={4}><Tag x={MID - 40} y={398} size={36} tone="info">set to devnet</Tag></Show>
      {(['Phantom', 'Solflare', 'Backpack'] as const).map((name, i) => (
        <Show key={name} t={t} at={5 + i * 0.4}>
          <Words x={320 + i * 320} y={512} size={42} color="soft" weight={700}>{name}</Words>
        </Show>
      ))}
    </>
  )],
  [9, (t) => (
    <>
      <path d="M530 50 H700 A44 44 0 0 1 744 94 V150 H690 V108 H530 Z" fill={ink('cloud')} />
      <rect x={596} y={22} width={34} height={34} rx={8} fill={ink('cloud')} />
      {[0, 1, 2, 3, 4].map((i) => {
        const k = glide(t, 0.8 + i * 0.8, 0.9);
        return k > 0 && k < 1 && <Coin key={i} x={717} y={mix(180, 390, k)} r={34}>S</Coin>;
      })}
      <Wallet x={MID} y={420} w={470}>{t > 1.7 ? 'test SOL' : 'Your wallet'}</Wallet>
      <Show t={t} at={4.6}><Tag x={1060} y={240} size={40} tone="good">Free</Tag></Show>
    </>
  )],
  [9, (t) => (
    <>
      <Tag x={270} y={90} size={36}>On-chain now</Tag>
      <Shelf y={490} />
      <Card picture="lotus-incense" x={250} y={490} size={210} />
      <Card picture="light-seal" x={770} y={490} size={210} />
      <Card picture="victory-seal" x={1030} y={490} size={210} />
      <Card glow={t > 3.2} picture="vigil-candle" x={510} y={490} size={mix(210, 280, glide(t, 3, 0.6))}>Vigil Wax Candle</Card>
      <Show t={t} at={4}><Tag x={790} y={150} size={44}>$1.00</Tag></Show>
      <Mouse t={t} path={[[0.7, 1120, 130], [2.8, 560, 380], [4.4, 690, 330]]} press={[3]} />
    </>
  )],
  [9, (t) => (
    <>
      <Card picture="vigil-candle" x={230} y={330} size={210} />
      <Button x={230} y={410} w={250}>Offer it</Button>
      {([['/previews/space_light.webp', 'Temple of Light'], ['/previews/space_bonk.webp', 'BONK Shrine'], ['/previews/space_wif.webp', 'WIF Shrine']] as const).map(([src, name], i) => (
        <Show key={name} t={t} at={2.6 + i * 0.35} dx={40} dy={0}>
          <Room src={src} x={560} y={44 + i * 172} w={246} h={138} t={0} r={20} />
          <Words x={846} y={126 + i * 172} size={38} anchor="start" weight={700}>{name}</Words>
        </Show>
      ))}
      {t > 5.4 && <Lit t={t} at={5.4} x={560} y={44} w={630} h={138} r={20} />}
      <Mouse t={t} path={[[0.5, 480, 180], [2, 270, 426], [3.4, 270, 426], [5.1, 900, 140]]} press={[2.2, 5.3]} />
    </>
  )],
  [8, (t) => (
    <>
      <Panel x={400} y={30} w={480} h={520} tone="raised" />
      <Words x={MID} y={100} size={42} color="title">Approve?</Words>
      <Card picture="vigil-candle" x={MID} y={308} size={180} />
      <Words x={MID} y={376} size={58}>$1.00</Words>
      <Words x={MID} y={420} size={30} color="soft" weight={650}>in test SOL</Words>
      <Button x={MID} y={488} w={300}>Approve</Button>
      {t > 0.8 && t < 3.4 && <Lit t={t} at={0.8} x={540} y={324} w={200} h={104} r={18} />}
      <Mouse t={t} path={[[2.8, 1040, 200], [4.6, 700, 500]]} press={[4.9]} />
    </>
  )],
  [9, (t) => (
    <>
      <Room src="/previews/space_light.webp" x={190} y={40} w={900} h={500} t={t} />
      <Card glow picture="vigil-candle" x={MID} y={510 - 4 * Math.sin(t * 1.8)} size={180} />
      {[0, 1, 2, 3].map((i) => {
        const k = glide(t, 1 + i * 0.5, 4.5);
        return k > 0 && <circle key={i} cx={MID - 60 + i * 40 + 14 * Math.sin(t * 1.4 + i)} cy={mix(330, 120, k)} r={6 - i} fill={ink('bright', 0.9 * (1 - k))} />;
      })}
    </>
  )],
]);

// ---- 4. Where does my money go? ----

/** One part of the round $100, as wide as its share. `from` and `to` in hundredths, clockwise from the top. */
const Slice = ({ x, y, r, from, to, tone }: { x: number; y: number; r: number; from: number; to: number; tone: string }) => {
  const at = (part: number) => [x + r * Math.sin((part / 50) * Math.PI), y - r * Math.cos((part / 50) * Math.PI)];
  const [[ax, ay], [bx, by]] = [at(from), at(to)];
  return <path d={`M${x} ${y} L${ax} ${ay} A${r} ${r} 0 ${to - from > 50 ? 1 : 0} 1 ${bx} ${by} Z`} fill={ink(tone)} stroke={ink('deep')} strokeWidth={4} strokeLinejoin="round" />;
};

/** The round $100; `a`, `b` and `c` (0 to 1) say how far each part has moved to its owner. */
const Hundred = ({ a = 0, b = 0, c = 0, r = 150 }: { a?: number; b?: number; c?: number; r?: number }) => (
  <g>
    <Slice x={mix(MID, 300, a)} y={mix(270, 250, a)} r={r} from={100 - EACH_PERCENT} to={100} tone="bright" />
    <Slice x={mix(MID, 980, b)} y={mix(270, 250, b)} r={r} from={0} to={EACH_PERCENT} tone="second" />
    <Slice x={MID} y={mix(270, 236, c)} r={r} from={EACH_PERCENT} to={EACH_PERCENT + US_PERCENT} tone="violet" />
  </g>
);

const Owner = ({ x, amount, who, color = 'title' }: { x: number; amount: string; who: string; color?: string }) => (
  <g>
    <Words x={x} y={480} size={58} color={color}>{amount}</Words>
    <Words x={x} y={532} size={38} color="soft" weight={650}>{who}</Words>
  </g>
);

const MONEY = film('money', 33, [
  [8, (t) => (
    <>
      <Show t={t} at={-0.2} dx={-60} dy={0}><Piece name="artifact_owl_figurine" x={370} y={450} size={330} glow /></Show>
      <Show t={t} at={1.2} dx={70} dy={0}>
        <Coin x={890} y={280} r={160 + 5 * Math.sin(t * 2)}>$100</Coin>
      </Show>
    </>
  )],
  [8, (t) => (
    <>
      <Hundred a={glide(t, 1.2, 1.2)} />
      <Show t={t} at={2.4}><Owner x={300} amount={EACH} who="the artist" /></Show>
    </>
  )],
  [8, (t) => (
    <>
      <Hundred a={1} b={glide(t, 0.8, 1.2)} />
      <Owner x={300} amount={EACH} who="the artist" />
      <Show t={t} at={2}><Owner x={980} amount={EACH} who="the keeper" /></Show>
    </>
  )],
  [8, (t) => (
    <>
      <Hundred a={1} b={1} c={glide(t, 0.6, 0.8)} />
      <Owner x={300} amount={EACH} who="the artist" />
      <Owner x={980} amount={EACH} who="the keeper" />
      <Show t={t} at={1.2}><Owner x={MID} amount={US} who="We" color="violet-text" /></Show>
      <Show t={t} at={3.4} dy={0}><Tag x={MID} y={70} size={38}>Nothing on top</Tag></Show>
    </>
  )],
  [9, (t) => {
    const k = glide(t, 1.6, 1.3);
    const landed = t > 2.9;
    return (
      <>
        <Coin x={MID} y={130} r={84}>$100</Coin>
        {([[250, 'The artist', EACH, 'bright'], [MID, 'The keeper', EACH, 'second'], [1030, 'We', US, 'violet']] as const).map(([x, who, amount, tone]) => (
          <g key={who}>
            <Panel x={x - 165} y={340} w={330} h={180} tone="raised" edge={landed ? 'good' : 'accent'} />
            <Words x={x} y={400} size={38} weight={750}>{who}</Words>
            {k > 0 && k < 1 && <circle cx={mix(MID, x, k)} cy={mix(150, 400, k)} r={amount === US ? 16 : 40} fill={ink(tone)} />}
            <Show t={t} at={2.9} dy={0}><Words x={x} y={474} size={54} color="title">{amount}</Words></Show>
          </g>
        ))}
      </>
    );
  }],
  [9, (t) => {
    const k = glide(t, 1.4, 1.2);
    return (
      <>
        <Slice x={300} y={250} r={150} from={100 - EACH_PERCENT} to={100} tone="bright" />
        <Slice x={mix(980, 900, k)} y={250} r={150} from={0} to={EACH_PERCENT} tone={k > 0.6 ? 'violet' : 'second'} />
        <Slice x={mix(MID, 900, k)} y={mix(236, 250, k)} r={150} from={EACH_PERCENT} to={EACH_PERCENT + US_PERCENT} tone="violet" />
        <Owner x={300} amount={EACH} who="the artist" />
        <Show t={t} at={2.8}><Owner x={900} amount={ofHundred(EACH_PERCENT + US_PERCENT)} who="We, today" color="violet-text" /></Show>
      </>
    );
  }],
]);

// ---- 5. How do I sell my own work? ----

const FIELDS = [['Space', 'BONK Shrine'], ['Kind', 'Offering'], ['Title', 'Amber Lotus Lantern'], ['Cost', '$3.00'], ['Image', 'https://…/lantern.png']] as const;
const rowY = (i: number) => 62 + i * 96;

/** The form while it fills: row `i` is written from second `from[i]` on; the row being written is lit. */
const Form = ({ t, from, lit }: { t: number; from: readonly number[]; lit?: number }) => {
  const begun = from.filter((s) => t >= s).length - 1;
  const now = lit ?? (from[begun] >= 0 ? begun : -1);
  return (
    <g>
      <Panel x={70} y={26} w={740} h={526} />
      {FIELDS.map(([name, value], i) => {
        const since = from[i] === undefined ? -1 : t - from[i];
        return (
          <g key={name} opacity={from[i] === undefined ? 0.4 : 1}>
            <Words x={106} y={rowY(i) + 45} size={32} anchor="start" color="soft" weight={650}>{name}</Words>
            <rect x={250} y={rowY(i)} width={526} height={66} rx={16} fill={ink('well')} stroke={ink('line', 0.2)} strokeWidth={2} />
            <Words x={276} y={rowY(i) + 45} size={34} anchor="start" weight={700}>{value.slice(0, Math.floor(Math.max(0, since - 0.4) * 16))}</Words>
          </g>
        );
      })}
      {now >= 0 && <Lit t={t} at={lit === undefined ? from[now] : 0.5} x={250} y={rowY(now)} w={526} h={66} r={16} />}
    </g>
  );
};

const LAMP = 'offer_floating_lotus_lamp';
const DONE = -9;

const SELL = film('sell', 24.5, [
  [8, (t) => (
    <>
      <Shelf y={490} />
      <Card picture="vigil-candle" x={300} y={490} size={210} />
      <Card picture="light-seal" x={580} y={490} size={210} />
      <Panel x={760} y={240} w={300} h={244} tone="raised" />
      <Words x={910} y={376} size={110} color="bright-text">+</Words>
      <Words x={910} y={446} size={36} color="title">List Your own</Words>
      {t > 1 && <Lit t={t} at={1} x={760} y={240} w={300} h={244} />}
      <Mouse t={t} path={[[1.4, 300, 120], [3.4, 960, 320]]} press={[3.7]} />
    </>
  )],
  [9, (t) => (
    <>
      <Form t={t} from={t < 4.2 ? [0.6] : [DONE, 4.2]} />
      <g opacity={t < 4.2 ? 1 : 0.4}><Room src="/previews/space_bonk.webp" x={850} y={60} w={360} h={220} t={t} /></g>
      <Show t={t} at={4.4}><Piece glow name={LAMP} x={1030} y={540} size={210} /></Show>
    </>
  )],
  [10, (t) => (
    <>
      <Form t={t} from={[DONE, DONE, 0.4, ...(t > 3.4 ? [3.4] : []), ...(t > 5.8 ? [5.8] : [])]} />
      <g opacity={t > 5.8 ? 1 : 0.45}><Piece glow={t > 6.6} name={LAMP} x={1030} y={400} size={270} /></g>
      <Show t={t} at={3.9}><Tag x={1030} y={490} size={44}>$3.00</Tag></Show>
    </>
  )],
  [8, (t) => (
    <>
      <Form t={t} from={[DONE, DONE, DONE, DONE, DONE]} lit={2} />
      <Piece glow name={LAMP} x={1030} y={330} size={240} />
      {(['No brands', 'No real people'] as const).map((rule, i) => (
        <Show key={rule} t={t} at={2 + i}><Tag x={1030} y={420 + i * 88} size={36} tone="good">{rule}</Tag></Show>
      ))}
    </>
  )],
  [9, (t) => {
    const k = glide(t, 3.4, 1.3);
    return (
      <>
        <Tag x={270} y={80} size={36}>On-chain now</Tag>
        <Shelf y={490} />
        <Card picture="vigil-candle" x={300} y={490} size={210} />
        <Card picture="light-seal" x={580} y={490} size={210} />
        <Show t={t} at={0.2} until={3.6} dy={0}><Button x={900} y={230} w={480}>Publish to Devnet</Button></Show>
        <Mouse t={t} path={[[0.5, 400, 130], [2, 920, 246]]} press={[2.3]} />
        {k > 0 && <Piece glow name={LAMP} x={900} y={mix(230, 494, k)} size={mix(120, 240, k)} />}
      </>
    );
  }],
  [9, (t) => {
    const k = glide(t, 2, 1.3);
    return (
      <>
        <Piece glow={t < 2} name={LAMP} x={270} y={440} size={270} />
        <Show t={t} at={0.6} dy={0}><Tag x={270} y={520} size={40} tone="good">Sold</Tag></Show>
        <Wallet x={900} y={300} w={520}>{t < 3.3 ? 'Your wallet' : `${EACH} of every $100`}</Wallet>
        {k > 0 && k < 1 && <Coin x={mix(330, 840, k)} y={300 - 190 * Math.sin(Math.PI * k)} r={52}>$</Coin>}
        <Show t={t} at={4.4}><Tag x={900} y={494} size={40} tone="info">in test SOL</Tag></Show>
      </>
    );
  }],
]);

// ---- The Arena has no film of its own, only a picture for its chapter. ----

const RUNNERS = [['/previews/space_light.webp', 0.94, 0.5], ['/previews/space_bonk.webp', 0.72, 1.3], ['/previews/space_wif.webp', 0.5, 2.1]] as const;

export const ARENA: Film = {
  id: 'arena',
  title: 'The Arena',
  poster: 5,
  scenes: [
    {
      seconds: 9,
      say: 'Three spaces, side by side: the one with the most purchases and prayers stands first.',
      draw: (t) => (
        <>
          {RUNNERS.map(([src, share, at], i) => (
            <Show key={src} t={t} at={at - 0.5} dx={-60} dy={0}>
              <Words x={106} y={134 + i * 172} size={72} color={i === 0 ? 'bright-text' : 'soft'}>{String(i + 1)}</Words>
              <Room src={src} x={170} y={42 + i * 172} w={246} h={138} t={0} r={20} />
              <rect x={452} y={84 + i * 172} width={740} height={56} rx={28} fill={ink('well')} />
              <rect x={452} y={84 + i * 172} width={Math.max(56, 740 * share * ease(t, at, 2.4))} height={56} rx={28} fill={ink(i === 0 ? 'fill' : i === 1 ? 'second' : 'violet')} />
            </Show>
          ))}
        </>
      ),
    },
  ],
};

export const FILMS: Readonly<Record<FilmId, Film>> = { what: WHAT, omens: OMENS, offering: OFFERING, money: MONEY, sell: SELL };
