import * as THREE from 'three/webgpu';
import type { NftArtStyle, NftCardData } from './types';

export function isLoadableUri(uri: string | undefined | null): uri is string {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  if (/^(?:javascript|vbscript|file):/i.test(trimmed)) return false;
  if (/^data:/i.test(trimmed) && !/^data:image\/(?:png|jpeg|jpg|webp|gif);/i.test(trimmed)) {
    return false;
  }
  return (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    /^blob:/i.test(trimmed) ||
    /^data:image\//i.test(trimmed)
  );
}

export function safeAspect(width: number, height: number, fallback = 0.65): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return fallback;
  }
  const ratio = width / height;
  if (!Number.isFinite(ratio) || ratio <= 0.05 || ratio >= 20) return fallback;
  return ratio;
}

export class DisposingLru<V extends { dispose?: () => void }> {
  private map = new Map<string, V>();
  private readonly capacity: number;

  constructor(capacity = 96) {
    this.capacity = Math.max(2, capacity);
  }

  get size(): number {
    return this.map.size;
  }

  get(key: string): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) {
      const prev = this.map.get(key);
      this.map.delete(key);
      if (prev && prev !== value) {
        prev.dispose?.();
      }
    } else if (this.map.size >= this.capacity) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.map.get(oldestKey);
        this.map.delete(oldestKey);
        oldest?.dispose?.();
      }
    }
    this.map.set(key, value);
  }

  clear(): void {
    for (const v of this.map.values()) {
      v.dispose?.();
    }
    this.map.clear();
  }
}

export const KNOWN_PBR_PREFIXES: Record<string, { hasPuddle: boolean }> = {
  moss_cobble: { hasPuddle: true },
  moss_wall: { hasPuddle: false },
  roof_tiles: { hasPuddle: false },
  ivory_marble: { hasPuddle: false },
  obsidian_slate: { hasPuddle: false },
  dark_wood: { hasPuddle: false },
  weathered_stone: { hasPuddle: false },
  vermilion_lacquer: { hasPuddle: false },
  brushed_antique_gold: { hasPuddle: false },
  cedar_moss_bark: { hasPuddle: false },
  travertine_coral_stone: { hasPuddle: false },
};

export function resolvePublicAssetUrl(relPath: string): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const rawBase = env?.BASE_URL ?? '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}${relPath.replace(/^\/+/, '')}`;
}

export function hydrateCanvasTextureFromUrl(
  tex: THREE.CanvasTexture,
  url: string,
  isDisposed: () => boolean,
  opts?: {
    clear?: boolean;
    fit?: 'stretch' | 'contain';
    composite?: GlobalCompositeOperation;
    alpha?: number;
  },
): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (isDisposed()) return;
    const canvas = tex.image as HTMLCanvasElement | undefined;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    if (opts?.clear) {
      ctx.clearRect(0, 0, w, h);
    }
    if (opts?.composite) {
      ctx.globalCompositeOperation = opts.composite;
    }
    if (opts?.alpha !== undefined) {
      ctx.globalAlpha = opts.alpha;
    }

    if (opts?.fit === 'contain') {
      const iw = Math.max(1, img.naturalWidth || img.width);
      const ih = Math.max(1, img.naturalHeight || img.height);
      const scale = Math.min(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
    } else {
      ctx.drawImage(img, 0, 0, w, h);
    }
    ctx.restore();
    tex.needsUpdate = true;
  };
  img.src = url;
}

export interface PbrTextureSet {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
  ao: THREE.Texture;
  puddle: THREE.Texture;
  emissive?: THREE.Texture;
  dispose: () => void;
}

/** `readBack`: its pixels are read again, so it stays in memory; fetching them from the graphics card is slow. */
function makeCanvas(w: number, h: number, readBack = false): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', readBack ? { willReadFrequently: true } : undefined)!;
  return [c, ctx];
}

function promoteCanvasTo1K(src: HTMLCanvasElement, nearest = false): HTMLCanvasElement {
  if (src.width === 1024 && src.height === 1024) return src;
  const [dst, ctx] = makeCanvas(1024, 1024);
  ctx.imageSmoothingEnabled = !nearest;
  ctx.drawImage(src, 0, 0, 1024, 1024);
  return dst;
}

function configureTex(
  tex: THREE.CanvasTexture,
  repeat = 2,
  isColor = true,
  nearest = false,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
  }
  tex.needsUpdate = true;
  return tex;
}

