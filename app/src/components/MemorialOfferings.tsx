import { useEffect, useReducer, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { devnetExplorerUrl } from '../config/shrine';
import {
  buildKeeperClaimTx,
  buildMemorialOfferTx,
  buildMemorialRefundTx,
  fetchMemorialOnChain,
  fetchMemorialReceipts,
  fetchOfferingCosts,
  finalSaleNotice,
  offeringCostLine,
  receiptState,
  testSol,
  type DecodedMemorialReceipt,
  type MemorialOfferingKind,
  type MemorialOnChain,
  type OfferingCosts,
} from '../lib/memorialClient';
import { formatShrineError, sendAndConfirm } from '../lib/shrineClient';
import { fetchSignedSolUsdQuote, fetchSolUsdQuote } from '../lib/workerApi';
import { DevnetWalletModal } from './DevnetWalletModal';
import '../styles/memorial.css';

type Costs = Record<MemorialOfferingKind, OfferingCosts>;

const KINDS: readonly MemorialOfferingKind[] = ['Candle', 'Incense'];
const goodOf = (page: MemorialOnChain, kind: MemorialOfferingKind) => (kind === 'Candle' ? page.goods.candle : page.goods.incense);
const day = (seconds: bigint) =>
  new Date(Number(seconds) * 1000).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

export interface MemorialOfferingsViewProps {
  page: MemorialOnChain;
  /** Whom the memorial honors, as the visitor reads it. */
  inMemoryOf: string;
  /** `null` while the network costs aren't known: then nothing can be bought. */
  costs: Costs | null;
  usdPerSol: number | null;
  wallet: PublicKey | null;
  /** This wallet's open receipts here; `null` while they load. */
  receipts: DecodedMemorialReceipt[] | 'failed' | null;
  agreed: boolean;
  /** What is on its way: a kind, a receipt's NFT, or 'collect'. */
  busy: string | null;
  note: string | null;
  done: { text: string; signature: string; onAltar?: boolean } | null;
  onAgree: (agreed: boolean) => void;
  onConnect: () => void;
  onOffer: (kind: MemorialOfferingKind) => void;
  onTakeBack: (receipt: DecodedMemorialReceipt) => void;
  onCollect: () => void;
  onReadAgain: () => void;
}

/** What a visitor sees; it never talks to the chain itself. */
export function MemorialOfferingsView(props: MemorialOfferingsViewProps) {
  const { page, costs, wallet, receipts, busy } = props;
  const { memorial } = page;
  const onSale = memorial.salesOpen && !memorial.voided;
  const label = (key: string, text: string) => (busy === key ? 'Confirming on devnet…' : text);

  return (
    <section className="crafter-card memorial-offerings" aria-label="Paid offerings">
      <strong>Offerings</strong>

      {memorial.voided ? (
        <p className="quiet-hint">
          This memorial is closed, and nothing is on sale here. A payment that still waited can be taken back with the wallet that
          paid it. The keepsake is burned then. If Your payment had already gone out, Your keepsake stays with You.
        </p>
      ) : !memorial.salesOpen ? (
        <p className="quiet-hint">Offerings are paused at this memorial.</p>
      ) : (
        <p className="quiet-hint">
          The free candle is enough. If You like, You can also give a paid candle or incense. You then receive a keepsake in memory
          of {props.inMemoryOf} for Your own Altar: an NFT in Your wallet. You can't sell it, pass it on or remove it. We can
          change or take away the name and picture it shows, for example when somebody has the right to ask for that; the NFT itself
          then stays in Your wallet.
        </p>
      )}

      {onSale && !costs && (
        <div className="memorial-offerings__missing" role="status">
          <span>Today's network costs couldn't be read, so nothing is on sale right now.</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={props.onReadAgain}>
            Try again
          </button>
        </div>
      )}

      {onSale && costs && (
        <>
          <p className="memorial-offerings__final">{finalSaleNotice(memorial, costs.Candle.keptOnReturn)}</p>
          {wallet && (
            <label className="memorial-offerings__agree">
              <input type="checkbox" checked={props.agreed} disabled={busy !== null} onChange={(e) => props.onAgree(e.target.checked)} />
              <span>
                I want it now. I understand that I can't return, sell, pass on or remove it, and that godsare.fun can change its name
                and picture.
              </span>
            </label>
          )}
          <ul className="memorial-offerings__goods">
            {KINDS.map((kind) => {
              const good = goodOf(page, kind);
              return (
                <li key={kind}>
                  <span>
                    <b>{good.name}</b>
                    <small>{offeringCostLine(good.usdCents, props.usdPerSol, costs[kind].network)}</small>
                  </span>
                  {wallet && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={!props.agreed || busy !== null}
                      onClick={() => props.onOffer(kind)}
                    >
                      {label(kind, `Get it for $${(Number(good.usdCents) / 100).toFixed(2)}`)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {!wallet && (memorial.voided || (onSale && costs)) && (
        <button type="button" className="btn btn--secondary btn--full" onClick={props.onConnect}>
          Connect a devnet wallet
        </button>
      )}

      {props.note && (
        <p className="helper-box" role="alert">
          {props.note}
        </p>
      )}
      {props.done && (
        <p className="tx-banner" role="status">
          <span>{props.done.text}</span>
          <a href={devnetExplorerUrl('tx', props.done.signature)} target="_blank" rel="noreferrer">
            View Transaction on Devnet Explorer
          </a>
          {props.done.onAltar && wallet && <Link to={`/a/${wallet.toBase58()}`}>Open My Altar</Link>}
        </p>
      )}

      {receipts === 'failed' && (
        <div className="memorial-offerings__missing" role="status">
          <span>Your offerings here couldn't be read just now.</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={props.onReadAgain}>
            Try again
          </button>
        </div>
      )}
      {wallet && Array.isArray(receipts) && receipts.length > 0 && (
        <div className="memorial-offerings__mine">
          <span className="crafter-card__label">Your offerings here</span>
          <ul className="memorial-offerings__goods">
            {receipts.map((receipt) => {
              const id = receipt.asset.toBase58();
              const state = receiptState(receipt, memorial, page.chainSeconds);
              return (
                <li key={id}>
                  <span>
                    <a href={devnetExplorerUrl('address', id)} target="_blank" rel="noreferrer">
                      {goodOf(page, receipt.kind).name}
                    </a>
                    , about {testSol(receipt.lamports)}.
                    <small>
                      {state === 'waiting' && `The payment waits until ${day(receipt.releaseFrom)}.`}
                      {state === 'due' && 'The waiting time is over, and the payment can go out.'}
                      {state === 'refundable' && 'You can take this payment back. The keepsake is burned then.'}
                    </small>
                  </span>
                  {state === 'refundable' && (
                    <button type="button" className="btn btn--secondary btn--sm" disabled={busy !== null} onClick={() => props.onTakeBack(receipt)}>
                      {label(id, 'Take my payment back')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!memorial.voided && <small>Once a payment has gone out, it leaves this list. Your keepsake stays on Your Altar.</small>}
        </div>
      )}

      {wallet && memorial.keeper?.equals(wallet) && memorial.keeperDue > 0n && (
        <div className="memorial-offerings__missing">
          <span>You look after this memorial, and about {testSol(memorial.keeperDue, 'down')} is waiting for You.</span>
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy !== null} onClick={props.onCollect}>
            {label('collect', 'Collect it')}
          </button>
        </div>
      )}
    </section>
  );
}

/** Paid offerings, shown only when We opened this memorial on the chain. */
export function MemorialOfferings({ memorialId, inMemoryOf }: { memorialId: string; inMemoryOf: string }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [page, setPage] = useState<MemorialOnChain | 'failed' | null>(null);
  const [costs, setCosts] = useState<Costs | null>(null);
  const [usdPerSol, setUsdPerSol] = useState<number | null>(null);
  const [mine, setMine] = useState<{ owner: PublicKey; receipts: DecodedMemorialReceipt[] | 'failed' } | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<MemorialOfferingsViewProps['done']>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [turn, readAgain] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = await fetchMemorialOnChain(connection, new PublicKey(memorialId)).catch(() => 'failed' as const);
      if (!live) return;
      // A failed second look keeps what the first one found.
      setPage((before) => (found === 'failed' && before ? before : found));
      if (!found || found === 'failed' || found.memorial.voided || !found.memorial.salesOpen) return;
      const [candle, incense, rate] = await Promise.all([
        fetchOfferingCosts(connection, found.goods.candle).catch(() => null),
        fetchOfferingCosts(connection, found.goods.incense).catch(() => null),
        fetchSolUsdQuote().then((q) => q.usdPerSol, () => null),
      ]);
      if (!live) return;
      if (candle && incense) setCosts({ Candle: candle, Incense: incense });
      setUsdPerSol(rate);
    })();
    return () => {
      live = false;
    };
  }, [connection, memorialId, turn]);

  const isOpen = page !== null && page !== 'failed';
  useEffect(() => {
    if (!isOpen || !publicKey) return;
    let live = true;
    void fetchMemorialReceipts(connection, publicKey).then(
      (receipts) => live && setMine({ owner: publicKey, receipts }),
      () => live && setMine({ owner: publicKey, receipts: 'failed' })
    );
    return () => {
      live = false;
    };
  }, [connection, publicKey, isOpen, turn]);

  if (page === null) return null;
  if (page === 'failed') {
    return (
      <section className="crafter-card memorial-offerings" aria-label="Paid offerings">
        <div className="memorial-offerings__missing" role="status">
          <span>We couldn't read this memorial from Solana devnet just now. The free candle works as always.</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={readAgain}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  /** One payment at a time. The chain is read again after every try, a refused one too: something may have changed there. */
  const act = async (key: string, text: string, send: (owner: PublicKey) => Promise<string>, onAltar = false) => {
    if (!publicKey || busy) return;
    setBusy(key);
    setNote(null);
    setDone(null);
    try {
      const signature = await send(publicKey);
      setDone({ text, signature, onAltar });
    } catch (err) {
      setNote(formatShrineError(err));
    } finally {
      setBusy(null);
      setAgreed(false); // every try is agreed to on its own: the last one may have gone through unseen
      readAgain();
    }
  };

  // Another wallet's receipts never show, not even for the moment until its own are read.
  const own = mine && publicKey && mine.owner.equals(publicKey) ? mine.receipts : null;

  return (
    <>
      <MemorialOfferingsView
        page={page}
        inMemoryOf={inMemoryOf}
        costs={costs}
        usdPerSol={usdPerSol}
        wallet={publicKey}
        receipts={Array.isArray(own) ? own.filter((r) => r.memorial.equals(page.memorial.address)) : own}
        agreed={agreed}
        busy={busy}
        note={note}
        done={done}
        onAgree={setAgreed}
        onConnect={() => setWalletOpen(true)}
        onReadAgain={readAgain}
        onOffer={(kind) =>
          void act(kind, `Thank You. Your keepsake in memory of ${inMemoryOf} is now on Your Altar.`, async (buyer) => {
            const quote = await fetchSignedSolUsdQuote().catch(() => {
              throw new Error("Today's SOL rate couldn't be read, so nothing was charged. Please try again.");
            });
            const { transaction, assetKeypair } = buildMemorialOfferTx({ ...page, buyer, kind, quote });
            return sendAndConfirm(sendTransaction, connection, transaction, { signers: [assetKeypair] });
          }, true)
        }
        onTakeBack={(receipt) =>
          void act(receipt.asset.toBase58(), 'Your payment is back in Your wallet.', () =>
            sendAndConfirm(sendTransaction, connection, buildMemorialRefundTx({ config: page.config, receipt }))
          )
        }
        onCollect={() =>
          void act('collect', 'Your share is in Your wallet.', () =>
            sendAndConfirm(sendTransaction, connection, buildKeeperClaimTx(page.memorial))
          )
        }
      />
      <DevnetWalletModal open={walletOpen} onClose={() => setWalletOpen(false)} />
    </>
  );
}
