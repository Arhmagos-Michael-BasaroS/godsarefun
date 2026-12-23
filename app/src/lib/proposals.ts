// Sending a proposal for a Moment or a memorial to us (the Worker keeps the queue: worker/src/proposals.ts).

import { API_BASE_URL } from '../config/solana';
import type { MomentMode } from './moments';

export interface OutgoingProposal {
  mode: MomentMode;
  title: string;
  summary: string;
  sources: string[];
  /** The connected wallet, or null: only so that we know whom to thank for being first. */
  wallet: string | null;
  /** The sign wished for a memorial (an id from memorialSymbols.ts), or null: then it keeps the flame. */
  symbol: string | null;
}

export type ProposalResult = 'first' | 'later' | 'enough' | 'full' | 'refused' | 'unavailable';

export async function sendProposal(p: OutgoingProposal): Promise<ProposalResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/memorials/proposals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    });
    const body = (await res.json()) as { received?: unknown; first?: unknown; error?: unknown };
    if (res.status === 201 && body.received === true) return body.first === true ? 'first' : 'later';
    if (body.error === 'enough_for_today') return 'enough';
    if (body.error === 'queue_full') return 'full';
    return res.status === 400 || res.status === 413 ? 'refused' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** What the visitor reads after sending. Only the first two mean that it reached us. */
export function proposalNote(result: ProposalResult, mode: MomentMode): string {
  const next = mode === 'memorial' ? ' A person reads both articles before a memorial opens.' : ' A person reads it before anything opens.';
  switch (result) {
    case 'first':
      return `It reached Us. You are the first to send this.${next}`;
    case 'later':
      return `It reached Us. Someone sent one of these articles before You.${next}`;
    case 'enough':
      return 'It was not sent: this network has sent enough proposals for today. Please try again tomorrow.';
    case 'full':
      return 'It was not sent: We received too many proposals today. Your text is still here, so please try again tomorrow.';
    case 'refused':
      return 'It was not sent: please check the title, the story and the links.';
    default:
      return 'It was not sent: We could not be reached. Your text is still here, so please try again.';
  }
}
