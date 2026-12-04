import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import { isValidSolanaAddress, shortenAddress } from '../config/solana';
import type { AltarRelicItem } from '../scene/types';

const LazyAltarScene = lazy(() =>
  import('../scene/AltarScene').then((mod) => ({ default: mod.AltarScene }))
);

const DEMO_RELICS: AltarRelicItem[] = [
  {
    id: 'demo-scroll',
    name: 'Dawn Blessing Scroll',
    slot: 'talisman',
    tierValue: 10,
    relicType: 'blessing_scroll',
  },
  {
    id: 'demo-incense',
    name: 'Obsidian Lotus Incense',
    slot: 'incense',
    tierValue: 5,
    design: { id: 'demo-incense', kind: 'incense', tint: '#a78bfa' },
  },
  {
    id: 'demo-orb',
    name: 'Long Tail Relic Orb',
    slot: 'relic',
    tierValue: 25,
    relicType: 'artifact',
  },
];

export function AltarPage() {
  const { wallet = 'demo' } = useParams<{ wallet: string }>();
  const { connected, publicKey } = useWallet();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const isDemo = wallet === 'demo';
  const walletValid = isDemo || isValidSolanaAddress(wallet);

  const displayLabel = useMemo(() => {
    if (isDemo) return 'Demo Altar Preview';
    if (!walletValid) return 'Invalid Altar Address';
    return shortenAddress(wallet, 6, 6);
  }, [isDemo, wallet, walletValid]);

  const relicsToShow = useMemo<AltarRelicItem[]>(() => {
    if (isDemo) {
      return DEMO_RELICS;
    }
    return [];
  }, [isDemo]);

  if (!walletValid) {
    return (
      <div className="page-container">
        <section className="hero-panel">
          <h1>Invalid Wallet Address</h1>
          <p className="hero-panel__subtitle">
            &ldquo;{wallet}&rdquo; is not a valid Solana devnet wallet address.
          </p>
          <div className="shrine-card__actions">
            <Link to="/a/demo" className="btn btn--secondary">
              Open Demo Altar
            </Link>
            <Link to="/" className="btn btn--primary">
              Browse Token Shrines
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="shrine-layout">
        <div className="shrine-stage">
          <Suspense
            fallback={
              <div className="scene-fallback" role="status">
                <div className="scene-fallback__glyph" aria-hidden="true">
                  🏮
                </div>
                <p className="scene-fallback__title">Preparing My Altar...</p>
                <p className="scene-fallback__sub">Streaming 3D sanctuary scene</p>
              </div>
            }
          >
            <LazyAltarScene wallet={displayLabel} relics={relicsToShow} />
          </Suspense>

          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className="pill pill--subtle">My Altar</span>
              <h1 className="stage-title">{displayLabel}</h1>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setDrawerOpen(true)}
            >
              Temple mechanics ?
            </button>
          </div>

          <div className="stage-overlay stage-overlay--bottom">
            <span className="pill">Core NFTs displayed: {relicsToShow.length}</span>
          </div>
        </div>

        <aside className="shrine-hud" aria-label="My Altar holdings">
          <h2>Collected Offerings &amp; Relics</h2>
          <p className="hud-copy">
            {isDemo
              ? 'Previewing a sample Altar with three Core NFT artifacts. Connect your devnet wallet to open your own Altar.'
              : 'Kept offerings and relics held by this devnet wallet appear on your Altar shelf.'}
          </p>

          {relicsToShow.length > 0 ? (
            <div className="catalog-list">
              {relicsToShow.map((relic) => (
                <div key={relic.id} className="catalog-item">
                  <div>
                    <div className="catalog-item__title">{relic.name}</div>
                    <div className="catalog-item__meta">
                      Slot: {relic.slot} · GGF tier {relic.tierValue}
                    </div>
                  </div>
                  <span className="pill pill--subtle">On Altar</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="helper-box">
              <span>No kept offerings or relics found in this Altar yet.</span>
              <Link to="/" className="btn btn--secondary btn--sm">
                Explore Token Shrines
              </Link>
            </div>
          )}

          <div className="helper-box">
            {connected && publicKey ? (
              <>
                <span>Connected: {shortenAddress(publicKey.toBase58(), 5, 5)}</span>
                <div className="helper-box__actions">
                  {wallet !== publicKey.toBase58() && (
                    <Link to={`/a/${publicKey.toBase58()}`} className="btn btn--primary btn--sm">
                      Go to My Connected Altar
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setWalletModalOpen(true)}
                  >
                    Devnet Balance &amp; Faucet
                  </button>
                </div>
              </>
            ) : (
              <>
                <span>Browse freely or connect your devnet wallet anytime.</span>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => setWalletModalOpen(true)}
                >
                  Connect Devnet Wallet &amp; Faucet
                </button>
              </>
            )}
          </div>

          <div className="hud-footer-links">
            <Link to="/" className="link-muted">
              ← Back to Token Shrines
            </Link>
            <button
              type="button"
              className="link-muted link-btn"
              onClick={() => setDrawerOpen(true)}
            >
              Temple mechanics ?
            </button>
          </div>
        </aside>
      </div>

      <MechanicsDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <DevnetWalletModal open={walletModalOpen} onClose={() => setWalletModalOpen(false)} />
    </div>
  );
}
