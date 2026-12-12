import { describe, expect, it, vi } from 'vitest';
import {
  DisposingLru,
  KNOWN_PBR_PREFIXES,
  isLoadableUri,
  resolvePublicAssetUrl,
  safeAspect,
} from './pbrTextures';

describe('pbrTextures safety helpers', () => {
  it('whitelists safe image URIs and rejects script/file schemes', () => {
    expect(isLoadableUri('https://example.com/icon.png')).toBe(true);
    expect(isLoadableUri('/textures/moss.png')).toBe(true);
    expect(isLoadableUri('data:image/png;base64,AAA')).toBe(true);
    expect(isLoadableUri('blob:http://127.0.0.1:5185/123')).toBe(true);

    expect(isLoadableUri('javascript:alert(1)')).toBe(false);
    expect(isLoadableUri('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isLoadableUri('file:///etc/passwd')).toBe(false);
    expect(isLoadableUri('')).toBe(false);
  });

  it('guards against zero or infinite image dimensions', () => {
    expect(safeAspect(512, 1024)).toBeCloseTo(0.5);
    expect(safeAspect(512, 0)).toBe(0.65);
    expect(safeAspect(0, 512)).toBe(0.65);
    expect(safeAspect(Number.NaN, 100)).toBe(0.65);
  });

  it('disposes evicted entries in DisposingLru', () => {
    const d1 = vi.fn();
    const d2 = vi.fn();
    const d3 = vi.fn();
    const lru = new DisposingLru<{ dispose: () => void }>(2);

    lru.set('a', { dispose: d1 });
    lru.set('b', { dispose: d2 });
    expect(lru.get('a')).toBeDefined(); // refresh 'a', making 'b' oldest
    lru.set('c', { dispose: d3 });

    expect(d2).toHaveBeenCalledTimes(1);
    expect(d1).not.toHaveBeenCalled();
    lru.clear();
    expect(d1).toHaveBeenCalledTimes(1);
    expect(d3).toHaveBeenCalledTimes(1);
  });

  it('registers all 11 processed PBR texture prefixes and resolves asset URLs cleanly', () => {
    expect(Object.keys(KNOWN_PBR_PREFIXES)).toHaveLength(11);
    expect(KNOWN_PBR_PREFIXES.moss_cobble.hasPuddle).toBe(true);
    expect(KNOWN_PBR_PREFIXES.moss_wall.hasPuddle).toBe(false);
    expect(KNOWN_PBR_PREFIXES.vermilion_lacquer.hasPuddle).toBe(false);
    expect(KNOWN_PBR_PREFIXES.brushed_antique_gold.hasPuddle).toBe(false);
    expect(KNOWN_PBR_PREFIXES.cedar_moss_bark.hasPuddle).toBe(false);
    expect(KNOWN_PBR_PREFIXES.travertine_coral_stone.hasPuddle).toBe(false);
    expect(resolvePublicAssetUrl('/textures/moss_cobble_albedo.jpg')).toMatch(/\/textures\/moss_cobble_albedo\.jpg$/);
  });
});
