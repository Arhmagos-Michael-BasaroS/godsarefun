import { PublicKey } from '@solana/web3.js';
import { MEMORIALS, SHRINE_PROGRAM_ID } from '../config/shrine';

// A keepsake is the NFT a giver receives at a memorial. On the chain it names nobody: a neutral name, and a link with the
// start of the memorial's id. Whose memory it keeps is said here and in the file behind the link, where We can change it.

export const deriveMemorialPda = (memorialId: PublicKey, programId = SHRINE_PROGRAM_ID) =>
  PublicKey.findProgramAddressSync([new TextEncoder().encode('memorial'), memorialId.toBytes()], programId)[0];

/** The link as the program writes it: `{id}` becomes the first 8 bytes of the memorial's id, in hex. */
export const keepsakeLink = (uri: string, memorialId: PublicKey) =>
  uri.replaceAll('{id}', Array.from(memorialId.toBytes().slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join(''));

const holds = (data: Uint8Array, part: Uint8Array) => {
  for (let i = 0; i + part.length <= data.length; i++) if (part.every((b, n) => data[i + n] === b)) return true;
  return false;
};

/** Core's list of rights holds one record per right: its kind (5 = PermanentFreezeDelegate), its holder's kind (3 = an address), the holder. */
const PERMANENT_FREEZE_HELD_BY = [5, 3];

/**
 * The words under a keepsake on an Altar; `null` for every other NFT. The sign is the PERMANENT freeze, held by the memorial's
 * address: Core gives permanent rights only at the mint, and only our program mints in our collection. The address alone
 * proves nothing, because an owner can add a removable right that names any holder; nor does a copied name or link.
 */
export function keepsakeText(nftData: Uint8Array): string | null {
  const own = Object.values(MEMORIALS).find((m) => holds(nftData, Uint8Array.from([...PERMANENT_FREEZE_HELD_BY, ...deriveMemorialPda(new PublicKey(m.id)).toBytes()])));
  return own ? `In memory of ${own.inMemoryOf}. Given at the memorial on godsare.fun. It stays with the giver.` : null;
}
