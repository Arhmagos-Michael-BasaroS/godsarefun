import { describe, expect, it, vi } from 'vitest';
import { GlbBufferCache, fetchGlbBufferCached } from './glbCache';

function makeBuf(byteLen: number, marker: number): ArrayBuffer {
  const buf = new ArrayBuffer(byteLen);
  new Uint8Array(buf)[0] = marker;
  return buf;
}

describe('glbCache ArrayBuffer LRU', () => {
  it('caches repeated fetches and returns safe non-aliasing ArrayBuffer slices', async () => {
    const cache = new GlbBufferCache(4);
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => makeBuf(64, 0x77),
    })) as unknown as typeof fetch;

    const a = await fetchGlbBufferCached('/models/s1_shrine_shell.glb', fetcher, cache);
    const b = await fetchGlbBufferCached('/models/s1_shrine_shell.glb', fetcher, cache);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(1);
    expect(a.byteLength).toBe(64);
    expect(b.byteLength).toBe(64);
    // Mutating returned slice must not mutate the cached copy
    new Uint8Array(a)[0] = 0x11;
    expect(new Uint8Array(b)[0]).toBe(0x77);
  });

  it('evicts oldest entry when exceeding maxEntries', () => {
    const cache = new GlbBufferCache(2);
    cache.set('/models/a.glb', makeBuf(8, 1));
    cache.set('/models/b.glb', makeBuf(8, 2));
    // Touch a.glb to make b.glb oldest
    expect(cache.get('/models/a.glb')?.byteLength).toBe(8);
    cache.set('/models/c.glb', makeBuf(8, 3));

    expect(cache.has('/models/a.glb')).toBe(true);
    expect(cache.has('/models/b.glb')).toBe(false);
    expect(cache.has('/models/c.glb')).toBe(true);
  });

  it('bypasses cache cleanly for blob: URLs', async () => {
    const cache = new GlbBufferCache(4);
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => makeBuf(32, 0x42),
    })) as unknown as typeof fetch;

    await fetchGlbBufferCached('blob:https://local/temp-1', fetcher, cache);
    expect(cache.size).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
