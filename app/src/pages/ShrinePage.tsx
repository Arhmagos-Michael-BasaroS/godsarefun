import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { AttributionBadge } from '../components/AttributionBadge';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import {
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  shortenAddress,
} from '../config/solana';
import {
  fetchShrineMarketSky,
  fetchShrineOmens,
  fetchSolUsdQuote,
  formatCompactUsd,
  formatUsdToSol,
} from '../lib/workerApi';
import type { ShrineSceneProps, SkyWeather } from '../scene/types';
import type { ShrineMarketSky, SolUsdQuote } from '../types/api';
import { resolveAuthorityState, type OmensResponse } from '../types/omens';

const LazyShrineScene = lazy(() =>
  import('../scene/ShrineScene').then((mod) => ({ default: mod.ShrineScene }))
);

type ShrineTab = 'omens' | 'pray' | 'offer';
type MintDisposition = 'keep' | 'gift';

interface CatalogEntry {
  id: string;
  label: string;
  slot: 'candle' | 'incense' | 'talisman' | 'relic';
  usdCost: number;
  kind: 'offering' | 'relic';
  effect: string;
  tint: string;
}

const SHRINE_CATALOG: readonly CatalogEntry[] = [
  {
    id: 'wax-candle',
    label: 'Vigil Wax Candle',
    slot: 'candle',
    usdCost: 1,
    kind: 'offering',
    effect: 'flame.gold',
    tint: '#ffd166',
  },
  {
    id: 'lotus-incense',
    label: 'Cedar & Lotus Incense',
    slot: 'incense',
    usdCost: 3,
    kind: 'offering',
    effect: 'smoke.sandalwood',
    tint: '#a78bfa',
  },
  {
    id: 'guardian-talisman',
    label: 'Long Tail Talisman Relic',
    slot: 'talisman',
    usdCost: 12,
    kind: 'relic',
    effect: 'sparkle.gold+halo',
    tint: '#f59e0b',
  },
  {
    id: 'blessing-scroll',
    label: 'Sanctuary Blessing Scroll',
    slot: 'relic',
    usdCost: 25,
    kind: 'relic',
    effect: 'sparkle.gold',
    tint: '#38bdf8',
  },
];

const DEFAULT_WEATHER: SkyWeather = {
  momentum: 0.15,
  liquidityDepth: 0.45,
  mood: 'calm',
  volatility: 0.18,
  ridge: [0.35, 0.48, 0.44, 0.62, 0.58],
};

function authorityLabel(state: 'revoked' | 'active' | 'unknown', authority: string | null): string {
  if (state === 'revoked') return 'Revoked';
  if (state === 'active') return `Active (${authority ? shortenAddress(authority, 4, 4) : 'Set'})`;
  return 'Unknown — could not verify';
}