/** Computes a tile-wrapped Sobel normal map directly from a height canvas for rich micro-relief. */
function buildNormalFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6,
  repeat = 2,
  nearest = false,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d')!;
  const src = hctx.getImageData(0, 0, w, h).data;
  const [nc, nctx] = makeCanvas(w, h);
  const out = nctx.createImageData(w, h);

  // A room builds eight of these before it can open, so: plain arrays, no function call per pixel (150 ms -> 10 ms each).
  const height = new Float32Array(w * h);
  for (let i = 0; i < height.length; i++) height[i] = src[i * 4] / 255;
  const px = out.data;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const above = ((y + h - 1) % h) * w;
    const below = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const l = x === 0 ? w - 1 : x - 1;
      const r = x === w - 1 ? 0 : x + 1;
      const tl = height[above + l];
      const tr = height[above + r];
      const bl = height[below + l];
      const br = height[below + r];
      const nx = (tl + 2 * height[row + l] + bl - (tr + 2 * height[row + r] + br)) * strength;
      const ny = (tl + 2 * height[above + x] + tr - (bl + 2 * height[below + x] + br)) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const idx = (row + x) * 4;
      px[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      px[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      px[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      px[idx + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  return configureTex(new THREE.CanvasTexture(promoteCanvasTo1K(nc, nearest)), repeat, false, nearest);
}

/**
 * Generates crisp 512px->1K multi-octave procedural PBR textures (albedo, height-derived Sobel normal,
 * roughness, cavity AO, wet puddle mask, and optional emissive map) synchronously with zero network overhead.
 */
export function createProceduralPbrSet(prefix: string, repeat = 2): PbrTextureSet {
  const size = 512;
  const [ac, actx] = makeCanvas(size, size);
  const [hc, hctx] = makeCanvas(size, size, true);
  const [rc, rctx] = makeCanvas(size, size);
  const [oc, octx] = makeCanvas(size, size);
  const [pc, pctx] = makeCanvas(size, size);

  const isCyberViolet = prefix.includes('cyber_violet');
  const isCyberBlue = prefix.includes('cyber_blue');
  const isCogforge = prefix.includes('cogforge');
  const isCircuiticus = prefix.includes('circuiticus');
  const isVoxel = prefix.includes('voxel');
  const hasEmissive = isCyberViolet || isCyberBlue || isCogforge || isCircuiticus || isVoxel;
  const [ec, ectx] = makeCanvas(size, size);
  if (hasEmissive) {
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);
  }

  const isMarble = prefix.includes('ivory') || prefix.includes('marble');
  const isObsidian = prefix.includes('obsidian');
  const isWood = prefix.includes('wood');
  const isRoof = prefix.includes('roof');
  const isMoss = prefix.includes('moss') || prefix.includes('cobble');
  const isLacquer = prefix.includes('vermilion') || prefix.includes('lacquer');
  const isGold = prefix.includes('gold') || prefix.includes('bronze');

  actx.fillStyle = isCyberViolet
    ? '#1a1328'
    : isCyberBlue
      ? '#101d2b'
      : isCogforge
        ? '#282220'
        : isCircuiticus
          ? '#151b23'
          : isVoxel
            ? '#747e75'
            : isMarble
              ? '#efe7d9'
              : isObsidian
                ? '#21262e'
                : isLacquer
                  ? '#a41d18'
                  : isGold
                    ? '#b89b6a'
                    : isWood
                      ? '#31221d'
                      : isRoof
                        ? '#3b4340'
                        : isMoss
                          ? '#474f45'
                          : '#c6b69d';
  actx.fillRect(0, 0, size, size);

  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, size, size);

  rctx.fillStyle =
    isCyberViolet || isCyberBlue || isCircuiticus || isMarble || isObsidian || isLacquer
      ? '#424242'
      : isCogforge || isGold
        ? '#585858'
        : isWood
          ? '#787878'
          : '#bababa';
  rctx.fillRect(0, 0, size, size);

  octx.fillStyle = '#ececec';
  octx.fillRect(0, 0, size, size);

  pctx.fillStyle = '#000000';
  pctx.fillRect(0, 0, size, size);

  let seed = 4207;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (isCyberViolet) {
    // Anodized gunmetal tech panels + electric violet & hot-magenta neon conduits
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 128) {
        actx.fillStyle = (x + y) % 128 === 0 ? '#211834' : '#171026';
        actx.fillRect(x + 3, y + 3, 122, 58);
        hctx.fillStyle = '#a8a8a8';
        hctx.fillRect(x + 3, y + 3, 122, 58);
        octx.strokeStyle = '#383838';
        octx.lineWidth = 4;
        octx.strokeRect(x + 2, y + 2, 124, 60);
      }
    }
    actx.strokeStyle = '#a855f7';
    actx.lineWidth = 4;
    ectx.strokeStyle = '#c084fc';
    ectx.lineWidth = 4;
    for (let y = 64; y < size; y += 128) {
      for (const target of [actx, ectx]) {
        target.beginPath();
        target.moveTo(0, y);
        target.lineTo(140, y);
        target.lineTo(172, y + 32);
        target.lineTo(size, y + 32);
        target.stroke();
      }
    }
    actx.strokeStyle = '#f472b6';
    actx.lineWidth = 2.5;
    ectx.strokeStyle = '#f472b6';
    ectx.lineWidth = 2.5;
    for (let x = 32; x < size; x += 256) {
      for (const target of [actx, ectx]) {
        target.beginPath();
        target.moveTo(x, 0);
        target.lineTo(x, size);
        target.stroke();
      }
      for (let y = 32; y < size; y += 128) {
        actx.fillStyle = '#e879f9';
        ectx.fillStyle = '#e879f9';
        actx.beginPath();
        actx.arc(x, y, 5, 0, Math.PI * 2);
        actx.fill();
        ectx.beginPath();
        ectx.arc(x, y, 5, 0, Math.PI * 2);
        ectx.fill();
      }
    }
    pctx.fillStyle = '#9a9a9a';
    pctx.fillRect(0, 0, size, size);
  } else if (isCyberBlue) {
    // Cobalt rain-slick sci-fi armor plating + electric cyan holo-decals & chevrons
    for (let x = 0; x < size; x += 64) {
      actx.fillStyle = (x / 64) % 2 === 0 ? '#112234' : '#0c1826';
      actx.fillRect(x + 2, 0, 60, size);
      hctx.fillStyle = '#acacac';
      hctx.fillRect(x + 3, 2, 58, size - 4);
      octx.strokeStyle = '#363636';
      octx.lineWidth = 3;
      octx.strokeRect(x + 1, 1, 62, size - 2);
    }
    actx.strokeStyle = '#38bdf8';
    ectx.strokeStyle = '#38bdf8';
    actx.lineWidth = 3.5;
    ectx.lineWidth = 3.5;
    for (let y = 48; y < size; y += 128) {
      for (const target of [actx, ectx]) {
        target.beginPath();
        target.moveTo(0, y);
        target.lineTo(192, y);
        target.lineTo(224, y - 24);
        target.lineTo(352, y - 24);
        target.lineTo(384, y);
        target.lineTo(size, y);
        target.stroke();
      }
    }
    for (let y = 96; y < size; y += 128) {
      for (let x = 20; x < size; x += 64) {
        actx.fillStyle = x % 256 === 20 ? '#fb7185' : '#22d3ee';
        ectx.fillStyle = x % 256 === 20 ? '#fb7185' : '#22d3ee';
        actx.fillRect(x, y, 22, 6);
        ectx.fillRect(x, y, 22, 6);
      }
    }
    pctx.fillStyle = '#a6a6a6';
    pctx.fillRect(0, 0, size, size);
  } else if (isCogforge) {
    // Riveted forge-iron hull plates, geometric brass gear teeth, crimson stripes & amber furnace slits
    for (let y = 0; y < size; y += 128) {
      for (let x = 0; x < size; x += 128) {
        actx.fillStyle = (x + y) % 256 === 0 ? '#2f2724' : '#241e1c';
        actx.fillRect(x + 3, y + 3, 122, 122);
        hctx.fillStyle = '#a2a2a2';
        hctx.fillRect(x + 4, y + 4, 120, 120);
        octx.strokeStyle = '#2d2d2d';
        octx.lineWidth = 5;
        octx.strokeRect(x + 2, y + 2, 124, 124);
        for (const [rx, ry] of [
          [x + 12, y + 12],
          [x + 116, y + 12],
          [x + 12, y + 116],
          [x + 116, y + 116],
        ]) {
          actx.fillStyle = '#b88438';
          actx.beginPath();
          actx.arc(rx, ry, 4, 0, Math.PI * 2);
          actx.fill();
          hctx.fillStyle = '#e0e0e0';
          hctx.beginPath();
          hctx.arc(rx, ry, 4, 0, Math.PI * 2);
          hctx.fill();
        }
      }
    }
    // Geometric brass 12-tooth cog medallions (strictly TM-free & secular)
    for (const [cx, cy] of [
      [128, 128],
      [384, 384],
    ]) {
      actx.strokeStyle = '#c89442';
      actx.lineWidth = 10;
      actx.beginPath();
      actx.arc(cx, cy, 46, 0, Math.PI * 2);
      actx.stroke();
      hctx.strokeStyle = '#dedede';
      hctx.lineWidth = 10;
      hctx.beginPath();
      hctx.arc(cx, cy, 46, 0, Math.PI * 2);
      hctx.stroke();
      for (let t = 0; t < 12; t++) {
        const ang = (t / 12) * Math.PI * 2;
        const tx = cx + Math.cos(ang) * 56;
        const ty = cy + Math.sin(ang) * 56;
        actx.fillStyle = '#c89442';
        actx.fillRect(tx - 6, ty - 6, 12, 12);
        hctx.fillStyle = '#ececec';
        hctx.fillRect(tx - 6, ty - 6, 12, 12);
      }
      actx.fillStyle = '#8f1d1d';
      actx.beginPath();
      actx.arc(cx, cy, 24, 0, Math.PI * 2);
      actx.fill();
    }
    actx.fillStyle = '#8f1d1d';
    actx.fillRect(0, 246, size, 20);
    ectx.fillStyle = '#f59e0b';
    for (let x = 24; x < size; x += 64) {
      ectx.fillRect(x, 253, 28, 6);
    }
    pctx.fillStyle = '#404040';
    pctx.fillRect(0, 0, size, size);
  } else if (isCircuiticus) {
    // Signature diagonal carbon-fiber weave + cyan & sacred-gold PCB vector circuit traces
    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const diag = ((x + y) / cell) % 2 === 0;
        actx.fillStyle = diag ? '#1c242e' : '#121820';
        actx.fillRect(x, y, cell - 1, cell - 1);
        hctx.fillStyle = diag ? '#9c9c9c' : '#848484';
        hctx.fillRect(x, y, cell - 1, cell - 1);
      }
    }
    actx.fillStyle = '#0e1319';
    actx.fillRect(96, 96, 320, 320);
    octx.strokeStyle = '#383838';
    octx.lineWidth = 6;
    octx.strokeRect(96, 96, 320, 320);
    // Outer cyan PCB orthogonal + 45-degree bus traces
    for (const target of [actx, ectx]) {
      target.strokeStyle = '#22d3ee';
      target.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const off = 24 + k * 16;
        target.beginPath();
        target.moveTo(off, 0);
        target.lineTo(off, 140);
        target.lineTo(off + 44, 184);
        target.lineTo(off + 44, size);
        target.stroke();
        target.beginPath();
        target.moveTo(size - off, 0);
        target.lineTo(size - off, 328);
        target.lineTo(size - off - 44, 372);
        target.lineTo(size - off - 44, size);
        target.stroke();
      }
      // Inner sacred-gold circuit vector sigil traces
      target.strokeStyle = '#facc15';
      target.lineWidth = 3.5;
      target.beginPath();
      target.arc(256, 256, 78, 0, Math.PI * 2);
      target.moveTo(140, 256);
      target.lineTo(372, 256);
      target.moveTo(256, 140);
      target.lineTo(256, 372);
      target.stroke();
      for (const [vx, vy] of [
        [140, 256],
        [372, 256],
        [256, 140],
        [256, 372],
        [200, 200],
        [312, 312],
      ]) {
        target.fillStyle = '#fde047';
        target.beginPath();
        target.arc(vx, vy, 6, 0, Math.PI * 2);
        target.fill();
      }
    }
    pctx.fillStyle = '#848484';
    pctx.fillRect(0, 0, size, size);
  } else if (isVoxel) {
    // Crisp 32x32 voxel texel grid (2x2 blocks of 16x16px texels) with NearestFilter sampling
    const step = 16;
    const cols = size / step;
    for (let gy = 0; gy < cols; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const bx = gx % 16;
        const by = gy % 16;
        const isMortar = by === 0 || by === 8 || (by < 8 ? bx === 0 : bx === 8);
        const isOre = (gx === 4 && gy === 4) || (gx === 21 && gy === 12) || (gx === 11 && gy === 26);
        const isWarmLantern = gx >= 14 && gx <= 17 && gy >= 14 && gy <= 17;
        const jitter = ((gx * 37 + gy * 17) % 5) * 6;
        let fill = `rgb(${112 + jitter},${122 + jitter},${114 + jitter})`;
        let hFill = `rgb(${155 + jitter},${155 + jitter},${155 + jitter})`;
        if (isMortar) {
          fill = '#4a524c';
          hFill = '#707070';
          octx.fillStyle = '#5a5a5a';
          octx.fillRect(gx * step, gy * step, step, step);
        } else if (isWarmLantern) {
          fill = '#fde047';
          ectx.fillStyle = '#fbbf24';
          ectx.fillRect(gx * step, gy * step, step, step);
        } else if (isOre) {
          fill = '#34d399';
          ectx.fillStyle = '#10b981';
          ectx.fillRect(gx * step, gy * step, step, step);
        }
        actx.fillStyle = fill;
        actx.fillRect(gx * step, gy * step, step, step);
        hctx.fillStyle = hFill;
        hctx.fillRect(gx * step, gy * step, step, step);
      }
    }
    pctx.fillStyle = '#202020';
    pctx.fillRect(0, 0, size, size);
  } else if (isMoss) {
    // Rich weathered stone blocks with mossy mortar + organic rainwater puddle basins
    const rows = 8;
    const cols = 6;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const stagger = (r % 2) * (cw * 0.5);
        const bx = c * cw + stagger + 4;
        const by = r * ch + 4;
        const bw = cw - 8;
        const bh = ch - 8;
        const base = 70 + rand() * 38;
        actx.fillStyle = `rgb(${Math.round(base)},${Math.round(base + 7)},${Math.round(base + 3)})`;
        actx.beginPath();
        actx.roundRect(bx, by, bw, bh, 7);
        actx.fill();

        hctx.fillStyle = `rgb(${158 + Math.round(rand() * 44)},${158 + Math.round(rand() * 44)},${158 + Math.round(rand() * 44)})`;
        hctx.beginPath();
        hctx.roundRect(bx + 2, by + 2, bw - 4, bh - 4, 6);
        hctx.fill();

        // Dark mortar crevices in AO + height
        octx.strokeStyle = '#5a5a5a';
        octx.lineWidth = 6;
        octx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);

        // Speckled stone pores
        for (let k = 0; k < 14; k++) {
          const sx = bx + rand() * bw;
          const sy = by + rand() * bh;
          actx.fillStyle = rand() > 0.5 ? 'rgba(255,255,245,0.08)' : 'rgba(18,22,20,0.16)';
          actx.fillRect(sx, sy, 3 + rand() * 6, 3 + rand() * 5);
        }

        // Moss growth hugging crevices
        if (rand() > 0.35) {
          const mx = bx + (rand() > 0.5 ? 2 : bw - 14);
          const my = by + rand() * (bh - 8);
          const mGrad = actx.createRadialGradient(mx, my, 2, mx, my, 18);
          mGrad.addColorStop(0, 'rgba(62, 118, 52, 0.78)');
          mGrad.addColorStop(1, 'rgba(52, 92, 46, 0)');
          actx.fillStyle = mGrad;
          actx.beginPath();
          actx.arc(mx, my, 18, 0, Math.PI * 2);
          actx.fill();
        }
      }
    }

    // Organic rain puddles across center-forward stone slabs
    const puddles = [
      [168, 172, 98, 68, 0.35],
      [352, 275, 112, 74, -0.25],
      [210, 390, 88, 58, 0.15],
    ];
    for (const [px, py, rx, ry, rot] of puddles) {
      pctx.save();
      pctx.translate(px, py);
      pctx.rotate(rot);
      const pg = pctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.68, '#d4d4d4');
      pg.addColorStop(1, '#000000');
      pctx.fillStyle = pg;
      pctx.scale(1, ry / rx);
      pctx.beginPath();
      pctx.arc(0, 0, rx, 0, Math.PI * 2);
      pctx.fill();
      pctx.restore();

      actx.save();
      actx.translate(px, py);
      actx.rotate(rot);
      actx.scale(1, ry / rx);
      const wet = actx.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx * 1.15);
      wet.addColorStop(0, 'rgba(14, 20, 18, 0.48)');
      wet.addColorStop(1, 'rgba(14, 20, 18, 0)');
      actx.fillStyle = wet;
      actx.beginPath();
      actx.arc(0, 0, rx * 1.15, 0, Math.PI * 2);
      actx.fill();
      actx.restore();
    }
  } else if (isRoof) {
    // Scalloped mossy stone roof tiles
    const rows = 10;
    const cols = 10;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bx = c * cw;
        const by = r * ch;
        const shade = 56 + ((r * 7 + c * 11) % 24);
        const tileG = actx.createLinearGradient(bx, by, bx + cw, by);
        tileG.addColorStop(0, `rgb(${shade - 12},${shade - 10},${shade - 8})`);
        tileG.addColorStop(0.5, `rgb(${shade + 18},${shade + 20},${shade + 18})`);
        tileG.addColorStop(1, `rgb(${shade - 14},${shade - 12},${shade - 10})`);
        actx.fillStyle = tileG;
        actx.fillRect(bx + 1, by + 2, cw - 2, ch - 3);

        const hG = hctx.createLinearGradient(bx, by, bx + cw, by);
        hG.addColorStop(0, '#5a5a5a');
        hG.addColorStop(0.5, '#eaeaea');
        hG.addColorStop(1, '#5a5a5a');
        hctx.fillStyle = hG;
        hctx.fillRect(bx + 1, by + 2, cw - 2, ch - 3);

        if (rand() > 0.55) {
          actx.fillStyle = 'rgba(72, 122, 56, 0.52)';
          actx.beginPath();
          actx.arc(bx + rand() * cw, by + ch - 4, 8 + rand() * 8, 0, Math.PI * 2);
          actx.fill();
        }
      }
    }
  } else if (isMarble) {
    // Cream Carrara veining + subtle golden architectural tile joints
    for (let i = 0; i < 28; i++) {
      actx.strokeStyle = i % 4 === 0 ? 'rgba(202, 174, 118, 0.32)' : 'rgba(154, 142, 126, 0.24)';
      actx.lineWidth = 1 + rand() * 2.4;
      actx.beginPath();
      let vx = rand() * size;
      let vy = rand() * size;
      actx.moveTo(vx, vy);
      for (let s = 0; s < 6; s++) {
        vx += (rand() - 0.35) * 65;
        vy += (rand() - 0.25) * 65;
        actx.lineTo(vx, vy);
      }
      actx.stroke();
    }
    actx.strokeStyle = 'rgba(182, 152, 92, 0.32)';
    actx.lineWidth = 3;
    actx.strokeRect(2, 2, size - 4, size / 2 - 4);
    actx.strokeRect(2, size / 2 + 2, size - 4, size / 2 - 4);
    hctx.strokeStyle = '#404040';
    hctx.lineWidth = 4;
    hctx.strokeRect(2, 2, size - 4, size / 2 - 4);
    pctx.fillStyle = '#525252';
    pctx.fillRect(0, 0, size, size);
  } else if (isObsidian) {
    // Dark honed basalt slabs + shimmering mineral flecks
    for (let i = 0; i < 420; i++) {
      actx.fillStyle = rand() > 0.55 ? 'rgba(160, 195, 220, 0.045)' : 'rgba(0, 0, 0, 0.25)';
      actx.fillRect(rand() * size, rand() * size, 6 + rand() * 26, 2 + rand() * 4);
    }
    hctx.strokeStyle = '#383838';
    hctx.lineWidth = 4;
    for (let y = 0; y < size; y += 128) {
      hctx.beginPath();
      hctx.moveTo(0, y);
      hctx.lineTo(size, y);
      hctx.stroke();
    }
    pctx.fillStyle = '#6c6c6c';
    pctx.fillRect(0, 0, size, size);
  } else if (isWood) {
    for (let y = 0; y < size; y += 2) {
      const n = Math.sin(y * 0.12) * 8 + rand() * 7;
      const r = Math.round(48 + n);
      const g = Math.round(33 + n * 0.7);
      const b = Math.round(28 + n * 0.5);
      actx.fillStyle = `rgb(${r},${g},${b})`;
      actx.fillRect(0, y, size, 2);
      const hv = Math.round(135 + n * 2.5);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(0, y, size, 2);
    }
    for (let x = 128; x < size; x += 128) {
      hctx.fillStyle = '#303030';
      hctx.fillRect(x - 1, 0, 3, size);
      octx.fillStyle = '#505050';
      octx.fillRect(x - 1, 0, 3, size);
    }
  } else {
    // Sunlit limestone / coastal travertine
    for (let i = 0; i < 480; i++) {
      actx.fillStyle = rand() > 0.5 ? 'rgba(255,248,232,0.10)' : 'rgba(92,76,56,0.10)';
      const s = 4 + rand() * 14;
      actx.fillRect(rand() * size, rand() * size, s, s * 0.65);
    }
  }

  const useNearest = isVoxel;
  const albedo = configureTex(new THREE.CanvasTexture(promoteCanvasTo1K(ac, useNearest)), repeat, true, useNearest);
  const normal = buildNormalFromHeightCanvas(hc, isMoss || isRoof || isCogforge ? 2.8 : 1.6, repeat, useNearest);
  const roughness = configureTex(new THREE.CanvasTexture(promoteCanvasTo1K(rc, useNearest)), repeat, false, useNearest);
  const ao = configureTex(new THREE.CanvasTexture(promoteCanvasTo1K(oc, useNearest)), repeat, false, useNearest);
  const puddle = configureTex(new THREE.CanvasTexture(pc), 1, false);
  const emissive = hasEmissive
    ? configureTex(new THREE.CanvasTexture(promoteCanvasTo1K(ec, useNearest)), repeat, true, useNearest)
    : undefined;

  let disposed = false;
  const known = KNOWN_PBR_PREFIXES[prefix];
  if (known) {
    const checkDisposed = () => disposed;
    hydrateCanvasTextureFromUrl(albedo, resolvePublicAssetUrl(`textures/${prefix}_albedo.jpg`), checkDisposed);
    hydrateCanvasTextureFromUrl(normal, resolvePublicAssetUrl(`textures/${prefix}_normal.webp`), checkDisposed);
    hydrateCanvasTextureFromUrl(
      roughness,
      resolvePublicAssetUrl(`textures/${prefix}_roughness.webp`),
      checkDisposed,
    );
    hydrateCanvasTextureFromUrl(ao, resolvePublicAssetUrl(`textures/${prefix}_ao.webp`), checkDisposed);
    if (known.hasPuddle) {
      hydrateCanvasTextureFromUrl(
        puddle,
        resolvePublicAssetUrl(`textures/${prefix}_puddle.webp`),
        checkDisposed,
        { composite: 'lighter', alpha: 0.34 },
      );
    }
  }

  return {
    albedo,
    normal,
    roughness,
    ao,
    puddle,
    emissive,
    dispose: () => {
      disposed = true;
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
      ao.dispose();
      puddle.dispose();
      emissive?.dispose();
    },
  };
}

