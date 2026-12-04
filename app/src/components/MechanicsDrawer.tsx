import { useEffect } from 'react';

interface MechanicsDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Progressive-disclosure drawer housing advanced economy formulas and terminology
 * (`TP`, `GGF`, `PP`, `Astral`, fixed-supply Reserve) away from newcomer onboarding.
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
            <h3>One Unified Core NFT Path (Offerings &amp; Relics)</h3>
            <p>
              Every candle, incense bundle, talisman, and relic is minted as a Metaplex Core NFT.
              When making an offering you choose <strong>Keep</strong> (unlit collectible on your
              Altar) or <strong>Offer / Gift</strong> (illuminates the Shrine and remains as a
              commemorative ember).
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Fixed-Supply Grace &amp; Effort Reserve</h3>
            <p>
              Each space launches with a fixed Grace supply paired with an Effort Reserve PDA. Daily
              prayers draw devnet Effort Grace from the reserve rather than minting unbacked
              supply. Unvested Effort Grace is dedicated exclusively to burn-only Shrine items.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>Temple Power (TP)</h3>
            <p>
              Permanent display standing for a Shrine, computed from USD-settled primary offerings
              via the Coingecko SOL/USD rate, daily prayers received, and the capped keeper booster.
            </p>
          </section>

          <section className="mechanic-card">
            <h3>God&apos;s Grace Force (GGF) &amp; Prayer Power (PP)</h3>
            <p>
              Relics held on My Altar carry a fixed GGF tier captured at mint, granting
              non-convertible Astral over time. Ten percent of GGF adds to your Prayer Power (base
              weight: wallet 1 · social 3 · proof-of-personhood 30) across a 7-day time-weighted
              allocation.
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
