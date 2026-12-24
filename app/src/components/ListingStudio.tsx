import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { Link } from 'react-router-dom';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import { MIN_ALTAR_COST, prepareListAltarPieceTx, validateAltarPiece } from '../lib/altarClient';
import { amount, coinOf } from '../lib/altarShelf';
import { validateUnbrandedListing, type LiveOnChainListingRef } from '../lib/magicShop';
import { EACH_PERCENT, US_PERCENT, ofHundred } from '../lib/shares';
import { startTour } from '../lib/tours';
import {
  prepareListItemTx,
  fetchSpaceState,
  formatShrineError,
  sendAndConfirm,
} from '../lib/shrineClient';

interface DrawerPreset {
  label: string;
  title: string;
  usd: string;
  uri: string;
}

const STUDIO_PRESETS: readonly DrawerPreset[] = [
  {
    label: 'Filigree Candle',
    title: 'Gilded Filigree Beacon',
    usd: '3.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg',
  },
  {
    label: 'Lotus Incense',
    title: 'Jade Lotus Bowl',
    usd: '5.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_lotus_blossom_bowl.jpg',
  },
  {
    label: 'Red Roses',
    title: 'Red Roses in Kraft Paper',
    usd: '3.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_red_roses.jpg',
  },
];

/** An offering costs SOL and stands in a space. A piece for the Altar costs Grace, and its maker receives no SOL. */
type Work = 'offering' | 'altar';

export interface ListingStudioProps {
  open: boolean;
  /** Everything on sale for SOL: an Altar piece may stand only where its maker has something there too. `null` = not read yet. */
  listings: readonly LiveOnChainListingRef[] | null;
  onClose: () => void;
  onOpenWalletModal: () => void;
  onListed: () => void;
}

