import { Keypair } from '@solana/web3.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DecodedMemorial, DecodedMemorialReceipt, MemorialOnChain } from '../lib/memorialClient';
import { MemoryRouter } from 'react-router-dom';
import { MemorialOfferingsView, type MemorialOfferingsViewProps } from './MemorialOfferings';

const key = () => Keypair.generate().publicKey;
const [wallet, keeper, address, asset] = Array.from({ length: 4 }, key);
const NOW = 1_798_000_000n; // 22 Dec 2026
const memorial = { address, voided: false, salesOpen: true, keeper: null, keeperDue: 0n, offeringsHeld: 77n, offeringsReleased: 55n } as DecodedMemorial;
const goods = { candle: { usdCents: 100n, name: 'Memorial Candle', uri: '' }, incense: { usdCents: 300n, name: 'Memorial Incense', uri: '' } };
const cost = { network: 2_866_875n, comesBack: 664_350n, keptOnReturn: 1_852_175n };
const receipt = { memorial: address, asset, buyer: wallet, kind: 'Incense', lamports: 20_000_000n, paidAt: NOW - 60n, releaseFrom: NOW + 7n * 86_400n } as DecodedMemorialReceipt;

const show = (over: Partial<MemorialOfferingsViewProps> = {}, state: Partial<DecodedMemorial> = {}) => {
  const props: MemorialOfferingsViewProps = {
    page: { goods, memorial: { ...memorial, ...state }, chainSeconds: NOW } as MemorialOnChain,
    inMemoryOf: 'Punch', costs: { Candle: cost, Incense: cost }, usdPerSol: 57.72, wallet, receipts: [],
    agreed: false, busy: null, note: null, done: null,
    onAgree: () => {}, onConnect: () => {}, onOffer: () => {}, onTakeBack: () => {}, onCollect: () => {}, onReadAgain: () => {},
    ...over,
  };
  return renderToStaticMarkup(<MemoryRouter><MemorialOfferingsView {...props} /></MemoryRouter>);
};
/** The words a visitor reads, and the buttons with whether each can be pressed. */
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replace(/\s+/g, ' ').replaceAll(' ,', ',');
const buttons = (html: string) => [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, inner]) => [words(inner).trim(), !/ disabled=/.test(attrs)]);

describe('Paid offerings at a memorial', () => {
  it('can be bought only after the box is ticked, with the whole cost and the rules in view', () => {
    const html = show();
    expect(buttons(html)).toEqual([['Get it for $1.00', false], ['Get it for $3.00', false]]);
    expect(buttons(show({ agreed: true }))).toEqual([['Get it for $1.00', true], ['Get it for $3.00', true]]);
    for (const said of ['Memorial Candle', '$1.00, about 0.0174 test SOL, plus about 0.0029 test SOL in network costs.', "This is final and can't be returned.", "It isn't a donation.", "If We close this memorial before that, You can take Your payment back. If You do, the keepsake is burned, and the network keeps about 0.0019 test SOL.", "I want it now. I understand that I can't return, sell, pass on or remove it, and that godsare.fun can change its name and picture."]) {
      expect(words(html)).toContain(said);
    }
  });

  it('says that the giver receives the NFT, and what We can change on it, before anyone pays', () => {
    for (const html of [show(), show({ wallet: null }), show({ receipts: [receipt] })]) {
      expect(words(html)).toContain("You then receive a keepsake in memory of Punch for Your own Altar: an NFT in Your wallet. You can't sell it, pass it on or remove it. We can change or take away the name and picture it shows, for example when somebody has the right to ask for that; the NFT itself then stays in Your wallet.");
      expect(words(html)).not.toMatch(/doesn't go into Your wallet|stays here/);
    }
    const mine = show({ receipts: [receipt] });
    expect(mine).toContain(asset.toBase58()); // the way to see it on the chain
    expect(words(mine)).toMatch(/Once a payment has gone out, it leaves this list\. Your keepsake stays on Your Altar\./);
  });

  it('shows the way to the Altar right after an offering, and not after a refund', () => {
    const altar = `href="/a/${wallet.toBase58()}"`;
    expect(show({ done: { text: 'Thank You. Your keepsake in memory of Punch is now on Your Altar.', signature: 'x', onAltar: true } })).toContain(altar);
    expect(show({ done: { text: 'Your payment is back in Your wallet.', signature: 'x' } })).not.toContain(altar);
  });

  it('sells nothing while the network costs are unknown, and says why', () => {
    const html = show({ costs: null, agreed: true });
    expect(buttons(html)).toEqual([['Try again', true]]);
    expect(words(html)).toMatch(/costs couldn't be read/);
  });

  it('asks for a wallet first, and shows the cost before that', () => {
    const html = show({ wallet: null });
    expect(buttons(html)).toEqual([['Connect a devnet wallet', true]]);
    expect(words(html)).toContain('$3.00, about 0.0520 test SOL');
    expect(html).not.toContain('type="checkbox"');
  });

  it('locks every button while one payment is on its way', () => {
    expect(buttons(show({ agreed: true, busy: 'Candle' }))).toEqual([['Confirming on devnet…', false], ['Get it for $3.00', false]]);
  });

  it('sells nothing at a closed or a paused memorial', () => {
    for (const state of [{ voided: true, salesOpen: false }, { voided: true }, { salesOpen: false }]) {
      const html = show({ agreed: true }, state);
      expect(html).not.toContain('Get it for');
      expect(html).not.toContain('type="checkbox"');
    }
    expect(words(show({}, { voided: true }))).toMatch(/This memorial is closed.*The keepsake is burned then\. If Your payment had already gone out, Your keepsake stays with You\./);
    expect(words(show({}, { salesOpen: false }))).toMatch(/paused/);
    expect(buttons(show({ wallet: null }, { voided: true }))).toEqual([['Connect a devnet wallet', true]]); // a way to the payment
  });

  it('tells a buyer what happens to the payment: it waits, it goes out, or it can be taken back', () => {
    expect(words(show({ receipts: [receipt] }))).toMatch(/Memorial Incense, about 0\.0200 test SOL\. The payment waits until Dec \d+, 2026/);
    const due = show({ receipts: [{ ...receipt, releaseFrom: NOW }] });
    expect(words(due)).toMatch(/waiting time is over/);
    expect(due).not.toContain('Take my payment back');
    expect(buttons(show({ receipts: [receipt] }, { voided: true }))).toEqual([['Take my payment back', true]]);
  });

  it('never says "nothing" when it could not look', () => {
    expect(words(show({ receipts: 'failed' }))).toMatch(/Your offerings here couldn't be read/);
    expect(words(show({ receipts: [] }))).not.toMatch(/couldn't be read/);
  });

  it("offers the keeper's share to the keeper alone, and only when there is one", () => {
    const booked = { keeper, keeperDue: 9_599_999n };
    expect(words(show({ wallet: keeper }, booked))).toContain('about 0.0095 test SOL'); // rounded down: never more than there is
    expect(buttons(show({ wallet: keeper }, booked)).map(([name]) => name)).toContain('Collect it');
    expect(show({}, booked)).not.toContain('Collect it');
    expect(show({ wallet: keeper }, { keeper, keeperDue: 0n })).not.toContain('Collect it');
  });

  it('shows no second count beside the shared candle count', () => {
    expect(words(show({ receipts: [receipt] }))).not.toMatch(/\b(77|55)\b/);
  });
});
