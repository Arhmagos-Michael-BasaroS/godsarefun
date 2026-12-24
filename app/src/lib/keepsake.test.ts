import { existsSync, readFileSync } from 'node:fs';
import { Keypair, PublicKey } from '@solana/web3.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMORIALS } from '../config/shrine';
import { computeAltarPowerSummary } from './arena';
import { deriveMemorialPda, keepsakeLink, keepsakeText } from './keepsake';
import { fetchCoreAssetsByOwner } from './shrineClient';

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

  describe('on an Altar', () => {
    afterEach(() => vi.unstubAllGlobals());
    const link = keepsakeLink('https://godsare.fun/relics/memorial/{id}/candle.json', punch);
    const text = (t: string) => Buffer.concat([Buffer.from(new Uint32Array([Buffer.byteLength(t)]).buffer), Buffer.from(t)]);
    const owner = Keypair.generate().publicKey;
    /** An NFT of Our collection as Metaplex Core stores it: owner, collection, name, link, then its rights. */
    const core = (name: string, uri: string, ...rights: Uint8Array[]) =>
      Buffer.concat([Buffer.from([1]), owner.toBuffer(), Buffer.from([2]), Buffer.alloc(32, 7), text(name), text(uri), Buffer.from([0]), ...rights]);
    const files: string[] = [];
    const altar = async (...nfts: Buffer[]) => {
      const connection = { getProgramAccounts: async () => nfts.map((data) => ({ pubkey: Keypair.generate().publicKey, account: { data } })) };
      files.length = 0;
      vi.stubGlobal('fetch', async (path: string) => (files.push(path), { ok: true, url: `https://godsare.fun${path}`, json: async () => JSON.parse(readFileSync(`public${path}`, 'utf8')) as unknown }));
      return (await fetchCoreAssetsByOwner(connection as never, owner)).map((e) => e.item);
    };

    it("a stranger's NFT with the memorial's link says only its name on the chain", async () => {
      const [linked, picture] = await altar(core('Nice Candle', link), core('Nice Candle', link.replace('.json', '.jpg')));
      for (const item of [linked, picture]) {
        expect([item.name, item.imageUri, item.keepsake, item.card?.lore, item.card?.imageUri]).toEqual(['Nice Candle', undefined, undefined, undefined, undefined]);
      }
    });
    it('shows every piece of a full Altar with its picture, and reads each file only once', async () => {
      const seen: string[] = [];
      const candles = Array.from({ length: 30 }, () => core('Vigil Wax Candle', 'https://godsare.fun/relics/vigil-candle.json'));
      const rights = [Buffer.from([5, 3]), deriveMemorialPda(punch).toBuffer()] as const;
      const items = await altar(...candles, core('Memorial Candle', link, ...rights), core('Seal of Light', 'https://godsare.fun/relics/light-seal.json')).then((found) => {
        seen.push(...found.map((i) => i.imageUri ?? 'none'));
        return found;
      });
      expect(items).toHaveLength(32);
      expect(seen.filter((x) => x === 'none')).toEqual([]);
      expect(items[30].name).toBe('In memory of Punch');
      expect(files).toHaveLength(3);
    });

    it('a real keepsake still shows its words and its picture', async () => {
      const [item] = await altar(core('Memorial Candle', link, Buffer.from([5, 3]), deriveMemorialPda(punch).toBuffer()));
      expect(item.name).toBe('In memory of Punch');
      expect(item.keepsake).toContain('It stays with the giver.');
      expect(item.imageUri).toBe(new URL(link).pathname.replace('.json', '.jpg'));
      expect(item.card?.lore).toBeTruthy();
    });
  });
});