/** The form that lists a visitor's own work on devnet. It keeps what was typed while the shop stays open. */
export function ListingStudio({ open, listings, onClose, onOpenWalletModal, onListed }: ListingStudioProps) {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();
  const panelRef = useRef<HTMLElement | null>(null);

  const [work, setWork] = useState<Work>('offering');
  const [listSpaceId, setListSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [pieceCost, setPieceCost] = useState(MIN_ALTAR_COST.toString());
  const [pieceLimit, setPieceLimit] = useState('100');
  const [listTitle, setListTitle] = useState(STUDIO_PRESETS[0].title);
  const [listUri, setListUri] = useState(STUDIO_PRESETS[0].uri);
  const [listUsd, setListUsd] = useState(STUDIO_PRESETS[0].usd);
  const [listBusy, setListBusy] = useState(false);
  const [listStatus, setListStatus] = useState<string | null>(null);
  const [listTx, setListTx] = useState<{ signature: string; label: string } | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('button, select, input')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [open, onClose]);

  const validation = useMemo(
    () => validateUnbrandedListing(listTitle, listUri),
    [listTitle, listUri]
  );

  const parsedDrawerCents = useMemo(() => {
    const val = Number(listUsd);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 300;
  }, [listUsd]);

  const forAltar = work === 'altar';
  /** The maker's own offerings, one per space. */
  const mine = useMemo(() => {
    const own = publicKey && listings ? listings.filter((l) => l.item.active && l.item.creator.equals(publicKey)) : [];
    return new Map(own.map((l) => [l.spaceMeta.spaceId, l]));
  }, [listings, publicKey]);
  const spaces = forAltar ? DEVNET_LIVE_SPACES.filter((s) => mine.has(s.spaceId)) : DEVNET_LIVE_SPACES;
  const space = spaces.find((s) => s.spaceId === listSpaceId) ?? spaces[0];
  const coin = coinOf(space?.kind ?? 'Temple');

  /** A connected maker without an offering anywhere: the form could not be sent. */
  const nowhereYet = forAltar && publicKey !== null && !space;

  const choose = (next: Work) => {
    setWork(next);
    setListStatus(null);
    setListTx(null);
  };

  const listAltarPiece = async (maker: PublicKey) => {
    const wrongNumber = !/^\d{1,15}$/.test(pieceCost.trim());
    const piece = { cost: wrongNumber ? 0n : BigInt(pieceCost.trim()), limit: Number(pieceLimit), name: listTitle.trim(), uri: listUri.trim() };
    const wrong = validateAltarPiece(piece);
    if (wrong) throw new Error(wrong);
    const offering = space && mine.get(space.spaceId);
    if (!offering) throw new Error('You have no offering on sale here yet. List one first, then come back.');
    const spaceId = new PublicKey(space.spaceId);
    const state = await fetchSpaceState(connection, spaceId); // fresh: the number of the new piece comes from it
    if (!state?.opened) throw new Error("This space isn't open on devnet yet.");
    return prepareListAltarPieceTx(connection, { ...piece, maker, space: state.address, nextItemId: state.nextItemId, offeringId: offering.item.itemId });
  };

  const handleSubmitListing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validation.valid) {
      setListStatus(validation.errors[0] ?? 'Please look at the points above first.');
      return;
    }
    const val = Number(listUsd);
    if (!forAltar && (!Number.isFinite(val) || val < 0.01 || val > 1_000_000)) {
      setListStatus('The cost can be from $0.01 to $1,000,000.');
      return;
    }
    if (!connected || !publicKey) {
      onOpenWalletModal();
      return;
    }

    setListBusy(true);
    setListStatus(null);
    setListTx(null);
    try {
      if (forAltar) {
        const signature = await sendAndConfirm(sendTransaction, connection, await listAltarPiece(publicKey));
        setListTx({ signature, label: 'Your piece stands on the shelf now.' });
        onListed();
        return;
      }
      const targetPk = new PublicKey(listSpaceId);
      const state = await fetchSpaceState(connection, targetPk);
      if (!state || !state.opened) {
        setListStatus("This space isn't open on devnet yet.");
        return;
      }

      const tx = await prepareListItemTx(connection, {
        creator: publicKey,
        spaceId: targetPk,
        nextItemId: state.nextItemId,
        kind: 'Offering',
        usdCents: BigInt(Math.round(val * 100)),
        name: listTitle.trim(),
        uri: listUri.trim(),
      });
      const signature = await sendAndConfirm(sendTransaction, connection, tx);
      setListTx({
        signature,
        label: `"${listTitle.trim()}" is listed on devnet now.`,
      });
      onListed();
    } catch (err) {
      setListStatus(formatShrineError(err));
    } finally {
      setListBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section
        ref={panelRef}
        className="shop-drawer shop-drawer--dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-drawer-title"
      >
        <div className="shop-drawer__header">
          <div>
            <span className="eyebrow">Solana devnet · test coins only</span>
            <h2 id="listing-drawer-title">{forAltar ? 'Make a piece for the Altar' : 'List an offering'}</h2>
          </div>
          <div className="shop-drawer__top-buttons">
            {!forAltar && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => startTour('sell', 1)}>
                Show me
              </button>
            )}
            <button type="button" className="btn btn--ghost btn--sm" data-tour="form-close" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="disposition-toggle" role="group" aria-label="What would You like to list?">
          {(['offering', 'altar'] as const).map((w) => (
            <button
              key={w}
              type="button"
              className={`tab-btn${work === w ? ' tab-btn--active' : ''}`}
              aria-pressed={work === w}
              disabled={listBusy}
              onClick={() => choose(w)}
            >
              {w === 'offering' ? 'An offering' : 'A piece for the Altar'}
            </button>
          ))}
        </div>

        {forAltar && (
          <div className="shop-drawer__why">
            <p>
              <strong>Altar pieces are given for {coin}. You receive no SOL for them.</strong>
            </p>
            <p className="quiet-hint">
              It can be a reason to visit. Whoever wants Your piece needs {coin} of this {space?.kind ?? 'Temple'}. {coin === 'Grace' ? 'It comes' : 'They come'} from
              every offering and every prayer here, not only from offerings of Yours.
            </p>
          </div>
        )}

        {!forAltar && (
          <div className="shop-drawer__presets" data-tour="form-presets" role="group" aria-label="Examples that fill in the form">
          <span className="quiet-hint">Try one of these first:</span>
          {STUDIO_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setListTitle(preset.title);
                setListUsd(preset.usd);
                setListUri(preset.uri);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        )}

        {nowhereYet && (
          <div className="shop-drawer__nowhere">
            <p className="helper-box helper-box--inline" role="status">
              {listings ? 'You have no offering on sale yet. List one first, then come back.' : 'Reading the devnet listings...'}
            </p>
            {listings && (
              <button type="button" className="btn btn--primary" onClick={() => choose('offering')}>
                List an offering
              </button>
            )}
          </div>
        )}
        {!nowhereYet && <form style={{ marginTop: '1rem' }} onSubmit={(e) => void handleSubmitListing(e)}>
          <div className="shop-drawer__fields">
            <div className="shop-form-row">
              <div className="shop-field" data-tour="form-space">
                <label htmlFor="list-space-select" className="field-label">
                  {forAltar ? 'A space where You already have an offering on sale' : 'The Temple or Shrine where it will stand'}
                </label>
                <select
                  id="list-space-select"
                  className="text-input"
                  value={space?.spaceId ?? ''}
                  disabled={!space}
                  onChange={(e) => setListSpaceId(e.target.value)}
                >
                  {spaces.map((s) => (
                    <option key={s.spaceId} value={s.spaceId}>
                      {s.name} ({s.symbol})
                    </option>
                  ))}
                  {!space && <option value="">Connect Your wallet first</option>}
                </select>
              </div>
            </div>

            <div className="shop-form-row">
              <div className="shop-field" data-tour="form-title">
                <label htmlFor="list-title-input" className="field-label">
                  Title, at most 32 characters
                </label>
                <input
                  id="list-title-input"
                  type="text"
                  maxLength={32}
                  className="text-input"
                  value={listTitle}
                  onChange={(e) => setListTitle(e.target.value)}
                  placeholder="e.g. Amber Lotus Lantern"
                />
              </div>

              {forAltar ? (
                <>
                  <div className="shop-field shop-field--narrow">
                    <label htmlFor="list-grace-input" className="field-label">
                      Cost in {coin}, at least {amount(MIN_ALTAR_COST)}
                    </label>
                    <input
                      id="list-grace-input"
                      type="number"
                      min={Number(MIN_ALTAR_COST)}
                      step="100"
                      className="text-input"
                      value={pieceCost}
                      onChange={(e) => setPieceCost(e.target.value)}
                    />
                  </div>
                  <div className="shop-field shop-field--narrow">
                    <label htmlFor="list-limit-input" className="field-label">
                      How many, 1 to 10,000
                    </label>
                    <input
                      id="list-limit-input"
                      type="number"
                      min="1"
                      max="10000"
                      className="text-input"
                      value={pieceLimit}
                      onChange={(e) => setPieceLimit(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div className="shop-field shop-field--narrow" data-tour="form-cost">
                  <label htmlFor="list-usd-input" className="field-label">
                    Cost in dollars
                  </label>
                  <input
                    id="list-usd-input"
                    type="number"
                    min="0.50"
                    max="10000"
                    step="0.50"
                    className="text-input"
                    value={listUsd}
                    onChange={(e) => setListUsd(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="shop-field" data-tour="form-link">
              <label htmlFor="list-uri-input" className="field-label">
                Link to Your image (https, ar or ipfs)
              </label>
              <input
                id="list-uri-input"
                type="url"
                maxLength={200}
                className="text-input"
                value={listUri}
                onChange={(e) => setListUri(e.target.value)}
              />
              <p className="quiet-hint">List only work that is Yours, or that You may use.</p>
            </div>

            <div className={`unbranded-check ${validation.valid ? 'is-ok' : 'is-warn'}`} role="status">
              {validation.valid ? (
                <span>The word check found nothing to change. It doesn&apos;t know brand names, so please don&apos;t use any.</span>
              ) : (
                <ul>
                  {validation.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              )}
            </div>

            {listStatus && (
              <p className="helper-box helper-box--inline" role="status">
                {listStatus}
              </p>
            )}

            {listTx && (
              <div className="tx-banner" role="status">
                <strong>{listTx.label}</strong>
                <a href={devnetExplorerUrl('tx', listTx.signature)} target="_blank" rel="noreferrer">
                  See it on the chain
                </a>
              </div>
            )}

            {!forAltar && (
              <p className="quiet-hint" data-tour="form-shares">
                Of every $100, You receive {ofHundred(EACH_PERCENT)} and the keeper of the space {ofHundred(EACH_PERCENT)}. We take{' '}
                {ofHundred(US_PERCENT)}. Today We keep all open spaces.{' '}
                <Link to="/fees" target="_blank" rel="noreferrer">
                  What We take
                </Link>
              </p>
            )}
            <button
              type="submit"
              className="btn btn--primary btn--full"
              data-tour="form-publish"
              disabled={listBusy || !validation.valid}
            >
              {listBusy
                ? 'Confirming on Devnet...'
                : connected && forAltar
                  ? 'Put it on the shelf'
                  : connected
                  ? `Publish to Devnet ($${(parsedDrawerCents / 100).toFixed(2)} USD)`
                  : 'Connect a devnet wallet'}
            </button>
          </div>
        </form>}
      </section>
    </div>
  );
}
