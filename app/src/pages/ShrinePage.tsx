import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { AttributionBadge } from '../components/AttributionBadge';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import { ShareCardModal } from '../components/ShareCardModal';
import { BrandMark } from '../components/BrandMark';
import { SpaceLookBar, useBrightness, useQuality, useSpaceLook } from '../components/SpaceLookBar';
import { SceneHoverLabel, SceneToast, SpaceInspector, useSceneInspector } from '../components/SpaceInspector';
import { heroChoice } from '../scene/hero';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import { computeInternalPowerUnits, formatInternalPower } from '../lib/arena';
import { readVigilStreak, recordVigilDay, type VigilStreakSnapshot } from '../lib/streak';
import {
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  shortenAddress,
} from '../config/solana';
import {
  buildBuyTx,
  buildRentTopUpIx,
  currentUtcDay,
  deriveWorshipperPda,
  fetchExistingRecipientAtas,
  fetchOnChainSpaceBundle,
  fetchSpaceState,
  recipientAtaKeys,
  formatShrineError,
  prepareListItemTx,
  preparePrayTx,
  sendAndConfirm,
  type DecodedItem,
  type OnChainSpaceBundle,
  type ShrineItemKind,
} from '../lib/shrineClient';
import {
  fetchShrineMarketSky,
  fetchShrineOmens,
  fetchSignedSolUsdQuote,
  fetchSolUsdQuote,
  formatCompactUsd,
  formatUsdToSol,
} from '../lib/workerApi';
import type { ShrineSceneProps, SkyWeather } from '../scene/types';
import type { ShrineMarketSky, SolUsdQuote } from '../types/api';
import { resolveAuthorityState, type OmensResponse } from '../types/omens';

const LazyShrineScene = lazy(() =>
  import('../scene/ShrineWebGPUScene').then((mod) => ({ default: mod.ShrineScene }))
);

type ShrineTab = 'omens' | 'pray' | 'offer';
type MintDisposition = 'keep' | 'gift';

interface PreviewCatalogEntry {
  id: string;
  label: string;
  slot: 'candle' | 'incense' | 'talisman' | 'relic';
  usdCost: number;
  kind: 'offering' | 'relic';
  effect: string;
  tint: string;
}

const PREVIEW_CATALOG: readonly PreviewCatalogEntry[] = [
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
];

const DEFAULT_WEATHER: SkyWeather = {
  momentum: 0.15,
  liquidityDepth: 0.45,
  mood: 'calm',
  turbulence: 0.18,
  ridge: [0.35, 0.48, 0.44, 0.62, 0.58],
};

function authorityLabel(state: 'revoked' | 'active' | 'unknown', authority: string | null): string {
  if (state === 'revoked') return 'Revoked';
  if (state === 'active') return `Active (${authority ? shortenAddress(authority, 4, 4) : 'Set'})`;
  return 'Unknown — could not verify';
}

function formatGraceTokens(raw: bigint): string {
  const whole = raw / 1_000_000n;
  return whole.toLocaleString('en-US');
}

