import { useEffect } from 'react';
import { EACH_PERCENT, US_PERCENT, ofHundred } from '../lib/shares';

interface MechanicsDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Progressive-disclosure drawer housing advanced economy mechanics away from
 * newcomer onboarding while keeping public copy compliant with Freeze v1.10/v1.11.
 */
export function MechanicsDrawer({ open, onClose }: MechanicsDrawerProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mechanics-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-panel__header">
          <h2 id="mechanics-drawer-title">Temple mechanics ?</h2>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            aria-label="Close Temple mechanics drawer"
          >
            Close
          </button>
        </div>

        <div className="drawer-panel__body">
          <section className="mechanic-card">
            <h3>Shrines Open on First Use</h3>
            <p>
              Reading Omens and viewing the market sky need no on-chain Shrine account. If a Token
              Shrine is not open yet, your first prayer or offering opens it on Solana devnet in
              the same transaction.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Mint &amp; Freeze Authority Omens</h3>
            <p>
              Mint authority indicates whether more supply of that token can still be created.
              Freeze authority indicates whether holdings of that specific token can be frozen
              (never your whole wallet). Unknown checks are always flagged plainly.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>One Unified Core NFT Path (Offerings &amp; Relics)</h3>
            <p>
              Every candle, incense bundle, talisman, and relic is minted as a Metaplex Core NFT.
              When making an offering you choose <strong>Keep</strong> (unlit collectible on your
              Altar) or <strong>Offer / Gift</strong> (illuminates the Shrine and remains as a
              commemorative ember).
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Where Your Payment Goes</h3>
            <p>
              The cost You see is the whole cost, plus Solana&apos;s network cost. Of every $100, {ofHundred(EACH_PERCENT)} goes
              to the artist, {ofHundred(EACH_PERCENT)} to the keeper of the space, and {ofHundred(US_PERCENT)} to Us. It&apos;s
              the same in every Temple, Shrine and memorial. In a Temple or a Shrine, the artist is paid in SOL in the same
              moment as the sale. Today We keep all open spaces.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Fixed-Supply Grace &amp; Effort Reserve</h3>
            <p>
              Each space launches with a fixed Grace supply paired with an Effort Reserve PDA.
              Daily prayers stream devnet Effort Grace from the reserve rather than creating
              unbacked supply. Unvested Effort Grace is dedicated exclusively to burn-only Shrine
              items.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Temple Power (TP), GGF &amp; Prayer Power (PP)</h3>
            <p>
              Temple Power reflects USD-settled primary offerings, daily prayers received, and the
              capped keeper booster. Relics held on My Altar carry a fixed God&apos;s Grace Force
              (GGF) tier captured at mint, adding 10% to your Prayer Power (base weight: wallet 1 ·
              social 3 · proof-of-personhood 30) across a 7-day time-weighted allocation.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Astral</h3>
            <p>
              Final, non-convertible devotion credit used for Shrine progression, Altar ranks, and
              future Reliquary keys.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
