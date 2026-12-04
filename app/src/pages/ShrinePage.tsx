import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import {
  DEVNET_FAUCET_URL,
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  shortenAddress,
} from '../config/solana';
import { ShrineScene } from '../scene/ShrineScene';
import type { SkyWeather } from '../scene/types';
import type { OmenCard } from '../types/omens';

type ShrineTab = 'omens' | 'pray' | 'offer';
type MintDisposition = 'keep' | 'gift';

interface CatalogEntry {
  id: string;
  label: string;
  slot: string;
  usdTag: string;
  kind: 'offering' | 'relic';
}

const SCAFFOLD_CATALOG: readonly CatalogEntry[] = [
  { id: 'wax-candle', label: 'Vigil Wax Candle', slot: 'candle', usdTag: '$1 USD', kind: 'offering' },
  {
    id: 'lotus-incense',
    label: 'Cedar & Lotus Incense',
    slot: 'incense',
    usdTag: '$3 USD',
    kind: 'offering',
  },
  {
    id: 'guardian-talisman',
    label: 'Long Tail Talisman Relic',
    slot: 'talisman',
    usdTag: '$12 USD',
    kind: 'relic',
  },
];

function buildScaffoldOmens(mint: string): OmenCard[] {
  return [
    {
      id: 'authorities',
      title: 'Mint & Freeze Authorities',
      severity: 'caution',
      headline: 'Awaiting live Solana RPC verification',
      details: [
        `Mint: ${shortenAddress(mint, 6, 6)}`,
        'W2 (/api/omens) reads getParsedAccountInfo directly from Solana RPC.',
      ],
      source: 'solana-rpc',
    },
    {
      id: 'holders',
      title: 'Holders & Supply',
      severity: 'caution',
      headline: 'Holder distribution loads with W1/W2',
      details: [
        'Top-10 holder share and distribution summary appear here once Worker routes connect.',
      ],
      source: 'coingecko',
    },
    {
      id: 'market_health',
      title: 'Pools & 24h Activity',
      severity: 'caution',
      headline: 'Pool age, depth & buy/sell balance pending live feed',
      details: ['Sky weather and aura react automatically to Coingecko OHLCV and liquidity.'],
      source: 'hybrid',
    },
  ];
}

export function ShrinePage() {
  const { mint = '' } = useParams<{ mint: string }>();
  const { connected, publicKey } = useWallet();
  const { setVisible } = useWalletModal();

  const [activeTab, setActiveTab] = useState<ShrineTab>('omens');
  const [lanternCount, setLanternCount] = useState<number>(3);
  const [prayerText, setPrayerText] = useState('');
  const [disposition, setDisposition] = useState<MintDisposition>('keep');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const mintValid = isValidSolanaAddress(mint);

  const knownMeta = useMemo(
    () => SAMPLE_TOKEN_SHRINES.find((item) => item.mint === mint),
    [mint]
  );

  const displaySymbol = knownMeta?.symbol ?? shortenAddress(mint || 'TOKEN', 4, 4);
  const displayName = knownMeta?.name ?? 'Token Shrine';

  const weather: SkyWeather = useMemo(
    () => ({
      momentum: 0.25,
      liquidityDepth: 0.65,
      mood: knownMeta?.mood ?? 'aurora',
    }),
    [knownMeta]
  );

  const scaffoldOmens = useMemo(() => buildScaffoldOmens(mint), [mint]);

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

  const handleLocalPrayerPreview = () => {
    setLanternCount((prev) => Math.min(30, prev + 1));
    const trimmed = prayerText.trim();
    setPrayerText('');
    setStatusNote(
      connected
        ? `Preview lantern lit${trimmed ? ` ("${trimmed}")` : ''}. On-chain Shrine prayer connects in I1.`
        : 'Preview lantern lit locally. Connect a devnet wallet to record prayers on-chain in I1.'
    );
  };

  const handleOfferPreview = (entry: CatalogEntry) => {
    const modeLabel =
      entry.kind === 'offering'
        ? disposition === 'keep'
          ? 'Keep unlit on My Altar'
          : 'Offer (burns on Shrine & leaves an ember)'
        : disposition === 'keep'
          ? 'Keep Relic on My Altar'
          : 'Gift Relic to this Shrine';

    if (!connected) {
      setVisible(true);
      setStatusNote(
        `Connect a devnet wallet to mint "${entry.label}" (${modeLabel}) once I1 connects.`
      );
      return;
    }

    setStatusNote(
      `Selected "${entry.label}" (${entry.usdTag} in devnet SOL · ${modeLabel}). Unified Core NFT checkout connects in I1.`
    );
  };

  return (
    <div className="page-container">
      <div className="shrine-layout">
        <div className="shrine-stage">
          <ShrineScene
            mint={mint}
            symbol={displaySymbol}
            weather={weather}
            lanternCount={lanternCount}
          />
          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className="pill pill--subtle">Token Shrine</span>
              <h1 className="stage-title">
                ${displaySymbol} · {displayName}
              </h1>
              <code className="mint-chip">{mint}</code>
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
            <span className="attribution-badge">Data by Coingecko API · updated —</span>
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
                <span className="attribution-badge">Data by Coingecko API · updated —</span>
              </div>
              <div className="omen-list">
                {scaffoldOmens.map((card) => (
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
            </div>
          )}

          {activeTab === 'pray' && (
            <div className="hud-section" role="tabpanel">
              <h2>Daily Prayer Lantern</h2>
              <p className="hud-copy">
                Once per day per Shrine, light a lantern to earn devnet Effort Grace from the
                space&apos;s Effort Reserve and non-convertible Astral.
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
                onClick={handleLocalPrayerPreview}
              >
                Light a Prayer Lantern (Preview)
              </button>
              {!connected && (
                <div className="helper-box">
                  <span>Need devnet SOL before on-chain launch?</span>
                  <div className="helper-box__actions">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => setVisible(true)}
                    >
                      Connect Wallet
                    </button>
                    <a
                      href={DEVNET_FAUCET_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--ghost btn--sm"
                    >
                      Devnet Faucet
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'offer' && (
            <div className="hud-section" role="tabpanel">
              <h2>Offerings &amp; Relics (Core NFTs)</h2>
              <p className="hud-copy">
                Values are shown in USD and settled in devnet SOL through the demo curve. Choose
                whether to keep the Core NFT on My Altar or offer/gift it to this Shrine.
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
                {SCAFFOLD_CATALOG.map((item) => (
                  <div key={item.id} className="catalog-item">
                    <div>
                      <div className="catalog-item__title">{item.label}</div>
                      <div className="catalog-item__meta">
                        {item.kind === 'offering' ? 'Offering Core NFT' : 'Relic Core NFT'} ·{' '}
                        {item.usdTag} (devnet SOL)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => handleOfferPreview(item)}
                    >
                      {disposition === 'keep' ? 'Keep' : item.kind === 'offering' ? 'Offer' : 'Gift'}
                    </button>
                  </div>
                ))}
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
    </div>
  );
}