/** Tileable dual-frequency wave normal map for planar water reflector distortion. */
export function createWaterNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [hc, hctx] = makeCanvas(size, size, true);
  const img = hctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const h =
        0.5 +
        0.22 * Math.sin(u * 3 + Math.cos(v * 2)) +
        0.16 * Math.cos(v * 5 - Math.sin(u * 3)) +
        0.10 * Math.sin((u + v) * 7);
      const val = Math.max(0, Math.min(255, Math.round(h * 255)));
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  hctx.putImageData(img, 0, 0);
  return buildNormalFromHeightCanvas(hc, 2.2, 4);
}

/** Transparent sakura blossom branch overlay texture (instant fallback, hydrated with crisp 512px alpha cutout). */
export function createSakuraBranchTexture(isDisposed: () => boolean = () => false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // Dark gnarled branch arching down from top-left corner
  ctx.save();
  ctx.scale(1, 1.5);
  ctx.strokeStyle = '#2b201e';
  ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-10, 22);
  ctx.bezierCurveTo(130, 38, 260, 122, 468, 172);
  ctx.stroke();

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(150, 58);
  ctx.quadraticCurveTo(220, 130, 290, 210);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(275, 118);
  ctx.quadraticCurveTo(360, 74, 455, 86);
  ctx.stroke();

  let seed = 9182;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const drawBlossom = (bx: number, by: number, rad: number) => {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(rand() * Math.PI * 2);
    for (let p = 0; p < 5; p++) {
      ctx.rotate((Math.PI * 2) / 5);
      const pg = ctx.createRadialGradient(0, rad * 0.55, 1, 0, rad * 0.55, rad * 0.68);
      pg.addColorStop(0, '#fff5f8');
      pg.addColorStop(0.55, '#fbcfe8');
      pg.addColorStop(1, '#f472b6');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(0, rad * 0.62, rad * 0.42, rad * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const anchors = [
    [60, 38], [105, 52], [148, 66], [198, 92], [244, 118], [295, 132],
    [352, 146], [412, 162], [462, 174], [220, 138], [268, 178], [292, 212],
    [364, 88], [416, 86], [456, 94],
  ];
  for (const [ax, ay] of anchors) {
    const count = 4 + Math.floor(rand() * 4);
    for (let k = 0; k < count; k++) {
      drawBlossom(ax + (rand() - 0.5) * 44, ay + (rand() - 0.5) * 34, 8 + rand() * 8);
    }
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  hydrateCanvasTextureFromUrl(tex, resolvePublicAssetUrl('textures/sakura_branch.webp'), isDisposed, {
    clear: true,
    fit: 'contain',
  });
  return tex;
}

/** Transparent forest fern frond cluster texture (instant fallback, hydrated with crisp 512px alpha cutout). */
export function createFernClusterTexture(isDisposed: () => boolean = () => false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  ctx.save();
  ctx.scale(2, 2);
  const fronds = [-0.65, -0.32, 0.0, 0.34, 0.68];
  for (const ang of fronds) {
    ctx.save();
    ctx.translate(128, 242);
    ctx.rotate(ang);
    ctx.strokeStyle = '#3f6212';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(ang * 24, -100, ang * 40, -195);
    ctx.stroke();

    for (let s = 22; s < 185; s += 13) {
      const w = (1 - s / 210) * 28;
      const x = ang * (s * 0.18);
      ctx.fillStyle = s % 26 === 22 ? '#4d7c0f' : '#365314';
      ctx.beginPath();
      ctx.ellipse(x - w * 0.65, -s, w * 0.72, 4.5, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + w * 0.65, -s, w * 0.72, 4.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  hydrateCanvasTextureFromUrl(tex, resolvePublicAssetUrl('textures/fern.webp'), isDisposed, {
    clear: true,
    fit: 'contain',
  });
  return tex;
}

/** Floating courtyard water lily pad + lotus blossom cutout texture. */
export function createLotusPadTexture(isDisposed: () => boolean = () => false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  for (const [px, py, rad] of [
    [185, 225, 92],
    [325, 195, 86],
    [255, 345, 90],
  ]) {
    const g = ctx.createRadialGradient(px - 15, py - 15, 8, px, py, rad);
    g.addColorStop(0, '#4d7c0f');
    g.addColorStop(1, '#1e3a1e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, rad, 0.25, Math.PI * 1.92);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#fbcfe8';
  for (let p = 0; p < 8; p++) {
    ctx.save();
    ctx.translate(298, 255);
    ctx.rotate((p * Math.PI) / 4);
    ctx.beginPath();
    ctx.ellipse(0, 26, 12, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(298, 255, 12, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  hydrateCanvasTextureFromUrl(tex, resolvePublicAssetUrl('textures/lotus_lilypad.webp'), isDisposed, {
    clear: true,
    fit: 'contain',
  });
  return tex;
}

/** Hanging forest moss and trailing ivy drapery cutout texture. */
export function createMossVineTexture(isDisposed: () => boolean = () => false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 6; i++) {
    const sx = 95 + i * 64;
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx, 60);
    ctx.quadraticCurveTo(sx + ((i % 2) * 2 - 1) * 18, 210, sx, 380);
    ctx.stroke();
    ctx.fillStyle = i % 2 === 0 ? '#3f6212' : '#166534';
    for (let y = 76; y < 370; y += 34) {
      ctx.beginPath();
      ctx.ellipse(sx + ((y % 68 === 8 ? 1 : -1) * 12), y, 14, 9, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  hydrateCanvasTextureFromUrl(tex, resolvePublicAssetUrl('textures/moss_vine_cluster.webp'), isDisposed, {
    clear: true,
    fit: 'contain',
  });
  return tex;
}

/** Soft radial ground AO contact shadow decal texture. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(3, 6, 8, 0.56)');
  g.addColorStop(0.5, 'rgba(3, 6, 8, 0.28)');
  g.addColorStop(1.0, 'rgba(3, 6, 8, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const cardImages = new Map<string, HTMLImageElement>();

/** A picture as a round medallion: cropped to its middle, with a soft rim. */
export function buildMedallionCanvas(picture: HTMLImageElement): HTMLCanvasElement {
  const N = 1024;
  const [c, ctx] = makeCanvas(N, N, true);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const k = N / Math.min(picture.naturalWidth, picture.naturalHeight);
  ctx.drawImage(picture, N / 2 - (picture.naturalWidth * k) / 2, N / 2 - (picture.naturalHeight * k) / 2, picture.naturalWidth * k, picture.naturalHeight * k);
  // Token pictures are small (often 250 px): a light unsharp mask gives their edges back after the upscale.
  sharpen(ctx, N, 0.6);
  // Only the very edge darkens, so the picture reads at full strength.
  const rim = ctx.createRadialGradient(N / 2, N / 2, N * 0.44, N / 2, N / 2, N / 2);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(4,8,15,0.55)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, N, N);
  return c;
}

/** Unsharp mask: picture + amount × (picture − its 3×3 blur). */
function sharpen(ctx: CanvasRenderingContext2D, n: number, amount: number): void {
  let img: ImageData;
  try {
    img = ctx.getImageData(0, 0, n, n);
  } catch {
    return; // a picture from another site without CORS: leave it as it is
  }
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const i = (y * n + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += src[i + (dy * n + dx) * 4 + ch];
        out[i + ch] = src[i + ch] + amount * (src[i + ch] - sum / 9);
      }
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

/** The card's picture, shared by every card that shows it. `onReady` runs once it can be drawn (at once if cached). */
export function loadCardImage(uri: string, onReady: (img: HTMLImageElement) => void): void {
  if (typeof Image === 'undefined' || !isLoadableUri(uri)) return;
  let img = cardImages.get(uri);
  if (img?.complete && img.naturalWidth > 0) {
    onReady(img);
    return;
  }
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = uri.startsWith('/') ? resolvePublicAssetUrl(uri) : uri;
    cardImages.set(uri, img);
  }
  const ready = img;
  ready.addEventListener('load', () => onReady(ready), { once: true });
}

const CARD_PX = [576, 672] as const;

export function buildCardArtCanvas(card: NftCardData, artStyle?: NftArtStyle, picture?: HTMLImageElement): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(CARD_PX[0], CARD_PX[1]);
  ctx.scale(CARD_PX[0] / 384, CARD_PX[1] / 448);
  const style = artStyle ?? card.artStyle ?? 'photoreal';

  const palettes: Record<string, [string, string, string]> = {
    common: ['#1e293b', '#475569', '#94a3b8'],
    uncommon: ['#064e3b', '#10b981', '#a7f3d0'],
    rare: ['#0c4a6e', '#38bdf8', '#e0f2fe'],
    epic: ['#3b0764', '#c084fc', '#f3e8ff'],
    legendary: ['#78350f', '#f59e0b', '#fef3c7'],
    sovereign: ['#7f1d1d', '#f87171', '#fee2e2'],
    cosmic: ['#1e1b4b', '#818cf8', '#e0e7ff'],
    mythic: ['#451a03', '#fbbf24', '#fffbeb'],
  };
  const [bg0, mid, hi] = palettes[card.tier] ?? palettes.rare;

  const grad = ctx.createLinearGradient(0, 0, 384, 448);
  grad.addColorStop(0, bg0);
  grad.addColorStop(0.55, '#0b1218');
  grad.addColorStop(1, bg0);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 384, 448);

  let hash = 0;
  for (let i = 0; i < card.id.length; i++) hash = (hash * 31 + card.id.charCodeAt(i)) | 0;
  const motif = Math.abs(hash) % 4;

  ctx.save();
  ctx.translate(192, 198);

  if (picture) {
    // The whole picture stands in its own window; a soft, dark copy of it fills the rest of the card.
    ctx.translate(-192, -198);
    const cover = Math.max(384 / picture.naturalWidth, 448 / picture.naturalHeight) * 1.25;
    ctx.save();
    ctx.filter = 'blur(14px) brightness(0.5)';
    ctx.drawImage(picture, 192 - (picture.naturalWidth * cover) / 2, 224 - (picture.naturalHeight * cover) / 2, picture.naturalWidth * cover, picture.naturalHeight * cover);
    ctx.restore();
    const fit = Math.min(340 / picture.naturalWidth, 324 / picture.naturalHeight);
    const pw = picture.naturalWidth * fit;
    const ph = picture.naturalHeight * fit;
    const [soft, sctx] = makeCanvas(picture.naturalWidth, picture.naturalHeight);
    sctx.drawImage(picture, 0, 0);
    sctx.globalCompositeOperation = 'destination-in';
    for (const [x1, y1] of [[soft.width, 0], [0, soft.height]]) {
      const g = sctx.createLinearGradient(0, 0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.07, '#000');
      g.addColorStop(0.93, '#000');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, soft.width, soft.height);
    }
    ctx.drawImage(soft, 192 - pw / 2, 205 - ph / 2, pw, ph);
  } else if (style === 'pixel') {
    const step = 14;
    for (let py = -7; py <= 7; py++) {
      for (let px = -7; px <= 7; px++) {
        const d = Math.hypot(px, py);
        if (d < 6.4 && ((Math.abs(px) + Math.abs(py) + motif) % 2 === 0 || d < 2.6)) {
          ctx.fillStyle = d < 2.6 ? hi : mid;
          ctx.fillRect(px * step - step / 2, py * step - step / 2, step - 1, step - 1);
        }
      }
    }
  } else if (style === 'anime') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 7;
    ctx.fillStyle = mid;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = i % 2 === 0 ? 115 : 52;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (style === 'illustrated_25d') {
    for (let layer = 4; layer >= 1; layer--) {
      ctx.fillStyle = layer % 2 === 0 ? mid : bg0;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, layer * 28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(42, 0);
    ctx.lineTo(0, 54);
    ctx.lineTo(-42, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 128);
    glow.addColorStop(0, hi);
    glow.addColorStop(0.45, mid);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 128, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hi;
    ctx.lineWidth = 4;
    for (let r = 0; r < 3; r++) {
      ctx.save();
      ctx.rotate(r * 0.55 + motif * 0.3);
      ctx.beginPath();
      ctx.ellipse(0, 0, 96, 44 + r * 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const band = picture ? 372 : 356;
  ctx.fillStyle = 'rgba(8, 14, 16, 0.84)';
  ctx.fillRect(0, band, 384, 448 - band);
  ctx.strokeStyle = mid;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, band);
  ctx.lineTo(384, band);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(card.name.slice(0, 24), 192, picture ? 402 : 394);

  ctx.fillStyle = hi;
  ctx.font = '600 13px ui-monospace, monospace';
  ctx.fillText(picture ? '' : `${card.tier.toUpperCase()}  •  ${style.toUpperCase()}`, 192, 424);

  // Double-hairline collector heirloom perimeter frame, corner diamonds & top edition crest
  ctx.strokeStyle = mid;
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 364, 428);
  ctx.strokeStyle = hi;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, 348, 412);
  ctx.globalAlpha = 1;

  for (const [cx, cy] of [
    [14, 14],
    [370, 14],
    [14, 434],
    [370, 434],
  ]) {
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx - 5, cy);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(8, 14, 16, 0.86)';
  ctx.fillRect(104, 14, 176, 24);
  ctx.strokeStyle = hi;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(104, 14, 176, 24);
  ctx.fillStyle = hi;
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillText(`EDITION • ${card.tier.toUpperCase()}`, 192, 30);

  return c;
}

export function buildCardBackCanvas(card: NftCardData): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(384, 448);
  ctx.fillStyle = '#0c1317';
  ctx.fillRect(0, 0, 384, 448);

  ctx.strokeStyle = '#c9a24a';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 348, 412);
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, 328, 392);

  ctx.save();
  ctx.translate(192, 118);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#fef3c7';
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(card.name.slice(0, 24), 192, 198);

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.fillText(`${card.tier.toUpperCase()} • ${card.foil.toUpperCase()}`, 192, 224);

  const lore = (card.lore ?? 'Kept in reverence inside the sanctuary archive.').slice(0, 240);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'italic 16px Georgia, serif';
  const words = lore.split(/\s+/);
  let line = '';
  let y = 268;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 296) {
      ctx.fillText(line, 192, y);
      line = w;
      y += 24;
      if (y > 370) break;
    } else {
      line = test;
    }
  }
  if (line && y <= 370) ctx.fillText(line, 192, y);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillText(card.ownerHandle ?? '@SanctuaryCollector', 192, 404);
  return c;
}
