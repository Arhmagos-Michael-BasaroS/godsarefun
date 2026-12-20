import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, Transaction } from '@solana/web3.js';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import { computeArtistSplitPreview, validateUnbrandedListing, type SpaceOwnerStageId } from '../lib/magicShop';
import {
  buildListItemIx,
  fetchSpaceState,
  formatShrineError,
  sendAndConfirm,
  type ShrineItemKind,
} from '../lib/shrineClient';

interface DrawerPreset {
  label: string;
  kind: ShrineItemKind;
  title: string;
  usd: string;
  uri: string;
  intention: string;
}

const STUDIO_PRESETS: readonly DrawerPreset[] = [
  {
    label: 'Filigree Candle',
    kind: 'Offering',
    title: 'Gilded Filigree Beacon',
    usd: '3.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg',
    intention: 'Forged to mark a quiet moment of focus, hope, and gratitude at any Shrine or Altar.',
  },
  {
    label: 'Lotus Incense',
    kind: 'Offering',
    title: 'Jade Lotus Bowl',
    usd: '5.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_lotus_blossom_bowl.jpg',
    intention: 'Hand-finished celadon lotus vessel honoring calm presence and shared hospitality.',
  },
  {
    label: 'Crimson Talisman',
    kind: 'Relic',
    title: 'Crimson Vow Talisman',
    usd: '12.00',
    uri: 'https://godsare.fun/thumbs/thumb_artifact_talisman_crimson.jpg',
    intention: 'Cast medallion celebrating creative discipline and enduring fellowship on-chain.',
  },
];

const SALES_TIER_CHOICES: ReadonlyArray<{ label: string; usd: number }> = [
  { label: 'Initiate (55%)', usd: 0 },
  { label: 'Adept (70%)', usd: 25_000 },
  { label: 'Master (80%)', usd: 250_000 },
  { label: 'Archon (90%)', usd: 1_500_000 },
];

const OWNER_STAGE_CHOICES: ReadonlyArray<{ id: SpaceOwnerStageId; label: string }> = [
  { id: 'unclaimed', label: 'Unclaimed (0%)' },
  { id: 'claimed', label: 'Claimed (50%)' },
  { id: 'partner', label: 'Partner (75%)' },
  { id: 'sovereign', label: 'Sovereign (90%)' },
];

export interface ListingStudioProps {
  open: boolean;
  onClose: () => void;
  onOpenWalletModal: () => void;
  onListed: () => void;
}

