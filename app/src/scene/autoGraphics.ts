import { graphicsCardName } from './graphicsCard';
import type { QualityTier } from './types';

/** What we can learn about a visitor's machine without asking. */
export interface MachineSpecs {
  gpu: string;
  mobile: boolean;
  cores: number;
  /** Gigabytes, as rounded by the browser; 0 when it does not say. */
  memory: number;
}

export interface GraphicsLevel {
  label: string;
  quality: QualityTier;
  renderScale: number;
}

/** From the lightest to the richest. */
export const GRAPHICS_LEVELS: readonly GraphicsLevel[] = [
  { label: 'Saver', quality: 'lite', renderScale: 0.7 },
  { label: 'Lite', quality: 'lite', renderScale: 1 },
  { label: 'Medium', quality: 'balanced', renderScale: 1 },
  { label: 'Ultra', quality: 'ultra', renderScale: 1 },
];
const SAVER = 0;
const LITE = 1;
const MEDIUM = 2;
const ULTRA = 3;

export type GpuClass = 'software' | 'weak' | 'strong' | 'unknown';

/** Reads a graphics card's name, such as "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti Direct3D11 …)". */
export function classifyGpu(name: string): GpuClass {
  const n = name.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(n)) return 'software';
  if (/\brtx\b|radeon (rx|pro w)\s?[5-9]\d{3}|\brx\s?[5-9]\d{3}|gtx\s?(1070|1080|16[5-8]0)|\barc\b.*\b[ab][5-7]\d0|apple m\d+ (pro|max|ultra)/.test(n)) return 'strong';
  if (/intel|mali|adreno|powervr|videocore|apple a\d+|geforce (mx|gt)\s?\d|radeon(\(tm\))?( (r\d|hd|vega|\d{3}m?))?\s?(graphics|series)?/.test(n) && !/radeon (rx|pro)/.test(n)) return 'weak';
  return 'unknown';
}

/** Everyone starts at Medium, unless the machine is plainly too small for it. */
export function startLevel(m: MachineSpecs): number {
  const gpu = classifyGpu(m.gpu);
  if (gpu === 'software') return SAVER;
  if (gpu === 'weak' || m.mobile || m.cores <= 2 || (m.memory > 0 && m.memory <= 2)) return LITE;
  return MEDIUM;
}

export function highestLevel(m: MachineSpecs): number {
  const gpu = classifyGpu(m.gpu);
  if (gpu === 'software') return LITE;
  return gpu === 'strong' && !m.mobile ? ULTRA : MEDIUM;
}

const SETTLE_SEC = 5;
const WINDOW_SEC = 3;
const GOOD_FPS = 52;
const GOOD_WINDOWS = 3;
/** A stumble may be bad luck (a busy moment): a level is given up for good only the second time. */
const STRIKES = 2;
const HELPED = 1.12;

/**
 * Watches the real frame rate and finds the richest graphics the machine can hold.
 * It steps down at once, gives a level one second chance, and steps up only when the scene changes anyway:
 * a new level rebuilds the shaders, and nobody should see the picture freeze for that.
 */
export class AutoGraphics {
  level: number;
  private ceiling: number;
  private settleUntil = -1;
  private started = -1;
  private samples: number[] = [];
  private good = 0;
  private dropped: { from: number; fps: number } | null = null;
  private locked = false;
  private pending = false;
  private hitches = 0;
  private readonly strikes = [0, 0, 0, 0];

  constructor(specs: MachineSpecs) {
    this.ceiling = highestLevel(specs);
    this.level = Math.min(startLevel(specs), this.ceiling);
  }

  get current(): GraphicsLevel {
    return GRAPHICS_LEVELS[this.level];
  }

  /** Loading something new is always slow for a moment: look away. */
  settle(nowSec: number): void {
    this.settleUntil = nowSec + SETTLE_SEC;
    this.samples = [];
    this.started = -1;
  }

  /** Call when the visitor opens another space or style; true when it was the moment to step up. */
  sceneChanged(nowSec: number): boolean {
    this.settle(nowSec);
    if (!this.pending || this.level >= this.ceiling) return false;
    this.pending = false;
    return this.go(this.level + 1, nowSec);
  }

  /** Feed the fps meter; true when the level has changed. */
  feed(fps: number, nowSec: number): boolean {
    if (this.settleUntil < 0) this.settle(nowSec);
    if (this.locked || nowSec < this.settleUntil) return false;
    if (fps < 4 && this.hitches < 3) {
      // One long freeze says nothing about speed; three in a row do.
      this.hitches++;
      this.settle(nowSec);
      return false;
    }
    if (fps >= 4) this.hitches = 0;
    if (this.started < 0) this.started = nowSec;
    this.samples.push(fps);
    if (nowSec - this.started < WINDOW_SEC || this.samples.length < 4) return false;

    const median = [...this.samples].sort((a, b) => a - b)[this.samples.length >> 1];
    this.samples = [];
    this.started = -1;

    const d = this.dropped;
    this.dropped = null;
    if (d && d.fps >= 24 && median < d.fps * HELPED) {
      // Lighter graphics changed nothing: the screen itself is capped (a 30 Hz mode, a battery saver). Give the beauty back.
      this.locked = true;
      return this.go(d.from, nowSec);
    }
    const tooSlow = median < (this.level === ULTRA ? 45 : 30);
    if (tooSlow && this.level > SAVER) {
      this.good = 0;
      this.pending = false;
      if (++this.strikes[this.level] >= STRIKES || median < 12) this.ceiling = this.level - 1;
      this.dropped = { from: this.level, fps: median };
      return this.go(median < 12 ? Math.max(SAVER, this.level - 2) : this.level - 1, nowSec);
    }
    this.good = median >= GOOD_FPS ? this.good + 1 : 0;
    const wait = this.strikes[this.level + 1] ? GOOD_WINDOWS * 2 : GOOD_WINDOWS;
    if (this.good >= wait && this.level < this.ceiling) {
      this.good = 0;
      this.pending = true;
    }
    return false;
  }

  private go(level: number, nowSec: number): boolean {
    const changed = level !== this.level;
    this.level = level;
    this.settle(nowSec);
    return changed;
  }
}

/** What this page has already learnt about the machine; one question for the whole visit. */
let asked: Promise<MachineSpecs> | undefined;

/**
 * Asks the browser about the machine. Any answer may be missing.
 * The graphics card is asked in a worker: on Windows its answer takes over a second, and asked here the page would stand still.
 */
export function askMachine(): Promise<MachineSpecs> {
  asked ??= graphicsCardFromWorker()
    .catch(() => graphicsCardName(document.createElement('canvas')))
    .catch(() => '') // a browser that hides its graphics card is simply "unknown"
    .then((gpu) => {
      const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
      return {
        gpu: gpu ?? '',
        mobile: nav.userAgentData?.mobile ?? /android|iphone|ipad|mobile/i.test(nav.userAgent),
        cores: nav.hardwareConcurrency || 4,
        memory: nav.deviceMemory ?? 0,
      };
    });
  return asked;
}

function graphicsCardFromWorker(patienceMs = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./graphicsCard.worker.ts', import.meta.url), { type: 'module' });
    const end = (say: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      say();
    };
    // No answer for so long: better a room for an unknown machine than a page that waits.
    const timer = setTimeout(() => end(() => resolve('')), patienceMs);
    worker.onmessage = (e: MessageEvent<string | null>) => end(() => (e.data === null ? reject(new Error('not here')) : resolve(e.data)));
    worker.onerror = () => end(() => reject(new Error('no worker')));
  });
}
