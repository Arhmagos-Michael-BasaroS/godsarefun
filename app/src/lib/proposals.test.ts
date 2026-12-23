import { afterEach, describe, expect, it, vi } from 'vitest';
import { proposalNote, sendProposal, type OutgoingProposal, type ProposalResult } from './proposals';

const proposal: OutgoingProposal = { mode: 'memorial', title: 'The old lighthouse', summary: 'It fell in the storm after a century.', sources: ['https://a.example/1', 'https://b.example/1'], wallet: null, symbol: 'dove' };
const answer = (status: number, body: unknown) => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());

describe('sending a proposal', () => {
  it('sends everything the form holds', async () => {
    const f = answer(201, { received: true, first: true });
    expect(await sendProposal(proposal)).toBe('first');
    expect(f.mock.calls[0][0]).toMatch(/\/api\/memorials\/proposals$/);
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual(proposal);
  });

  it.each<[number, unknown, ProposalResult]>([
    [201, { received: true, first: false }, 'later'],
    [429, { received: false, error: 'enough_for_today' }, 'enough'],
    [429, { error: 'rate_limited' }, 'unavailable'],
    [400, { error: 'invalid_proposal' }, 'refused'],
    [413, { error: 'too_large' }, 'refused'],
    [503, { received: false, error: 'queue_full' }, 'full'],
    [200, { ok: true, items: [] }, 'unavailable'], // an older Worker answers the public list
  ])('reads %i %j as "%s"', async (status, body, result) => {
    answer(status, body);
    expect(await sendProposal(proposal)).toBe(result);
  });

  it('never says it was sent when it was not', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await sendProposal(proposal)).toBe('unavailable');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 201 })));
    expect(await sendProposal(proposal)).toBe('unavailable');
    for (const r of ['enough', 'full', 'refused', 'unavailable'] as const) expect(proposalNote(r, 'memorial')).toMatch(/^It was not sent/);
    for (const r of ['first', 'later'] as const) expect(proposalNote(r, 'memorial')).toMatch(/^It reached Us/);
  });
});
