import { Keypair, PublicKey, SystemInstruction, SystemProgram, type AccountInfo } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { SHRINE_PROGRAM_ID } from '../config/shrine';
import { buildPrayIx, deriveSpacePda, deriveWorshipperPda, preparePrayTx } from './shrineClient';

const wallet = Keypair.generate().publicKey;
const spaceId = Keypair.generate().publicKey;
const worshipper = deriveWorshipperPda(deriveSpacePda(spaceId), wallet);

const SIZE = 400;
const rentAt = (perByte: number, size: number) => (size + 128) * perByte;

/** A chain that holds at most one account, the visitor's own record at this space. */
function chain(perByte: number, record: { lamports: number; owner?: PublicKey; size?: number } | null) {
  return {
    async getAccountInfo(address: PublicKey): Promise<AccountInfo<Buffer> | null> {
      if (!record || !address.equals(worshipper)) return null;
      return {
        lamports: record.lamports,
        owner: record.owner ?? SHRINE_PROGRAM_ID,
        data: Buffer.alloc(record.size ?? SIZE),
        executable: false,
      };
    },
    getMinimumBalanceForRentExemption: async (size: number) => rentAt(perByte, size),
  };
}

const pray = (connection: ReturnType<typeof chain>, spaceAlreadyOpen = true) =>
  preparePrayTx(connection, { wallet, spaceId, spaceAlreadyOpen });
const transfersIn = (tx: Awaited<ReturnType<typeof pray>>) =>
  tx.instructions.filter((ix) => ix.programId.equals(SystemProgram.programId));

describe("Pray after Solana's rent has risen", () => {
  it('pays exactly what the record lacks, right before the prayer', async () => {
    const tx = await pray(chain(6_960, { lamports: rentAt(2_575, SIZE) }));

    expect(tx.instructions).toHaveLength(3);
    const topUp = SystemInstruction.decodeTransfer(tx.instructions[1]);
    expect(topUp.fromPubkey.equals(wallet)).toBe(true);
    expect(topUp.toPubkey.equals(worshipper)).toBe(true);
    expect(topUp.lamports).toBe(BigInt(rentAt(6_960, SIZE) - rentAt(2_575, SIZE)));
    expect(tx.instructions[2].data).toEqual(buildPrayIx(wallet, spaceId).data);
    expect(tx.feePayer?.equals(wallet)).toBe(true);
  });

  it('covers a record that is a single lamport short', async () => {
    const tx = await pray(chain(6_960, { lamports: rentAt(6_960, SIZE) - 1 }));
    expect(SystemInstruction.decodeTransfer(transfersIn(tx)[0]).lamports).toBe(1n);
  });

  it('asks for nothing when the record holds exactly the minimum', async () => {
    expect(transfersIn(await pray(chain(6_960, { lamports: rentAt(6_960, SIZE) })))).toHaveLength(0);
  });

  it('asks for nothing when rent has fallen', async () => {
    expect(transfersIn(await pray(chain(2_575, { lamports: rentAt(6_960, SIZE) })))).toHaveLength(0);
  });

  it('asks for nothing on a first prayer: the program creates the record at the current rent', async () => {
    expect(transfersIn(await pray(chain(6_960, null)))).toHaveLength(0);
    const opening = await pray(chain(6_960, null), false);
    expect(transfersIn(opening)).toHaveLength(0);
    expect(opening.instructions).toHaveLength(3); // compute budget, open_shrine, pray
  });

  it("leaves an address that isn't the program's record yet to the program", async () => {
    const stray = { lamports: 5_000, owner: SystemProgram.programId, size: 0 };
    expect(transfersIn(await pray(chain(6_960, stray)))).toHaveLength(0);
  });
});
