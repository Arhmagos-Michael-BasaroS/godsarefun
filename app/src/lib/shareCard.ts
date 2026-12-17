export type ShareSpaceKind = 'altar' | 'temple' | 'shrine' | 'shop' | 'moment' | 'arena';

export type FlexBadgeId =
  | 'temple_keeper'
  | 'shrine_keeper'
  | 'shop_owner'
  | 'altar_owner'
  | 'repost_herald';

export interface FlexBadgeDef {
  id: FlexBadgeId;
  label: string;
  shortTag: string;
}

export const FLEX_BADGES: readonly FlexBadgeDef[] = [
  { id: 'temple_keeper', label: 'Temple Keeper', shortTag: 'Temple Keeper' },
  { id: 'shrine_keeper', label: 'Shrine Keeper', shortTag: 'Shrine Keeper' },
  { id: 'shop_owner', label: 'Magic Shop Owner', shortTag: 'Shop Crafter' },
  { id: 'altar_owner', label: 'Altar Owner', shortTag: 'Altar Owner' },
  { id: 'repost_herald', label: 'Repost Herald', shortTag: 'Repost Herald' },
];

export interface ShareCardInput {
  spaceKind: ShareSpaceKind;
  title: string;
  subtitle: string;
  statPrimaryLabel: string;
  statPrimaryValue: string;
  statSecondaryLabel: string;
  statSecondaryValue: string;
  streakText?: string;
  badges: readonly FlexBadgeId[];
  routePath: string;
  refCode?: string;
}

const SPACE_KIND_EYEBROW: Record<ShareSpaceKind, string> = {
  altar: 'MY ALTAR · SOLANA DEVNET',
  temple: 'TEMPLE OF OUR OWN GODS · DEVNET',
  shrine: 'TOKEN SHRINE & OMENS · DEVNET',
  shop: 'OPEN MAGIC SHOP · DEVNET',
  moment: 'CULTURAL MOMENT · GODSARE.FUN',
  arena: 'THE GOD ARENA · RANKINGS',
};

export function sanitizeRefCode(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 28);
}

export function buildShareUrl(origin: string, routePath: string, refCode?: string): string {
  const base = origin.replace(/\/+$/, '') || 'https://godsare.fun';
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const cleanRef = sanitizeRefCode(refCode);
  return cleanRef ? `${base}${cleanPath}?ref=${encodeURIComponent(cleanRef)}` : `${base}${cleanPath}`;
}

/**
 * Generates an X-ready pure plain-text caption (no Markdown bolds, no torii emoji, <= 280 chars).
 */
export function buildPlainXCaption(input: ShareCardInput, origin = 'https://godsare.fun'): string {
  const shareUrl = buildShareUrl(origin, input.routePath, input.refCode);
  const badgeLine = input.badges
    .slice(0, 3)
    .map((id) => FLEX_BADGES.find((b) => b.id === id)?.shortTag)
    .filter(Boolean)
    .join(' · ');

  const lines = [
    `Pray with Me at ${input.title} on godsare.fun 🏮`,
    '',
    `${input.statPrimaryLabel}: ${input.statPrimaryValue} | ${input.statSecondaryLabel}: ${input.statSecondaryValue}`,
    ...(badgeLine ? [`Badges: ${badgeLine}`] : []),
    '',
    shareUrl,
    '#Solana ✨',
  ];

  const text = lines.join('\n');
  return text.length <= 280 ? text : `${lines[0]}\n${shareUrl}\n#Solana ✨`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws a crisp 1200x630 OpenGraph / X Flex Share Card onto a 2D HTML5 canvas.
 */
export function renderShareCardToCanvas(canvas: HTMLCanvasElement, input: ShareCardInput): void {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep obsidian backdrop + radial temple lantern aura
  const bgGrad = ctx.createLinearGradient(0, 0, 1200, 630);
  bgGrad.addColorStop(0, '#090710');
  bgGrad.addColorStop(0.55, '#120f22');
  bgGrad.addColorStop(1, '#0b101d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1200, 630);

  const glow = ctx.createRadialGradient(930, 190, 20, 930, 190, 420);
  glow.addColorStop(0, 'rgba(240, 196, 117, 0.28)');
  glow.addColorStop(0.5, 'rgba(125, 211, 252, 0.10)');
  glow.addColorStop(1, 'rgba(9, 7, 16, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 630);

  // Outer brass frame
  ctx.strokeStyle = 'rgba(240, 196, 117, 0.55)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 28, 28, 1144, 574, 24);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 42, 42, 1116, 546, 18);
  ctx.stroke();

  // Brand top bar
  ctx.fillStyle = '#f0c475';
  ctx.beginPath();
  ctx.arc(92, 92, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090710';
  ctx.beginPath();
  ctx.arc(92, 92, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f4ead5';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('godsare.fun', 124, 101);

  ctx.fillStyle = '#9aa0b8';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(SPACE_KIND_EYEBROW[input.spaceKind], 76, 158);

  // Main title & subtitle
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
  const safeTitle = input.title.length > 28 ? `${input.title.slice(0, 27)}…` : input.title;
  ctx.fillText(safeTitle, 76, 224);

  ctx.fillStyle = '#c8c4d8';
  ctx.font = '25px system-ui, -apple-system, sans-serif';
  const safeSub = input.subtitle.length > 64 ? `${input.subtitle.slice(0, 63)}…` : input.subtitle;
  ctx.fillText(safeSub, 76, 268);

  // Stat tiles
  const drawStatTile = (x: number, label: string, val: string, accent: string) => {
    ctx.fillStyle = 'rgba(18, 17, 32, 0.88)';
    drawRoundedRect(ctx, x, 314, 330, 128, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 196, 117, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#9aa0b8';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(label, x + 22, 354);

    ctx.fillStyle = accent;
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(val, x + 22, 404, 286);
  };

  drawStatTile(76, input.statPrimaryLabel, input.statPrimaryValue, '#f0c475');
  drawStatTile(432, input.statSecondaryLabel, input.statSecondaryValue, '#7dd3fc');
  drawStatTile(788, 'Vigil Streak', input.streakText ?? 'Light a Lantern Today', '#86efac');

  // Flex badge pills
  let bx = 76;
  const selectedDefs = FLEX_BADGES.filter((b) => input.badges.includes(b.id)).slice(0, 5);
  ctx.font = '600 18px system-ui, sans-serif';
  for (const badge of selectedDefs) {
    const bw = ctx.measureText(badge.label).width + 36;
    if (bx + bw > 1120) break;
    ctx.fillStyle = 'rgba(240, 196, 117, 0.16)';
    drawRoundedRect(ctx, bx, 470, bw, 42, 21);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 196, 117, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffe5ad';
    ctx.fillText(badge.label, bx + 18, 497);
    bx += bw + 12;
  }

  // Footer
  ctx.fillStyle = '#8b92ab';
  ctx.font = '20px system-ui, sans-serif';
  const refTag = sanitizeRefCode(input.refCode);
  ctx.fillText(
    refTag ? `Pray. Collect. Flex. · Invited by ${refTag}` : 'Pray. Collect. Flex. · Spiritual-Culture Entertainment · Solana Devnet',
    76,
    556
  );
}