export function ShrinePage() {
  const { mint = '' } = useParams<{ mint: string }>();
  const { connected, publicKey } = useWallet();

  const [activeTab, setActiveTab] = useState<ShrineTab>('omens');
  const [lanternCount, setLanternCount] = useState<number>(3);
  const [prayerText, setPrayerText] = useState('');
  const [disposition, setDisposition] = useState<MintDisposition>('keep');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const [omensData, setOmensData] = useState<OmensResponse | null>(null);
  const [omensLoading, setOmensLoading] = useState(false);
  const [omensError, setOmensError] = useState<string | null>(null);

  const [marketSky, setMarketSky] = useState<ShrineMarketSky | null>(null);
  const [solUsd, setSolUsd] = useState<SolUsdQuote | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [previewOfferings, setPreviewOfferings] = useState<NonNullable<ShrineSceneProps['offerings']>>([]);
  const [previewRelics, setPreviewRelics] = useState<NonNullable<ShrineSceneProps['giftedRelics']>>([]);

  const mintValid = isValidSolanaAddress(mint);

  const knownMeta = useMemo(
    () => SAMPLE_TOKEN_SHRINES.find((item) => item.mint === mint),
    [mint]
  );

  const loadShrineData = useCallback(async (targetMint: string, signal: AbortSignal) => {
    setOmensLoading(true);
    setOmensError(null);

    const [omensResult, skyResult, solResult] = await Promise.allSettled([
      fetchShrineOmens(targetMint, signal),
      fetchShrineMarketSky(targetMint, signal),
      fetchSolUsdQuote(signal),
    ]);

    if (signal.aborted) return;

    if (omensResult.status === 'fulfilled') {
      setOmensData(omensResult.value);
    } else {
      setOmensData(null);
      setOmensError(
        omensResult.reason instanceof Error
          ? omensResult.reason.message
          : 'Unable to load Omens right now.'
      );
    }

    if (skyResult.status === 'fulfilled') {
      setMarketSky(skyResult.value);
    } else {
      setMarketSky(null);
    }

    if (solResult.status === 'fulfilled') {
      setSolUsd(solResult.value);
    } else {
      setSolUsd(null);
    }

    setOmensLoading(false);
  }, []);

  useEffect(() => {
    if (!mintValid) return undefined;
    const controller = new AbortController();
    void loadShrineData(mint, controller.signal);
    return () => controller.abort();
  }, [mint, mintValid, reloadNonce, loadShrineData]);

  const displaySymbol =
    omensData?.symbol || marketSky?.symbol || knownMeta?.symbol || shortenAddress(mint || 'TOKEN', 4, 4);
  const displayName = omensData?.name || marketSky?.name || knownMeta?.name || 'Token Shrine';

  const weather: SkyWeather = useMemo(() => {
    if (marketSky?.weather) {
      return marketSky.weather;
    }
    return {
      ...DEFAULT_WEATHER,
      mood: knownMeta?.mood ?? 'aurora',
    };
  }, [marketSky, knownMeta]);

  const mintAuth = useMemo(
    () => resolveAuthorityState(omensData?.authorities, 'mint'),
    [omensData]
  );
  const freezeAuth = useMemo(
    () => resolveAuthorityState(omensData?.authorities, 'freeze'),
    [omensData]
  );

  if (!mintValid) {
    return (
      <div className="page-container">
        <section className="hero-panel">
          <h1>Invalid Token Address</h1>
          <p className="hero-panel__subtitle">
            &ldquo;{mint}&rdquo; is not a valid base58 Solana mint address. Paste a valid token
            address on the home page to inspect its Omens and Shrine.
          </p>
          <Link to="/" className="btn btn--primary">
            Back to Token Shrines
          </Link>
        </section>
      </div>
    );
  }

  const handlePrayerPreview = () => {
    setLanternCount((prev) => Math.min(30, prev + 1));
    const trimmed = prayerText.trim();
    setPrayerText('');
    setStatusNote(
      connected
        ? `Lantern lit${trimmed ? ` ("${trimmed}")` : ''}. First on-chain prayer opens this Shrine in one devnet transaction once the Shrine program attaches.`
        : 'Preview lantern lit locally. Connect a devnet wallet to record your daily prayer on-chain.'
    );
  };

  const handleOfferPreview = (entry: CatalogEntry) => {
    const modeLabel =
      entry.kind === 'offering'
        ? disposition === 'keep'
          ? 'Keep unlit on My Altar'
          : 'Offer (burns on Shrine and leaves an ember)'
        : disposition === 'keep'
          ? 'Keep Relic on My Altar'
          : 'Gift Relic to this Shrine';

    if (disposition === 'gift') {
      if (entry.kind === 'offering') {
        setPreviewOfferings((prev) => [
          ...prev.slice(-23),
          {
            id: `${entry.id}-${Date.now()}`,
            design: {
              id: entry.id,
              kind: entry.slot === 'incense' ? 'incense' : 'candle',
              effect: entry.effect,
              tint: entry.tint,
            },
            giver: publicKey ? shortenAddress(publicKey.toBase58(), 4, 4) : 'Guest',
            litAtMs: Date.now(),
            lifetimeSec: 3600,
          },
        ]);
      } else {
        setPreviewRelics((prev) => [
          ...prev.slice(-3),
          {
            id: `${entry.id}-${Date.now()}`,
            name: entry.label,
            slot: entry.slot,
            tierValue: entry.usdCost,
            relicType: entry.slot === 'talisman' ? 'talisman' : 'artifact',
          },
        ]);
      }
    }

    if (!connected) {
      setWalletModalOpen(true);
      setStatusNote(
        `Connect a devnet wallet to mint "${entry.label}" (${modeLabel}).`
      );
      return;
    }

    const solEstimate = formatUsdToSol(entry.usdCost, solUsd?.usdPerSol ?? null);
    setStatusNote(
      `Prepared "${entry.label}" ($${entry.usdCost} USD${solEstimate ? ` · ${solEstimate}` : ''} in devnet SOL · ${modeLabel}).`
    );
  };

  return (
    <div className="page-container">
      <div className="shrine-layout">
        <div className="shrine-stage">
          <Suspense
            fallback={
              <div className="scene-fallback" role="status">
                <div className="scene-fallback__glyph" aria-hidden="true">
                  ⛩️
                </div>
                <p className="scene-fallback__title">Illuminating ${displaySymbol} Shrine...</p>
                <p className="scene-fallback__sub">Streaming 3D sanctuary scene</p>
              </div>
            }
          >
            <LazyShrineScene
              mint={mint}
              symbol={displaySymbol}
              weather={weather}
              lanternCount={lanternCount}
              activeEmbers={previewOfferings.length}
              emblemUri={marketSky?.emblemUri}
              offerings={previewOfferings}
              giftedRelics={previewRelics}
            />
          </Suspense>

          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className="pill pill--subtle">Token Shrine</span>
              <h1 className="stage-title">
                ${displaySymbol} · {displayName}
              </h1>
              <code className="mint-chip">{mint}</code>
              {marketSky && (
                <div className="stage-market-pills">
                  <span className="pill pill--subtle">
                    Depth: {formatCompactUsd(marketSky.liquidityUsd)}
                  </span>
                  <span className="pill pill--subtle">
                    24h Vol: {formatCompactUsd(marketSky.volume24hUsd)}
                  </span>
                </div>
              )}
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
            <AttributionBadge
              meta={marketSky?.meta}
              updatedAtIso={omensData?.attribution.updatedAtIso}
              pendingText="Data by Coingecko API · live sky"
            />
            <span className="pill">Vigil lanterns lit: {lanternCount}</span>
          </div>
        </div>

        <aside className="shrine-hud" aria-label="Shrine interactions">
          <p className="notice-banner">
            A Shrine&apos;s Grace is its own devnet coin, never the real token it honors.
          </p>

          <div className="tab-strip" role="tablist" aria-label="Shrine sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'omens'}
              className={`tab-btn${activeTab === 'omens' ? ' tab-btn--active' : ''}`}
              onClick={() => setActiveTab('omens')}
            >
              Omens
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pray'}
              className={`tab-btn${activeTab === 'pray' ? ' tab-btn--active' : ''}`}
              onClick={() => setActiveTab('pray')}
            >
              Pray
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'offer'}
              className={`tab-btn${activeTab === 'offer' ? ' tab-btn--active' : ''}`}
              onClick={() => setActiveTab('offer')}
            >
              Offer / Relics
            </button>
          </div>

          {activeTab === 'omens' && (
            <div className="hud-section" role="tabpanel">
              <div className="hud-section__head">
                <h2>Three Plain-English Omens</h2>
                <AttributionBadge
                  meta={marketSky?.meta}
                  updatedAtIso={omensData?.attribution.updatedAtIso}
                />
              </div>

              <div className="authority-bar">
                <div className={`authority-chip authority-chip--${mintAuth.state}`}>
                  <span>Mint Authority:</span>
                  <strong>{authorityLabel(mintAuth.state, mintAuth.authority)}</strong>
                </div>
                <div className={`authority-chip authority-chip--${freezeAuth.state}`}>
                  <span>Freeze Authority:</span>
                  <strong>{authorityLabel(freezeAuth.state, freezeAuth.authority)}</strong>
                </div>
              </div>
              <p className="quiet-hint">
                Freeze authority affects holdings of this specific token only, never your whole
                wallet.
              </p>

              {omensLoading && (
                <div className="omen-list" aria-busy="true" aria-label="Loading Omens">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="omen-card">
                      <div className="skeleton-line skeleton-line--short" />
                      <div className="skeleton-line" />
                    </div>
                  ))}
                </div>
              )}

              {!omensLoading && omensData && (
                <div className="omen-list">
                  {omensData.cards.map((card) => (
                    <article key={card.id} className={`omen-card omen-card--${card.severity}`}>
                      <div className="omen-card__head">
                        <strong>{card.title}</strong>
                        <span className="pill pill--subtle">{card.source}</span>
                      </div>
                      <p className="omen-card__headline">{card.headline}</p>
                      <ul className="omen-card__details">
                        {card.details.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
              )}

              {!omensLoading && !omensData && (
                <div className="helper-box">
                  <span>
                    {omensError
                      ? `Live Omen data could not be loaded (${omensError}).`
                      : 'Live Omen data is unavailable right now.'}
                  </span>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setReloadNonce((n) => n + 1)}
                  >
                    Retry Omens Check
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'pray' && (
            <div className="hud-section" role="tabpanel">
              <h2>Daily Prayer Lantern</h2>
              <p className="hud-copy">
                Once per day per Shrine, light a lantern to receive devnet Effort Grace from the
                Effort Reserve and non-convertible Astral.
              </p>
              <p className="quiet-hint">
                First prayer or offering opens this Shrine on Solana devnet in the same transaction.
              </p>
              <label htmlFor="prayer-note-input" className="field-label">
                Prayer message (optional)
              </label>
              <input
                id="prayer-note-input"
                type="text"
                maxLength={80}
                className="text-input"
                value={prayerText}
                onChange={(e) => setPrayerText(e.target.value)}
                placeholder="Write a short intention for this Shrine..."
              />
              <button
                type="button"
                className="btn btn--primary btn--full"
                onClick={handlePrayerPreview}
              >
                Light a Prayer Lantern
              </button>
              {!connected && (
                <div className="helper-box">
                  <span>Connect a Solana devnet wallet and grab test SOL to pray on-chain.</span>
                  <div className="helper-box__actions">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => setWalletModalOpen(true)}
                    >
                      Connect Wallet &amp; Devnet Faucet
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'offer' && (
            <div className="hud-section" role="tabpanel">
              <div className="hud-section__head">
                <h2>Offerings &amp; Relics (Core NFTs)</h2>
                <AttributionBadge meta={solUsd?.meta} pendingText="Data by Coingecko API · SOL/USD" />
              </div>
              <p className="hud-copy">
                Costs are listed in USD and settled in devnet SOL. Choose whether to keep the Core
                NFT on My Altar or offer/gift it to this Shrine.
              </p>
              <p className="quiet-hint">
                First prayer or offering opens this Shrine on Solana devnet in the same transaction.
              </p>

              <div className="disposition-toggle" role="group" aria-label="Core NFT disposition">
                <button
                  type="button"
                  className={`tab-btn${disposition === 'keep' ? ' tab-btn--active' : ''}`}
                  onClick={() => setDisposition('keep')}
                >
                  Keep on My Altar
                </button>
                <button
                  type="button"
                  className={`tab-btn${disposition === 'gift' ? ' tab-btn--active' : ''}`}
                  onClick={() => setDisposition('gift')}
                >
                  Offer / Gift to Shrine
                </button>
              </div>

              <div className="catalog-list">
                {SHRINE_CATALOG.map((item) => {
                  const solEstimate = formatUsdToSol(item.usdCost, solUsd?.usdPerSol ?? null);
                  return (
                    <div key={item.id} className="catalog-item">
                      <div>
                        <div className="catalog-item__title">{item.label}</div>
                        <div className="catalog-item__meta">
                          {item.kind === 'offering' ? 'Offering Core NFT' : 'Relic Core NFT'} · $
                          {item.usdCost} USD
                          {solEstimate ? ` (${solEstimate} devnet)` : ' (devnet SOL)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleOfferPreview(item)}
                      >
                        {disposition === 'keep'
                          ? 'Keep'
                          : item.kind === 'offering'
                            ? 'Offer'
                            : 'Gift'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {statusNote && (
            <p className="status-banner" role="status">
              {statusNote}
            </p>
          )}

          <div className="hud-footer-links">
            <Link to={publicKey ? `/a/${publicKey.toBase58()}` : '/a/demo'} className="link-muted">
              View My Altar →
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
