import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { prepareTakeForAltarTx } from '../lib/altarClient';
import { inWordsOf } from '../lib/altarShelf';
import type { AltarListingRef, ShopItem } from '../lib/magicShop';
import { formatShrineError, sendAndConfirm } from '../lib/shrineClient';
import { AltarPieceDeal } from './AltarShelf';

/** The shop's stage, for a piece that costs Grace or Embers of one space. */
export function ShopAltarActions({
  item,
  failed,
  onOpenWalletModal,
  onOffer,
  onTaken,
  onRefresh,
}: {
  item: ShopItem & { altar: AltarListingRef[] };
  /** The last reading of the shelves didn't arrive. */
  failed: boolean;
  onOpenWalletModal: () => void;
  /** Leads to something to offer in that space. */
  onOffer: (spaceId: string) => void;
  onTaken: (spaceId: string, id: bigint) => void;
  onRefresh: () => void;
}) {
  const { connection } = useConnection();
  const navigate = useNavigate();
  const { connected, publicKey, sendTransaction } = useWallet();
  const [spaceId, setSpaceId] = useState(item.altar[0].spaceMeta.spaceId);
  const [busy, setBusy] = useState<bigint | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: bigint; signature: string; altarHref: string } | null>(null);

  // By id: after a refresh the same piece comes in a new object, and its receipt must stay.
  useEffect(() => {
    setSpaceId(item.altar[0].spaceMeta.spaceId);
    setNote(null);
    setDone(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const here = item.altar.find((a) => a.spaceMeta.spaceId === spaceId) ?? item.altar[0];
  const { kind } = here.spaceMeta;

  const take = async () => {
    const { piece } = here;
    if (!publicKey) return onOpenWalletModal();
    setBusy(piece.id);
    setNote(null);
    setDone(null);
    try {
      const { transaction, assetKeypair } = await prepareTakeForAltarTx(connection, { visitor: publicKey, config: here.config, piece });
      const signature = await sendAndConfirm(sendTransaction, connection, transaction, { signers: [assetKeypair] });
      setDone({ id: piece.id, signature, altarHref: `/a/${publicKey.toBase58()}` });
      onTaken(here.spaceMeta.spaceId, piece.id);
    } catch (err) {
      setNote(inWordsOf(kind, formatShrineError(err)));
      onRefresh(); // somebody else may have taken the last one
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="shop-actions">
      {item.altar.length > 1 && (
        <select
          className="text-input shop-actions__space"
          aria-label={`Which space? ${item.altar.length} carry this piece`}
          value={here.spaceMeta.spaceId}
          disabled={busy !== null}
          onChange={(e) => {
            setSpaceId(e.target.value);
            setNote(null);
            setDone(null);
          }}
        >
          {item.altar.map((a) => (
            <option key={a.spaceMeta.spaceId} value={a.spaceMeta.spaceId}>
              {a.spaceMeta.name}
            </option>
          ))}
        </select>
      )}
      <AltarPieceDeal
        piece={here.piece}
        spaceWord={kind}
        has={here.has}
        hasFailed={failed}
        connected={connected}
        busy={busy}
        note={note}
        done={done}
        onTake={() => void take()}
        onConnect={onOpenWalletModal}
        onPray={() => navigate(`/s/${here.spaceMeta.spaceId}`)}
        onOffer={() => onOffer(here.spaceMeta.spaceId)}
        onReadAgain={onRefresh}
      />
    </div>
  );
}