export function ShrinePage() {
  const { mint = '' } = useParams<{ mint: string }>();
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();

  const [activeTab, setActiveTab] = useState<ShrineTab>('omens');
  const [localLanternBonus, setLocalLanternBonus] = useState<number>(0);
  const [prayerText, setPrayerText] = useState('');
  const [disposition, setDisposition] = useState<MintDisposition>('keep');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [txLink, setTxLink] = useState<{ signature: string; assetPubkey?: string; label: string } | null>(
    null
  );
  const [txBusy, setTxBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [streak, setStreak] = useState<VigilStreakSnapshot>(() => readVigilStreak());

  const [omensData, setOmensData] = useState<OmensResponse | null>(null);
  const [omensLoading, setOmensLoading] = useState(false);
  const [omensError, setOmensError] = useState<string | null>(null);

  const [marketSky, setMarketSky] = useState<ShrineMarketSky | null>(null);
  // This space's look: its own style and render, unless the visitor tries another on their screen.
  const [look, setLook, lookChanged] = useSpaceLook(mint);
  const [brightness, setBrightness] = useBrightness();
  const [quality, setQuality] = useQuality();
  const scene = useSceneInspector(setLook, look.decor);
  const heroPick = useMemo(
    () => heroChoice(look.hero, { iconUri: marketSky?.emblemUri }, look.styleId, look.statue, look.iconUri),
    [look.hero, marketSky?.emblemUri, look.styleId, look.statue, look.iconUri],
  );
  const [solUsd, setSolUsd] = useState<SolUsdQuote | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [onChain, setOnChain] = useState<OnChainSpaceBundle | null>(null);
  const [onChainLoading, setOnChainLoading] = useState(false);
  const [onChainNonce, setOnChainNonce] = useState(0);

  const [listKind, setListKind] = useState<ShrineItemKind>('Offering');
  const [listName, setListName] = useState('');
  const [listUsd, setListUsd] = useState('1.00');
  const [listUri, setListUri] = useState('https://godsare.fun/relics/vigil-candle.json');

  const [previewOfferings, setPreviewOfferings] = useState<NonNullable<ShrineSceneProps['offerings']>>(
    []
  );
  const [previewRelics, setPreviewRelics] = useState<NonNullable<ShrineSceneProps['giftedRelics']>>(
    []
  );

  const mintValid = isValidSolanaAddress(mint);

  // Re-read the chain now and twice more: the public RPC is load-balanced, and the node that answers the first
  // refresh can be a few slots behind the one that confirmed the transaction ("Sold 0" right after a buy).
  const refreshOnChain = useCallback(() => {
    setOnChainNonce((n) => n + 1);
    for (const ms of [2500, 6000]) window.setTimeout(() => setOnChainNonce((n) => n + 1), ms);
  }, []);

  const knownMeta = useMemo(
    () => SAMPLE_TOKEN_SHRINES.find((item) => item.mint === mint),
    [mint]
  );

  const knownDevnetSpace = useMemo(
    () => DEVNET_LIVE_SPACES.find((item) => item.spaceId === mint),
    [mint]
  );

  // withMarket = false for a known Temple: it has no token, so Coingecko has no Omens or pools for it (a 404 each);
  // only the SOL/USD price is needed, for the shop.
  const loadMarketData = useCallback(async (targetMint: string, signal: AbortSignal, withMarket: boolean) => {
    setOmensLoading(withMarket);
    setOmensError(null);

    const [omensResult, skyResult, solResult] = await Promise.allSettled([
      withMarket ? fetchShrineOmens(targetMint, signal) : Promise.resolve(null),
      withMarket ? fetchShrineMarketSky(targetMint, signal) : Promise.resolve(null),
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

    setMarketSky(skyResult.status === 'fulfilled' ? skyResult.value : null);
    setSolUsd(solResult.status === 'fulfilled' ? solResult.value : null);
    setOmensLoading(false);
  }, []);

  const knownTemple = knownDevnetSpace?.kind === 'Temple';
  useEffect(() => {
    if (!mintValid) return undefined;
    const controller = new AbortController();
    void loadMarketData(mint, controller.signal, !knownTemple);
    return () => controller.abort();
  }, [mint, mintValid, reloadNonce, loadMarketData, knownTemple]);

  // The chain read. A refresh (onChainNonce) must NOT cancel the read still running: reading the Shrine's relics takes
  // seconds on the public RPC, so a later refresh used to cancel every earlier one and the page kept stale numbers.
  // Only a change of page (mint, wallet, RPC) makes an older answer wrong; among answers for this page the newest wins.
  const readSeq = useRef(0);
  const appliedSeq = useRef(0);
  const pageKey = `${mint}|${publicKey?.toBase58() ?? ''}|${connection.rpcEndpoint}`;
  const pageKeyRef = useRef(pageKey);
  pageKeyRef.current = pageKey;

  useEffect(() => {
    if (!mintValid) return;
    const seq = ++readSeq.current;
    const keyAtStart = pageKey;
    const isCurrent = () => pageKeyRef.current === keyAtStart && seq > appliedSeq.current;
    setOnChainLoading(true);
    void fetchOnChainSpaceBundle(connection, new PublicKey(mint), publicKey ?? undefined)
      .then((bundle) => {
        if (!isCurrent()) return;
        appliedSeq.current = seq;
        setOnChain(bundle);
      })
      .catch(() => {
        // A failed refresh keeps what is on screen; only a failed FIRST read of this page shows nothing.
        if (isCurrent() && appliedSeq.current === 0) setOnChain(null);
      })
      .finally(() => {
        if (seq === readSeq.current && pageKeyRef.current === keyAtStart) setOnChainLoading(false);
      });
  }, [connection, mint, mintValid, publicKey, onChainNonce, pageKey]);

  // A new page starts clean: no numbers from the previous Shrine or wallet.
  useEffect(() => {
    appliedSeq.current = 0;
    setOnChain(null);
  }, [pageKey]);

  const displaySymbol =
    onChain?.space?.symbol ||
    omensData?.symbol ||
    marketSky?.symbol ||
    knownDevnetSpace?.symbol ||
    knownMeta?.symbol ||
    shortenAddress(mint || 'TOKEN', 4, 4);

  const displayName =
    knownDevnetSpace?.name ||
    omensData?.name ||
    marketSky?.name ||
    knownMeta?.name ||
    (onChain?.space?.kind === 'Temple' ? `${displaySymbol} Temple` : 'Token Shrine');

  const isTempleSpace =
    onChain?.space?.kind === 'Temple' || knownDevnetSpace?.kind === 'Temple';
  /** The page's own word: a Temple is never called a Shrine (S2, 12-12). */
  const spaceWord = isTempleSpace ? 'Temple' : 'Shrine';

  const canTransactOnDevnet = Boolean(
    onChain && (onChain.space?.opened || onChain.isTokenMintOnDevnet)
  );

  const alreadyPrayedToday = useMemo(() => {
    if (!onChain?.worshipper) return false;
    return onChain.worshipper.lastPrayerDay >= currentUtcDay();
  }, [onChain]);

  const weather: SkyWeather = useMemo(() => {
    if (marketSky?.weather) {
      return marketSky.weather;
    }
    return {
      ...DEFAULT_WEATHER,
      mood: knownMeta?.mood ?? (isTempleSpace ? 'aurora' : 'calm'),
    };
  }, [marketSky, knownMeta, isTempleSpace]);

  const lanternCount = useMemo(() => {
    if (onChain?.space) {
      return Math.min(30, Number(onChain.space.prayersTotal));
    }
    return localLanternBonus;
  }, [onChain, localLanternBonus]);

  const giftedRelics = useMemo(() => {
    if (onChain && onChain.spaceHoldings.length > 0) {
      return [...onChain.spaceHoldings.map((h) => h.item), ...previewRelics];
    }
    return previewRelics;
  }, [onChain, previewRelics]);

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

  const handleOnChainPray = async () => {
    if (!connected || !publicKey) {
      setWalletModalOpen(true);
      return;
    }
    setTxBusy(true);
    setStatusNote(null);
    setTxLink(null);
    try {
      const tx = await preparePrayTx(connection, {
        wallet: publicKey,
        spaceId: new PublicKey(mint),
        spaceAlreadyOpen: Boolean(onChain?.space?.opened),
      });
      const signature = await sendAndConfirm(sendTransaction, connection, tx);
      setStreak(recordVigilDay());
      setPrayerText('');
      setTxLink({ signature, label: 'Prayer lantern confirmed on Solana devnet' });
      refreshOnChain();
    } catch (err) {
      setStatusNote(formatShrineError(err));
    } finally {
      setTxBusy(false);
    }
  };

  const handleLocalPrayerPreview = () => {
    setLocalLanternBonus((prev) => Math.min(30, prev + 1));
    setStreak(recordVigilDay());
    const trimmed = prayerText.trim();
    setPrayerText('');
    setStatusNote(
      `Preview lantern lit${trimmed ? ` ("${trimmed}")` : ''}. This mint exists on mainnet only; open a devnet space below to pray on-chain.`
    );
  };

  const handleOnChainBuy = async (item: DecodedItem) => {
    if (!connected || !publicKey) {
      setWalletModalOpen(true);
      return;
    }
    if (!onChain?.config || !onChain?.space) {
      setStatusNote('On-chain space config is still loading.');
      return;
    }

    setTxBusy(true);
    setStatusNote(null);
    setTxLink(null);

    try {
      const getQuote = async () => {
        try {
          return await fetchSignedSolUsdQuote();
        } catch (quoteErr) {
          const msg = quoteErr instanceof Error ? quoteErr.message : '';
          throw new Error(
            `Signed SOL/USD quote endpoint (/api/quote) is unavailable right now${msg ? ` (${msg})` : ''}.`
          );
        }
      };
      const quote = await getQuote();

      const existingAtas = await fetchExistingRecipientAtas(
        connection,
        onChain.config,
        onChain.space,
        item
      ).catch(() => new Set<string>());

      const destination =
        disposition === 'keep' ? 'Keep' : item.kind === 'Offering' ? 'Offer' : 'Gift';

      const record = deriveWorshipperPda(onChain.space.address, publicKey);
      const rentTopUp = await buildRentTopUpIx(connection, publicKey, record);
      const buyArgs = { buyer: publicKey, config: onChain.config, space: onChain.space, item, destination, rentTopUp } as const;
      let { prepTransaction, transaction, assetKeypair } = buildBuyTx({ ...buyArgs, quote, existingAtas });

      if (prepTransaction) {
        setStatusNote('Initializing recipient Grace token accounts (step 1 of 2)...');
        await sendAndConfirm(sendTransaction, connection, prepTransaction);
        // The quote lives 120 s and step 1 took a wallet approval + a confirmation: sign the buy with a FRESH quote.
        // The recipients' accounts exist now, so the rebuilt buy carries no account-creation step.
        const created = new Set(recipientAtaKeys(onChain.config, onChain.space, item).map((k) => k.toBase58()));
        ({ prepTransaction, transaction, assetKeypair } = buildBuyTx({ ...buyArgs, quote: await getQuote(), existingAtas: created }));
        setStatusNote('Confirming Relics & Grace purchase (step 2 of 2)...');
      }

      const signature = await sendAndConfirm(sendTransaction, connection, transaction, { signers: [assetKeypair] });

      setTxLink({
        signature,
        assetPubkey: assetKeypair.publicKey.toBase58(),
        label: `Minted Core NFT "${item.name}" (${destination})`,
      });
      refreshOnChain();
    } catch (err) {
      setStatusNote(formatShrineError(err));
    } finally {
      setTxBusy(false);
    }
  };

  const handleListItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!connected || !publicKey) {
      setWalletModalOpen(true);
      return;
    }
    if (!onChain?.space?.opened) {
      setStatusNote('Open this Shrine first with a prayer before listing items.');
      return;
    }
    const parsedUsd = Number(listUsd);
    if (!Number.isFinite(parsedUsd) || parsedUsd <= 0) {
      setStatusNote('Enter a valid USD cost greater than $0.00.');
      return;
    }
    const usdCents = BigInt(Math.round(parsedUsd * 100));

    setTxBusy(true);
    setStatusNote(null);
    setTxLink(null);
    try {
      const tx = await prepareListItemTx(connection, {
        creator: publicKey,
        spaceId: new PublicKey(mint),
        // The live counter, not the cached one: a refresh can trail the chain, and the item PDA is seeded by it.
        nextItemId: (await fetchSpaceState(connection, new PublicKey(mint)))?.nextItemId ?? onChain.space.nextItemId,
        kind: listKind,
        usdCents,
        name: listName.trim(),
        uri: listUri.trim(),
      });
      const signature = await sendAndConfirm(sendTransaction, connection, tx);
      setListName('');
      setTxLink({ signature, label: `Listed "${listName.trim()}" on devnet` });
      refreshOnChain();
    } catch (err) {
      setStatusNote(formatShrineError(err));
    } finally {
      setTxBusy(false);
    }
  };

  const handlePreviewOffer = (entry: PreviewCatalogEntry) => {
    const modeLabel =
      entry.kind === 'offering'
        ? disposition === 'keep'
          ? 'Keep unlit on My Altar'
          : `Offer (burns on this ${spaceWord} and leaves an ember)`
        : disposition === 'keep'
          ? 'Keep Relic on My Altar'
          : `Gift Relic to this ${spaceWord}`;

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

    setStatusNote(
      `Preview selected: "${entry.label}" ($${entry.usdCost} USD · ${modeLabel}). Open a devnet Shrine below to mint on-chain Core NFTs.`
    );
  };

  return (
    <div className="page-container page-container--space">
      <div className="shrine-layout">
        <div className="shrine-stage">
          <Suspense
            fallback={
              <div className="scene-fallback" role="status">
                <div className="scene-fallback__glyph" aria-hidden="true">
                  <BrandMark size={48} />
                </div>
                <p className="scene-fallback__title">Illuminating ${displaySymbol} {spaceWord}...</p>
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
              giftedRelics={giftedRelics}
              spaceKind={isTempleSpace ? 'temple' : 'shrine'}
              styleId={look.styleId}
              renderAppearance={look.renderAppearance}
              floorMode={look.floorMode}
              hero={heroPick}
              brightness={brightness}
              quality={quality}
              cosmeticLoadout={look.decor}
              onHoverChange={scene.setHover}
              onInspect={scene.setInfo}
              inspectOpen={scene.info !== null}
              onToast={scene.showToast}
            />
          </Suspense>

          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className="pill pill--subtle">
                {isTempleSpace ? 'Temple' : 'Token Shrine'}
              </span>
              {/* A Temple's coin is Our own devnet Grace coin: no "$", which would read like a real token. */}
              <h1 className="stage-title">{isTempleSpace ? displayName : `$${displaySymbol} · ${displayName}`}</h1>
              {isTempleSpace && <span className="grace-chip">Grace coin {displaySymbol} · devnet</span>}
              <code className="mint-chip">{mint}</code>
              <div className="stage-market-pills">
                {onChain?.space?.opened && (
                  <a
                    href={devnetExplorerUrl('address', onChain.space.address.toBase58())}
                    target="_blank"
                    rel="noreferrer"
                    className="pill pill--devnet"
                  >
                    Devnet Open ·{' '}
                    {formatInternalPower(
                      computeInternalPowerUnits(onChain.space.tpCents, onChain.space.prayersTotal),
                      onChain.space.kind
                    )}{' '}
                    ↗
                  </a>
                )}
                {!onChainLoading && !onChain?.space?.opened && onChain?.isTokenMintOnDevnet && (
                  <span className="pill pill--devnet">Devnet Mint · Opens on First Use</span>
                )}
                {marketSky && (
                  <>
                    <span className="pill pill--subtle">
                      Top pool: {formatCompactUsd(marketSky.liquidityUsd)}
                    </span>
                    <span className="pill pill--subtle">
                      24h Vol: {formatCompactUsd(marketSky.volume24hUsd)}
                    </span>
                  </>
                )}
              </div>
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
            {/* A Temple has no token, so no market sky and no Coingecko data to credit: its small print sits here, by the statue. */}
            {isTempleSpace ? (
              knownDevnetSpace?.smallPrint ? <p className="stage-caption space-small-print">{knownDevnetSpace.smallPrint}</p> : <span />
            ) : (
              <AttributionBadge
                meta={marketSky?.meta}
                updatedAtIso={omensData?.attribution.updatedAtIso}
                pendingDetail="live sky"
              />
            )}
            <span className="pill">
              {onChainLoading && !onChain
                ? 'Vigil lanterns lit: …'
                : onChain?.space?.opened
                  ? `Vigil lanterns lit: ${onChain.space.prayersTotal.toString()}`
                  : localLanternBonus > 0
                    ? `Preview lanterns lit: ${localLanternBonus}`
                    : onChain
                      ? 'Vigil lanterns lit: 0'
                      : 'Vigil lanterns lit: —'}
            </span>
          </div>

          <SceneToast message={scene.toast} />
          <SpaceInspector
            info={scene.info}
            onClose={scene.close}
            spaceWord={spaceWord}
            costOf={(title) => {
              const item = onChain?.items.find((i) => i.active && i.name.trim().toLowerCase() === title.trim().toLowerCase());
              return item ? `$${(Number(item.usdCents) / 100).toFixed(2)}` : undefined;
            }}
            onOpenShop={() => {
              scene.close();
              setActiveTab('offer');
              document.querySelector('.shrine-hud')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            decorNow={look.decor}
            onTryDecor={scene.tryDecor}
          />
        </div>
        <SceneHoverLabel hover={scene.info ? null : scene.hover} />

        <SpaceLookBar kind={isTempleSpace ? 'temple' : 'shrine'} look={look} onChange={setLook} changed={lookChanged} brightness={brightness} onBrightness={setBrightness} quality={quality} onQuality={setQuality} />

        <aside className="shrine-hud" aria-label={`${spaceWord} interactions`}>
          <p className="notice-banner">
            {isTempleSpace
              ? "A Temple's Grace is its own devnet coin."
              : "A Shrine's Grace is its own devnet coin, never the real token it honors."}
          </p>

          <div className="tab-strip" role="tablist" aria-label={`${spaceWord} sections`}>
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
                <h2>{isTempleSpace ? 'Temple Status' : 'Three Plain-English Omens'}</h2>
                {/* A Temple has no token, so no Coingecko data and no Coingecko badge (its numbers are on-chain). */}
                <p className="quiet-hint">
                Your Daily Vigil Streak: <strong>{streak.currentStreak} day(s)</strong> ({streak.tierLabel} · {streak.embers} Embers).
              </p>
              {!isTempleSpace && (
                  <AttributionBadge
                    meta={marketSky?.meta}
                    updatedAtIso={omensData?.attribution.updatedAtIso}
                  />
                )}
              </div>

              {onChain?.space?.opened && (
                <div className="onchain-stats-grid">
                  <div className="stat-tile">
                    <span className="stat-tile__label">
                      {isTempleSpace ? 'Temple Power' : 'Shrine Shine'}
                    </span>
                    <span className="stat-tile__value">
                      {formatInternalPower(
                        computeInternalPowerUnits(onChain.space.tpCents, onChain.space.prayersTotal),
                        onChain.space.kind
                      )}
                    </span>
                  </div>
                  <div className="stat-tile">
                    <span className="stat-tile__label">Prayers Lit</span>
                    <span className="stat-tile__value">{onChain.space.prayersTotal.toString()}</span>
                  </div>
                  <div className="stat-tile">
                    <span className="stat-tile__label">Grace Burned</span>
                    <span className="stat-tile__value">
                      {formatGraceTokens(onChain.space.burnedRaw)}
                    </span>
                  </div>
                </div>
              )}

              <p className="quiet-hint">
                Your Daily Vigil Streak: <strong>{streak.currentStreak} day(s)</strong> ({streak.tierLabel} · {streak.embers} Embers).
              </p>
              {!isTempleSpace && (
                <>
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
                </>
              )}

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
                    {isTempleSpace
                      ? 'Temples honor original communities and track Temple Power and offerings on-chain rather than external pool data.'
                      : omensError
                        ? `Live Omen data could not be loaded (${omensError}).`
                        : 'Live Omen data is unavailable right now.'}
                  </span>
                  <p className="quiet-hint">
                Your Daily Vigil Streak: <strong>{streak.currentStreak} day(s)</strong> ({streak.tierLabel} · {streak.embers} Embers).
              </p>
              {!isTempleSpace && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => setReloadNonce((n) => n + 1)}
                    >
                      Retry Omens Check
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'pray' && (
            <div className="hud-section" role="tabpanel">
              <h2>Daily Prayer Lantern</h2>
              <p className="hud-copy">
                Once per day per {spaceWord}, light a lantern to receive devnet Effort Grace from the
                Effort Reserve and non-convertible Astral.
              </p>
              <p className="quiet-hint">
                Your Daily Vigil Streak: <strong>{streak.currentStreak} day(s)</strong> ({streak.tierLabel} · {streak.embers} Embers).
              </p>
              {!isTempleSpace && (
                <p className="quiet-hint">
                  First prayer or offering opens this Shrine on Solana devnet in the same transaction.
                </p>
              )}

              {onChain?.worshipper && (
                <div className="onchain-stats-grid">
                  <div className="stat-tile">
                    <span className="stat-tile__label">Your Prayers</span>
                    <span className="stat-tile__value">
                      {onChain.worshipper.prayers.toString()}
                    </span>
                  </div>
                  <div className="stat-tile">
                    <span className="stat-tile__label">Promised Effort</span>
                    <span className="stat-tile__value">
                      {formatGraceTokens(onChain.worshipper.unvestedEffort)}
                    </span>
                  </div>
                  <div className="stat-tile">
                    <span className="stat-tile__label">Astral</span>
                    <span className="stat-tile__value">
                      {(Number(onChain.worshipper.astralMilli) / 1000).toFixed(1)}
                    </span>
                  </div>
                </div>
              )}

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
                placeholder={`Write a short intention for this ${spaceWord}...`}
              />

              {canTransactOnDevnet ? (
                connected ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--full"
                    onClick={() => void handleOnChainPray()}
                    disabled={txBusy || alreadyPrayedToday}
                  >
                    {txBusy
                      ? 'Confirming on Devnet...'
                      : alreadyPrayedToday
                        ? 'Already Prayed Today (00:00 UTC Reset)'
                        : onChain?.space?.opened
                          ? 'Light Daily Prayer Lantern (Devnet Tx)'
                          : 'Open Shrine & Light First Lantern (Devnet Tx)'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn--primary btn--full"
                    onClick={() => setWalletModalOpen(true)}
                  >
                    Connect Devnet Wallet to Pray On-Chain
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--primary btn--full"
                    onClick={handleLocalPrayerPreview}
                  >
                    Light Local Lantern Preview
                  </button>
                  <div className="helper-box">
                    <span>
                      This token mint lives on mainnet only. Try live devnet prayers and Core NFT
                      offerings here:
                    </span>
                    <div className="helper-box__actions">
                      {DEVNET_LIVE_SPACES.map((s) => (
                        <Link
                          key={s.spaceId}
                          to={`/s/${s.spaceId}`}
                          className="btn btn--secondary btn--sm"
                        >
                          {s.symbol} ({s.kind})
                        </Link>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'offer' && (
            <div className="hud-section" role="tabpanel">
              <div className="hud-section__head">
                <h2>Offerings &amp; Relics (Core NFTs)</h2>
                <AttributionBadge meta={solUsd?.meta} pendingDetail="SOL/USD" />
              </div>
              <p className="hud-copy">
                Costs are listed in USD and settled in devnet SOL. Choose whether to keep the Core
                NFT on My Altar or offer/gift it to this {spaceWord}.
              </p>
              <p className="quiet-hint">
                Your Daily Vigil Streak: <strong>{streak.currentStreak} day(s)</strong> ({streak.tierLabel} · {streak.embers} Embers).
              </p>
              {!isTempleSpace && (
                <p className="quiet-hint">
                  First prayer or offering opens this Shrine on Solana devnet in the same transaction.
                </p>
              )}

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
                  Offer / Gift to {spaceWord}
                </button>
              </div>

              {canTransactOnDevnet ? (
                <>
                  {onChain && onChain.items.length > 0 ? (
                    <div className="catalog-list">
                      {onChain.items.map((item) => {
                        const usdValue = Number(item.usdCents) / 100;
                        const solEstimate = formatUsdToSol(usdValue, solUsd?.usdPerSol ?? null);
                        return (
                          <div key={item.itemId.toString()} className="catalog-item">
                            <div>
                              <div className="catalog-item__title">{item.name}</div>
                              <div className="catalog-item__meta">
                                {item.kind} Core NFT · ${usdValue.toFixed(2)} USD
                                {solEstimate ? ` (${solEstimate} devnet)` : ' (devnet SOL)'} · Sold{' '}
                                {item.sold.toString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={txBusy}
                              onClick={() => void handleOnChainBuy(item)}
                            >
                              {txBusy
                                ? 'Sending...'
                                : disposition === 'keep'
                                  ? 'Keep'
                                  : item.kind === 'Offering'
                                    ? 'Offer'
                                    : 'Gift'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="helper-box">
                      <span>
                        {onChain?.space?.opened
                          ? `No items listed in this ${spaceWord} yet. List an offering or relic below to start.`
                          : 'Light a first prayer lantern on the Pray tab to open this Shrine, then list items here.'}
                      </span>
                    </div>
                  )}

                  {onChain?.space?.opened && (
                    <details className="list-item-details">
                      <summary>List a Devnet Offering or Relic</summary>
                      <form className="list-item-form" onSubmit={(e) => void handleListItem(e)}>
                        <div className="list-item-row">
                          <select
                            className="text-input"
                            aria-label="Item kind"
                            value={listKind}
                            onChange={(e) => setListKind(e.target.value as ShrineItemKind)}
                          >
                            <option value="Offering">Offering</option>
                            <option value="Relic">Relic</option>
                          </select>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            className="text-input"
                            aria-label="USD cost"
                            value={listUsd}
                            onChange={(e) => setListUsd(e.target.value)}
                            placeholder="USD cost"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={32}
                          required
                          className="text-input"
                          value={listName}
                          onChange={(e) => setListName(e.target.value)}
                          placeholder="Item name (1–32 chars)"
                        />
                        <input
                          type="url"
                          maxLength={200}
                          required
                          className="text-input"
                          value={listUri}
                          onChange={(e) => setListUri(e.target.value)}
                          placeholder="Metadata URI (https://...)"
                        />
                        <button
                          type="submit"
                          className="btn btn--secondary btn--sm"
                          disabled={txBusy}
                        >
                          {txBusy ? 'Submitting...' : 'List Item on Devnet'}
                        </button>
                      </form>
                    </details>
                  )}
                </>
              ) : (
                <div className="catalog-list">
                  {PREVIEW_CATALOG.map((item) => {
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
                          onClick={() => handlePreviewOffer(item)}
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
              )}
            </div>
          )}

          {txLink && (
            <div className="tx-banner" role="status">
              <strong>{txLink.label}</strong>
              <a href={devnetExplorerUrl('tx', txLink.signature)} target="_blank" rel="noreferrer">
                View Devnet Transaction ↗
              </a>
              {txLink.assetPubkey && (
                <a
                  href={devnetExplorerUrl('address', txLink.assetPubkey)}
                  target="_blank"
                  rel="noreferrer"
                >
                  View Minted Core NFT ({shortenAddress(txLink.assetPubkey, 4, 4)}) ↗
                </a>
              )}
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
      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        defaultBadges={[isTempleSpace ? 'temple_keeper' : 'shrine_keeper', 'repost_herald']}
        input={{
          spaceKind: isTempleSpace ? 'temple' : 'shrine',
          title: displayName,
          subtitle: isTempleSpace
            ? knownDevnetSpace?.tagline ?? 'Original Temple on Solana Devnet'
            : `$${displaySymbol} Token Shrine & Omens`,
          statPrimaryLabel: isTempleSpace ? 'Temple Power' : 'Shrine Shine',
          statPrimaryValue: onChain?.space
            ? formatInternalPower(computeInternalPowerUnits(onChain.space.tpCents, onChain.space.prayersTotal), onChain.space.kind)
            : `0 ${isTempleSpace ? 'TP' : 'SP'}`,
          statSecondaryLabel: 'Lanterns Lit',
          statSecondaryValue: onChain?.space ? onChain.space.prayersTotal.toString() : String(lanternCount),
          streakText: `${streak.currentStreak}d · ${streak.embers} Embers`,
          routePath: `/s/${mint}`,
        }}
      />
      <DevnetWalletModal open={walletModalOpen} onClose={() => setWalletModalOpen(false)} />
    </div>
  );
}
