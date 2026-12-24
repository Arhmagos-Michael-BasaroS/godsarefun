import { useEffect, useReducer, useState } from 'react';
import type { PublicKey } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { afterTaking, fetchAltarShelf, prepareTakeForAltarTx, type AltarPiece, type AltarShelf } from '../lib/altarClient';
import { inWordsOf, type SpaceWord } from '../lib/altarShelf';
import { formatShrineError, sendAndConfirm, type DecodedConfig, type DecodedSpaceState } from '../lib/shrineClient';
import { AltarShelfView, usePieceFiles, type TakeProps } from './AltarShelf';

export interface SpaceAltarShelfProps {
  space: Pick<DecodedSpaceState, 'address' | 'nextItemId' | 'keeper'>;
  config: Pick<DecodedConfig, 'collection' | 'admin'>;
  spaceWord: SpaceWord;
  /** The visitor sells something in this space. */
  sellsHere: boolean;
  onConnect: () => void;
  onOffer: () => void;
  onPray: () => void;
  onTaken: () => void;
}

/** Reads the shelf "For Your Altar" of one space and takes pieces from it; `AltarShelfView` draws it. */
export function SpaceAltarShelf({ space, config, spaceWord, sellsHere, onConnect, onOffer, onPray, onTaken }: SpaceAltarShelfProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [read, setRead] = useState<{ owner: PublicKey | null; shelf: AltarShelf | 'failed' } | null>(null);
  const [busy, setBusy] = useState<bigint | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<TakeProps['done']>(null);
  const [turn, readAgain] = useReducer((n: number) => n + 1, 0);
  const { address, nextItemId } = space;

  useEffect(() => {
    let live = true;
    void fetchAltarShelf(connection, { address, nextItemId }, publicKey ?? undefined).then(
      (shelf) => live && setRead({ owner: publicKey, shelf }),
      // A failed second look keeps what the first one found for the same visitor.
      () => live && setRead((before) => (before && before.shelf !== 'failed' && before.owner === publicKey ? before : { owner: publicKey, shelf: 'failed' }))
    );
    return () => {
      live = false;
    };
    // The page reads the space again and again; only a new number or another space means another shelf.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, address.toBase58(), nextItemId, publicKey, turn]);

  const shelf = read && read.shelf !== 'failed' ? read.shelf : null;
  const files = usePieceFiles(shelf?.pieces ?? null);
  // Another wallet's Grace never shows, not even for the moment until its own is read.
  const own = read?.owner === publicKey;

  const take = async (piece: Pick<AltarPiece, 'id'>) => {
    const wanted = shelf?.pieces.find((p) => p.id === piece.id);
    if (!publicKey || !wanted || busy !== null) return;
    setBusy(wanted.id);
    setNote(null);
    setDone(null);
    try {
      const { transaction, assetKeypair } = await prepareTakeForAltarTx(connection, { visitor: publicKey, config, piece: wanted });
      const signature = await sendAndConfirm(sendTransaction, connection, transaction, { signers: [assetKeypair] });
      setDone({ id: wanted.id, signature, altarHref: `/a/${publicKey.toBase58()}` });
      setRead((before) => (before && before.shelf !== 'failed' ? { ...before, shelf: afterTaking(before.shelf, wanted.id) } : before));
      for (const ms of [2500, 6000]) window.setTimeout(readAgain, ms);
      onTaken();
    } catch (err) {
      setNote(inWordsOf(spaceWord, formatShrineError(err)));
      readAgain(); // somebody else may have taken the last one
    } finally {
      setBusy(null);
    }
  };

  return (
    <AltarShelfView
      spaceWord={spaceWord}
      houseAddress={config.admin}
      pieces={read === null ? null : read.shelf === 'failed' ? 'failed' : read.shelf.pieces}
      files={files}
      has={own ? (shelf?.has ?? null) : null}
      hasFailed={own && read?.shelf === 'failed'}
      connected={publicKey !== null}
      busy={busy}
      note={note}
      done={done}
      ownSpace={publicKey !== null && (sellsHere || space.keeper.equals(publicKey))}
      onTake={(piece) => void take(piece)}
      onConnect={onConnect}
      onOffer={onOffer}
      onPray={onPray}
      onReadAgain={readAgain}
    />
  );
}
