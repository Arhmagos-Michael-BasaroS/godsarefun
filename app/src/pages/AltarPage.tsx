import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import { ShareCardModal } from '../components/ShareCardModal';
import { SpaceLookBar, useBrightness, useQuality, useSpaceLook } from '../components/SpaceLookBar';
import { SceneHoverLabel, SceneToast, SpaceInspector, useSceneInspector } from '../components/SpaceInspector';
import { orMissing } from '../lib/missingFile';
import { SHOWCASE_ALTARS } from '../lib/spaceLook';
import { altarCentre } from '../scene/hero';
import { DEVNET_RELICS_COLLECTION } from '../config/shrine';
import { isValidSolanaAddress, shortenAddress } from '../config/solana';
import { computeAltarPowerSummary } from '../lib/arena';
import { readVigilStreak } from '../lib/streak';
import { readTryOn } from '../lib/tryOn';
import { fetchCoreAssetsByOwner, type AltarHoldingEntry } from '../lib/shrineClient';
import type { AltarRelicItem } from '../scene/types';

const LazyAltarScene = lazy(
  orMissing(() => import('../scene/ShrineWebGPUScene').then((mod) => ({ default: mod.AltarScene })))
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
    name: 'Artifact of the Singularity',
    slot: 'relic',
    tierValue: 25,
    relicType: 'artifact',
    design: { id: 'demo-orb', kind: 'relic', catalogId: 'singularity_artifact' },
  },
];

