import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class GlbBufferCache {
  private readonly maxEntries: number;
  private entries = new Map<string, ArrayBuffer>();

  constructor(maxEntries = 24) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get size(): number {
    return this.entries.size;
  }

  has(uri: string): boolean {
    return this.entries.has(uri);
  }

  get(uri: string): ArrayBuffer | undefined {
    const buf = this.entries.get(uri);
    if (!buf) return undefined;
    // Refresh recency for LRU ordering
    this.entries.delete(uri);
    this.entries.set(uri, buf);
    return buf;
  }

  set(uri: string, buf: ArrayBuffer): void {
    if (this.entries.has(uri)) {
      this.entries.delete(uri);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(uri, buf);
  }

  clear(): void {
    this.entries.clear();
  }
}

export const sharedGlbCache = new GlbBufferCache(48);
const inFlightFetches = new Map<string, Promise<ArrayBuffer>>();

function isEphemeralUri(uri: string): boolean {
  return uri.startsWith('blob:') || uri.startsWith('data:');
}

/**
 * Fetch and LRU-cache immutable `.glb` binary buffers across space/style switches.
 * Always hands back a fresh `.slice(0)` copy so glTF parsing cannot detach cached memory.
 */
export async function fetchGlbBufferCached(
  uri: string,
  fetcher: typeof fetch = fetch,
  cache: GlbBufferCache = sharedGlbCache,
): Promise<ArrayBuffer> {
  if (isEphemeralUri(uri)) {
    const res = await fetcher(uri);
    if (!res.ok) {
      throw new Error(`Failed to fetch GLB ${uri}: ${res.status}`);
    }
    return res.arrayBuffer();
  }

  const cached = cache.get(uri);
  if (cached) {
    return cached.slice(0);
  }

  let pending = inFlightFetches.get(uri);
  if (!pending) {
    pending = (async () => {
      const res = await fetcher(uri);
      if (!res.ok) {
        throw new Error(`Failed to fetch GLB ${uri}: ${res.status}`);
      }
      const buf = await res.arrayBuffer();
      cache.set(uri, buf);
      return buf;
    })().finally(() => {
      inFlightFetches.delete(uri);
    });
    inFlightFetches.set(uri, pending);
  }

  const raw = await pending;
  return raw.slice(0);
}

/** Hears of every model that is asked for: a room counts them to know when all of it is here. */
export const glbWatchers = new Set<(load: Promise<unknown>) => void>();

/** Load and parse a glTF/GLB asset using the shared ArrayBuffer LRU cache when possible. */
export function loadGlbSceneCached(uri: string, loader: GLTFLoader, fetcher: typeof fetch = fetch, cache: GlbBufferCache = sharedGlbCache): Promise<GLTF> {
  const load = loadAndParse(uri, loader, fetcher, cache);
  for (const hear of glbWatchers) hear(load);
  return load;
}

async function loadAndParse(
  uri: string,
  loader: GLTFLoader,
  fetcher: typeof fetch,
  cache: GlbBufferCache,
): Promise<GLTF> {
  if (isEphemeralUri(uri)) {
    return loader.loadAsync(uri);
  }
  const buf = await fetchGlbBufferCached(uri, fetcher, cache);
  return loader.parseAsync(buf, '');
}
