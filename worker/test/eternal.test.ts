import { describe, expect, it } from 'vitest';
import worker, { type Env } from '../src/index';

const MOCK_ENV = {
  CG_CACHE: {} as KVNamespace,
} as Env;

async function callEndpoint(path: string, method = 'GET') {
  const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };
  const res = await worker.fetch(
    new Request(`https://worker.test${path}`, { method }) as never,
    MOCK_ENV,
    ctx as unknown as ExecutionContext
  );
  return { res, body: await res.json() as Record<string, unknown> };
}

describe('Eternal Day 3 Worker endpoints', () => {
  it('GET /api/memorials/proposals exposes Wave-1 Moments and Quiet Memorial v1.15 policy', async () => {
    const { res, body } = await callEndpoint('/api/memorials/proposals');
    expect(res.status).toBe(200);
    expect(body.version).toBe('v1.15');
    expect(body.quietModePolicy).toEqual({
      version: 'v1.15',
      grace: false,
      curve: false,
      rank: false,
      flex: false,
      minDistinctSources: 2,
    });
    const items = body.items as Array<{ slug: string; mode: string; sources: string[] }>;
    expect(items.length).toBe(5);
    const punch = items.find((i) => i.slug === 'punch-vigil');
    expect(punch?.mode).toBe('memorial');
    expect(punch?.sources.length).toBeGreaterThanOrEqual(2);
    for (const url of punch!.sources) expect(new URL(url).pathname.length).toBeGreaterThan(20);
  });

  it('GET /api/omens/welcome reports Quiet List exclusion and Omen-first guidance', async () => {
    const { res, body } = await callEndpoint('/api/omens/welcome');
    expect(res.status).toBe(200);
    expect(body.version).toBe('v1.15');
    expect(body.quietListSymbols).toContain('PUNCH');
    expect(String(body.welcomeGuidance)).toContain('Omens');
  });

  it('rejects POST on read-only Eternal endpoints with 405 Method Not Allowed', async () => {
    const { res } = await callEndpoint('/api/memorials/proposals', 'POST');
    expect(res.status).toBe(405);
  });
});