export function AltarPage() {
  const { wallet = 'demo' } = useParams<{ wallet: string }>();
  const [searchParams] = useSearchParams();
  const showcase = wallet === 'demo' ? SHOWCASE_ALTARS.find((a) => a.id === searchParams.get('showcase')) : undefined;
  const [look, setLook, lookChanged] = useSpaceLook(showcase ? `altar:${showcase.id}` : `altar:${wallet}`, showcase && { styleId: showcase.styleId });
  const [brightness, setBrightness] = useBrightness();
  const [quality, setQuality] = useQuality();
  const altarHero = useMemo(() => altarCentre(wallet, look.styleId), [wallet, look.styleId]);
  const scene = useSceneInspector(setLook, look.decor);
  const { connection } = useConnection();
  const { connected, publicKey } = useWallet();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [holdings, setHoldings] = useState<AltarHoldingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isDemo = wallet === 'demo';

  // A link from the shop asks for one piece ("Try it on the demo Altar"): it takes its place once, then the visitor goes on.
  const asked = isDemo && !showcase ? searchParams.get('try') : null;
  const { tryDecor, showToast } = scene;
  const tried = useRef<string | null>(null);
  useEffect(() => {
    const piece = readTryOn(asked);
    if (!piece || tried.current === asked) return;
    tried.current = asked;
    tryDecor(piece.slot, piece.id);
    showToast(`${piece.name} takes its place on the demo Altar.`, 12_000); // until its model is here: a fresh visit needs about 9 s
  }, [asked, tryDecor, showToast]);
  const walletValid = isDemo || isValidSolanaAddress(wallet);

  const loadHoldings = useCallback(
    async (targetWallet: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const entries = await fetchCoreAssetsByOwner(
          connection,
          new PublicKey(targetWallet),
          DEVNET_RELICS_COLLECTION
        );
        setHoldings(entries);
      } catch (err) {
        setHoldings([]);
        setLoadError(
          err instanceof Error ? err.message : 'Could not fetch devnet Core NFT holdings.'
        );
      } finally {
        setLoading(false);
      }
    },
    [connection]
  );

  useEffect(() => {
    if (isDemo || !walletValid) {
      setHoldings([]);
      return;
    }
    void loadHoldings(wallet);
  }, [isDemo, wallet, walletValid, reloadNonce, loadHoldings]);

  const displayLabel = useMemo(() => {
    if (isDemo) return 'Demo Altar Preview';
    if (!walletValid) return 'Invalid Altar Address';
    return shortenAddress(wallet, 6, 6);
  }, [isDemo, wallet, walletValid]);

  const relicsToShow = useMemo<AltarRelicItem[]>(() => {
    if (isDemo) {
      return DEMO_RELICS;
    }
    return holdings.map((entry) => entry.item);
  }, [isDemo, holdings]);

  const powerSummary = useMemo(
    () => computeAltarPowerSummary(relicsToShow, 'wallet'),
    [relicsToShow]
  );
  const streak = useMemo(() => readVigilStreak(), []);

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
    <div className="page-container page-container--space">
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
            <LazyAltarScene wallet={displayLabel} relics={relicsToShow} hero={altarHero} brightness={brightness} quality={quality} styleId={look.styleId} renderAppearance={look.renderAppearance} cosmeticLoadout={look.decor} onHoverChange={scene.setHover} onInspect={scene.setInfo} inspectOpen={scene.info !== null} onToast={scene.showToast} />
          </Suspense>

          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className="pill pill--subtle">{showcase ? 'Showcase · made by Our team' : 'My Altar'}</span>
              <h1 className="stage-title">{displayLabel}</h1>
            </div>
            <div className="stage-top-actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setShareOpen(true)}
              >
                Share Card
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setDrawerOpen(true)}
              >
                Temple mechanics ?
              </button>
            </div>
          </div>

          <div className="stage-overlay stage-overlay--bottom">
            <span className="pill">Core NFTs displayed: {relicsToShow.length}</span>
          </div>

          <SceneToast message={scene.toast} />
          <SpaceInspector info={scene.info} onClose={scene.close} spaceWord="Altar" decorNow={look.decor} onTryDecor={scene.tryDecor} />
        </div>
        <SceneHoverLabel hover={scene.info ? null : scene.hover} />

        <SpaceLookBar kind="altar" look={look} onChange={setLook} changed={lookChanged} brightness={brightness} onBrightness={setBrightness} quality={quality} onQuality={setQuality} />

        <aside className="shrine-hud" aria-label="My Altar holdings">
          <div className="hud-section__head">
            <h2>Collected Offerings &amp; Relics</h2>
            {!isDemo && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={loading}
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                {loading ? 'Loading...' : 'Refresh'}
              </button>
            )}
          </div>

          <p className="hud-copy">
            {isDemo
              ? 'Previewing a sample Altar with three Core NFT artifacts. Connect your devnet wallet to open your own Altar.'
              : 'Metaplex Core NFTs held by this devnet wallet inside the godsare.fun Relics collection.'}
          </p>

          <div className="onchain-stats-grid" aria-label="Altar Power Summary">
            <div className="stat-tile">
              <span className="stat-tile__label">Grace Force (GGF)</span>
              <span className="stat-tile__value">{powerSummary.ggf.toLocaleString('en-US')}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile__label">Prayer Power (PP)</span>
              <span className="stat-tile__value">{powerSummary.prayerPower.toLocaleString('en-US')}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile__label">Astral Tier</span>
              <span className="stat-tile__value">
                {powerSummary.astralTierLabel} · {powerSummary.astralPerHour.toFixed(1)}/hr
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile__label">Vigil Streak</span>
              <span className="stat-tile__value">
                {streak.currentStreak}d · {streak.embers} Embers
              </span>
            </div>
          </div>
          <p className="quiet-hint">
            Astral is non-convertible devotion credit calculated from your Altar&apos;s relics.
          </p>

          {loading && (
            <div className="catalog-list" aria-busy="true">
              <div className="omen-card">
                <div className="skeleton-line skeleton-line--short" />
                <div className="skeleton-line" />
              </div>
            </div>
          )}

          {!loading && isDemo && (
            <div className="catalog-list">
              {DEMO_RELICS.map((relic) => (
                <div key={relic.id} className="catalog-item">
                  <div>
                    <div className="catalog-item__title">{relic.name}</div>
                    <div className="catalog-item__meta">
                      Slot: {relic.slot} · GGF tier {relic.tierValue}
                    </div>
                  </div>
                  <span className="pill pill--subtle">Preview</span>
                </div>
              ))}
            </div>
          )}

          {!loading && !isDemo && holdings.length > 0 && (
            <div className="catalog-list">
              {holdings.map((entry) => (
                <div key={entry.item.id} className="catalog-item">
                  {entry.item.imageUri && (
                    <img src={entry.item.imageUri} alt="" className="catalog-item__thumb" loading="lazy" />
                  )}
                  <div className="catalog-item__body">
                    <div className="catalog-item__title">{entry.asset.name}</div>
                    <div className="catalog-item__meta">
                      {entry.item.keepsake ?? `Slot: ${entry.item.slot}`} · {shortenAddress(entry.asset.pubkey.toBase58(), 4, 4)}
                    </div>
                  </div>
                  <a
                    href={entry.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--secondary btn--sm"
                  >
                    Explorer ↗
                  </a>
                </div>
              ))}
            </div>
          )}

          {!loading && !isDemo && holdings.length === 0 && (
            <div className="helper-box">
              <span>
                {loadError
                  ? `Could not load Core NFT holdings (${loadError}).`
                  : 'No kept offerings or relics found in this devnet wallet yet.'}
              </span>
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
      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        defaultBadges={['altar_owner', 'repost_herald']}
        input={{
          spaceKind: 'altar',
          title: displayLabel,
          subtitle: 'Collected Metaplex Core relics and daily vigil streak',
          statPrimaryLabel: 'Grace Force',
          statPrimaryValue: `${powerSummary.ggf.toLocaleString('en-US')} GGF`,
          statSecondaryLabel: 'Astral Tier',
          statSecondaryValue: `${powerSummary.astralTierLabel} · ${powerSummary.astralPerHour.toFixed(1)}/hr`,
          streakText: `${streak.currentStreak}d · ${streak.embers} Embers`,
          routePath: isDemo ? '/a/demo' : `/a/${wallet}`,
        }}
      />
      <DevnetWalletModal open={walletModalOpen} onClose={() => setWalletModalOpen(false)} />
    </div>
  );
}
