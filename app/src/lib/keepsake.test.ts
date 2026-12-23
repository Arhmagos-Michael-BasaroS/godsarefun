import { existsSync, readFileSync } from 'node:fs';
import { Keypair, PublicKey } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { MEMORIALS } from '../config/shrine';
import { computeAltarPowerSummary } from './arena';
import { deriveMemorialPda, keepsakeLink, keepsakeText } from './keepsake';

const punch = new PublicKey(MEMORIALS['punch-vigil'].id);
const nft = (...tail: Uint8Array[]) => new Uint8Array(Buffer.concat([Buffer.from([1]), Keypair.generate().publicKey.toBuffer(), Buffer.alloc(60, 7), ...tail]));

describe('A keepsake from a memorial', () => {
  it('is known by the PERMANENT freeze that its memorial holds, which Core gives only at the mint', () => {
    // One record in Core's list of rights: the kind of right, the kind of holder (3 = an address), the holder.
    const own = nft(Buffer.from([5, 3]), deriveMemorialPda(punch).toBuffer(), Buffer.from([0]));
    expect(keepsakeText(own)).toBe('In memory of Punch. Given at the memorial on godsare.fun. It stays with the giver.');
    // The owner of any relic can add a REMOVABLE freeze (kind 1) and name the memorial as its holder (Thoth, 23 Dec, tried
    // with the real Core program). Nobody gave anything then, so it must not say so.
    expect(keepsakeText(nft(Buffer.from([1, 3]), deriveMemorialPda(punch).toBuffer(), Buffer.from([0])))).toBeNull();
    expect(keepsakeText(nft(deriveMemorialPda(punch).toBuffer()))).toBeNull();
    // Anybody can copy a link or a name into a listing of their own: that makes no keepsake either.
    expect(keepsakeText(nft(Buffer.from(`https://godsare.fun/relics/memorial/${'0'.repeat(16)}/candle.json`)))).toBeNull();
    expect(keepsakeText(nft(Buffer.from([5, 3]), deriveMemorialPda(Keypair.generate().publicKey).toBuffer()))).toBeNull();
  });

  it('never adds to the Power of an Altar', () => {
    const relic = { id: 'a', name: 'Relic', slot: 'relic', tierValue: 50 } as const;
    const kept = { id: 'b', name: 'Memorial Candle', slot: 'candle', tierValue: 50, keepsake: 'In memory of Punch.' } as const;
    expect(computeAltarPowerSummary([relic, kept, kept])).toEqual(computeAltarPowerSummary([relic]));
    expect(computeAltarPowerSummary([kept])).toEqual(computeAltarPowerSummary([]));
  });

  it('has its own files behind a link that names nobody', () => {
    for (const { id, inMemoryOf } of Object.values(MEMORIALS)) {
      for (const kind of ['candle', 'incense']) {
        const link = keepsakeLink(`https://godsare.fun/relics/memorial/{id}/${kind}.json`, new PublicKey(id));
        expect(link).toMatch(/\/relics\/memorial\/[0-9a-f]{16}\//);
        expect(link.toLowerCase()).not.toContain(inMemoryOf.toLowerCase());
        const file = JSON.parse(readFileSync(`public${new URL(link).pathname}`, 'utf8')) as { name: string; description: string; image: string };
        expect(file.name).toBe(`In memory of ${inMemoryOf}`);
        expect(file.description).toMatch(/stays with the giver and can't be sold or passed on/);
        expect(existsSync(`public${new URL(file.image).pathname}`)).toBe(true);
      }
    }
  });
});