/** The form that lists a visitor's own work on devnet. It keeps what was typed while the shop stays open. */
export function ListingStudio({ open, onClose, onOpenWalletModal, onListed }: ListingStudioProps) {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();
  const panelRef = useRef<HTMLElement | null>(null);

  const [listSpaceId, setListSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [listKind, setListKind] = useState<ShrineItemKind>('Offering');
  const [listTitle, setListTitle] = useState(STUDIO_PRESETS[0].title);
  const [listUri, setListUri] = useState(STUDIO_PRESETS[0].uri);
  const [listUsd, setListUsd] = useState(STUDIO_PRESETS[0].usd);
  const [listIntention, setListIntention] = useState(STUDIO_PRESETS[0].intention);
  const [simSalesUsd, setSimSalesUsd] = useState<number>(0);
  const [simOwnerStage, setSimOwnerStage] = useState<SpaceOwnerStageId>('claimed');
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
    () => validateUnbrandedListing(listTitle, listIntention, listUri),
    [listTitle, listIntention, listUri]
  );

  const parsedDrawerCents = useMemo(() => {
    const val = Number(listUsd);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 300;
  }, [listUsd]);

  const splitPreview = useMemo(
    () => computeArtistSplitPreview(parsedDrawerCents, simSalesUsd, simOwnerStage, false),
    [parsedDrawerCents, simSalesUsd, simOwnerStage]
  );

  const handleSubmitListing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validation.valid) {
      setListStatus(validation.errors[0] ?? 'Fix the highlighted unbranded rules first.');
      return;
    }
    const val = Number(listUsd);
    if (!Number.isFinite(val) || val < 0.01 || val > 1_000_000) {
      setListStatus('Enter a USD cost between $0.01 and $1,000,000.');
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
      const targetPk = new PublicKey(listSpaceId);
      const state = await fetchSpaceState(connection, targetPk);
      if (!state || !state.opened) {
        setListStatus('Selected devnet space is not opened yet.');
        return;
      }

      const ix = buildListItemIx({
        creator: publicKey,
        spaceId: targetPk,
        nextItemId: state.nextItemId,
        kind: listKind,
        usdCents: BigInt(Math.round(val * 100)),
        name: listTitle.trim(),
        uri: listUri.trim(),
      });
      const tx = new Transaction().add(ix);
      tx.feePayer = publicKey;
      const signature = await sendAndConfirm(sendTransaction, connection, tx);
      setListTx({
        signature,
        label: `Listed "${listTitle.trim()}" on Solana devnet`,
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
            <h2 id="listing-drawer-title">List an Unbranded Offering or Relic</h2>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="shop-drawer__presets" role="group" aria-label="Quick studio presets">
          <span className="quiet-hint">Studio presets:</span>
          {STUDIO_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setListKind(preset.kind);
                setListTitle(preset.title);
                setListUsd(preset.usd);
                setListUri(preset.uri);
                setListIntention(preset.intention);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form className="shop-drawer__grid" onSubmit={(e) => void handleSubmitListing(e)}>
          <div className="shop-drawer__fields">
            <div className="shop-form-row">
              <div className="shop-field">
                <label htmlFor="list-space-select" className="field-label">
                  Target Open Devnet Space
                </label>
                <select
                  id="list-space-select"
                  className="text-input"
                  value={listSpaceId}
                  onChange={(e) => setListSpaceId(e.target.value)}
                >
                  {DEVNET_LIVE_SPACES.map((space) => (
                    <option key={space.spaceId} value={space.spaceId}>
                      {space.name} ({space.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div className="shop-field">
                <label htmlFor="list-kind-select" className="field-label">
                  Work Kind
                </label>
                <select
                  id="list-kind-select"
                  className="text-input"
                  value={listKind}
                  onChange={(e) => setListKind(e.target.value as ShrineItemKind)}
                >
                  <option value="Offering">Offering (Candle / Incense / Food)</option>
                  <option value="Relic">Relic (Permanent Core NFT)</option>
                </select>
              </div>
            </div>

            <div className="shop-form-row">
              <div className="shop-field">
                <label htmlFor="list-title-input" className="field-label">
                  Unbranded Title (max 32 chars)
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

              <div className="shop-field shop-field--narrow">
                <label htmlFor="list-usd-input" className="field-label">
                  USD Cost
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
            </div>

            <div className="shop-field">
              <label htmlFor="list-uri-input" className="field-label">
                Metadata / Image URI (https://, ar://, or ipfs://)
              </label>
              <input
                id="list-uri-input"
                type="url"
                maxLength={200}
                className="text-input"
                value={listUri}
                onChange={(e) => setListUri(e.target.value)}
              />
            </div>

            <div className="shop-field">
              <label htmlFor="list-intention-input" className="field-label">
                Crafter Intention Note (belief &amp; craft only)
              </label>
              <textarea
                id="list-intention-input"
                rows={2}
                maxLength={240}
                className="text-input"
                value={listIntention}
                onChange={(e) => setListIntention(e.target.value)}
              />
            </div>

            <div className={`unbranded-check ${validation.valid ? 'is-ok' : 'is-warn'}`} role="status">
              {validation.valid ? (
                <span>Unbranded Rule Check: Passed — clear of brand claims, protected figures, and hype phrasing.</span>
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
                  View Transaction on Devnet Explorer
                </a>
              </div>
            )}

            <button
              type="submit"
              className="btn btn--primary btn--full"
              disabled={listBusy || !validation.valid}
            >
              {listBusy
                ? 'Confirming on Devnet...'
                : connected
                  ? `Publish to Devnet ($${(parsedDrawerCents / 100).toFixed(2)} USD)`
                  : 'Connect Devnet Wallet to Publish'}
            </button>
          </div>

          <aside className="split-preview" aria-label="Artist-first split calculator">
            <h3>The artist-first split</h3>
            <p className="helper-box helper-box--inline">Preview: this split is not in the on-chain program yet.</p>
            <p className="quiet-hint">
              Every sale burns 5% Grace and tithes 5% first. From the remaining 90%, your Creator Share is paid FIRST — verified owners split only from the remaining platform slice.
            </p>

            <span className="field-label">Your Artist Band</span>
            <div className="split-pills" role="group" aria-label="Artist lifetime band">
              {SALES_TIER_CHOICES.map((tier) => (
                <button
                  key={tier.label}
                  type="button"
                  className={`tab-btn tab-btn--sm${simSalesUsd === tier.usd ? ' tab-btn--active' : ''}`}
                  onClick={() => setSimSalesUsd(tier.usd)}
                >
                  {tier.label}
                </button>
              ))}
            </div>

            <span className="field-label">Destination Space Verification</span>
            <div className="split-pills" role="group" aria-label="Owner stage">
              {OWNER_STAGE_CHOICES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`tab-btn tab-btn--sm${simOwnerStage === st.id ? ' tab-btn--active' : ''}`}
                  onClick={() => setSimOwnerStage(st.id)}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="split-bar" aria-label="Percent split bar">
              <span
                className="split-bar__seg split-bar__seg--artist"
                style={{ width: `${splitPreview.artistPct}%` }}
                title={`Crafter ${splitPreview.artistPct}%`}
              />
              <span
                className="split-bar__seg split-bar__seg--owner"
                style={{ width: `${splitPreview.ownerPct}%` }}
                title={`Space Owner ${splitPreview.ownerPct}%`}
              />
              <span
                className="split-bar__seg split-bar__seg--platform"
                style={{ width: `${splitPreview.platformPct}%` }}
                title={`Platform ${splitPreview.platformPct}%`}
              />
              <span
                className="split-bar__seg split-bar__seg--burn"
                style={{ width: `${splitPreview.burnPct + splitPreview.tithePct}%` }}
                title="Burn + Tithe 10%"
              />
            </div>

            <ul className="split-legend">
              <li>
                <span><i className="split-swatch split-swatch--artist" />Crafter ({splitPreview.artistTierLabel})</span>
                <strong>{splitPreview.artistPct}% (${(splitPreview.artistCents / 100).toFixed(2)})</strong>
              </li>
              <li>
                <span><i className="split-swatch split-swatch--owner" />Verified Owner</span>
                <strong>{splitPreview.ownerPct}% (${(splitPreview.ownerCents / 100).toFixed(2)})</strong>
              </li>
              <li>
                <span><i className="split-swatch split-swatch--platform" />Open Shop Platform</span>
                <strong>{splitPreview.platformPct}% (${(splitPreview.platformCents / 100).toFixed(2)})</strong>
              </li>
              <li>
                <span><i className="split-swatch split-swatch--burn" />5% Burn + 5% Tithe</span>
                <strong>10% (${((splitPreview.burnCents + splitPreview.titheCents) / 100).toFixed(2)})</strong>
              </li>
            </ul>
          </aside>
        </form>
      </section>
    </div>
  );
}
