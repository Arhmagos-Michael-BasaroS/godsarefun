import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { DEVNET_LIVE_SHRINES, SHRINE_PROGRAM_ID } from '../config/shrine';
import { shortenAddress } from '../config/solana';
import { filterDiscoverableShrines } from '../lib/sacredFilter';
import { decodeSpaceStateAccount, deriveSpacePda } from '../lib/shrineClient';
import { mergeStormySources, selectStormyShrines } from '../lib/stormy';
import { fetchTokenPoolShrine, fetchTrendingShrines, formatCompactUsd } from '../lib/workerApi';
import type { LivePoolShrine, WorkerMeta } from '../types/api';
import { AttributionBadge } from './AttributionBadge';
import { CardSkyPill, Change24hMetric } from './CardSky';
import { SpacePreview } from './SpacePreview';
import { ownLook } from '../lib/spaceLook';

/**
 * "Stormy skies 🌧️": trending tokens having a hard day (copy: Mnemosyne, M1 Stormy Shrines v1.0). The lantern
 * line appears only where a devnet Shrine exists, with its real on-chain count; elsewhere it is left out.
 * No % figure on the cards: the weather word carries it. Hidden while the feed is unavailable.
 */
export function StormySkies() {
  const { connection } = useConnection();
  const [stormy, setStormy] = useState<LivePoolShrine[] | null>(null);
  const [lanterns, setLanterns] = useState<Record<string, bigint>>({});
  const [feedMeta, setFeedMeta] = useState<WorkerMeta | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // Two sources, the same rules: the trending feed + the devnet Shrine tokens (each read through the cache).
    // Temples have no token, so they are never asked for pools.
    const showcase = Promise.allSettled(
      DEVNET_LIVE_SHRINES.map((s) => fetchTokenPoolShrine(s.spaceId, controller.signal))
    ).then((rs) => rs.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : [])));
    Promise.all([fetchTrendingShrines('24h', controller.signal), showcase])
      .then(([r, extra]) => {
        setFeedMeta(r.meta);
        setStormy(selectStormyShrines(filterDiscoverableShrines(mergeStormySources(r.shrines, extra))));
      })
      .catch(() => {
        if (!controller.signal.aborted) setStormy(null);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!stormy || stormy.length === 0) return;
    let active = true;
    const pdas = stormy.map((s) => deriveSpacePda(new PublicKey(s.mint)));
    connection
      .getMultipleAccountsInfo(pdas, 'confirmed')
      .then((infos) => {
        if (!active) return;
        const counts: Record<string, bigint> = {};
        infos.forEach((info, i) => {
          if (info && info.owner.equals(SHRINE_PROGRAM_ID)) {
            counts[stormy[i].mint] = decodeSpaceStateAccount(pdas[i], info.data).prayersTotal;
          }
        });
        setLanterns(counts);
      })
      .catch(() => {
        /* no lantern line without a real count */
      });
    return () => {
      active = false;
    };
  }, [connection, stormy]);

  if (stormy === null) return null;

  return (
    <section className="subsection" aria-labelledby="stormy-heading">
      <div className="section-header">
        <div>
          <h3 id="stormy-heading">Stormy skies 🌧️</h3>
          <p className="section-sub">
            A hard day for the believers of these{' '}
            <span title="Market cap (or FDV) of $1M or more and a pool of $50K or more, by Coingecko.">established</span>{' '}
            tokens, by Coingecko&apos;s last 24 hours. Light a lantern beside them.
          </p>
        </div>
      </div>

      {stormy.length === 0 ? (
        <p className="quiet-hint">Clear skies over the established Shrines today. 🌤️</p>
      ) : (
        <>
          <div className="shrine-grid">
            {stormy.map((shrine) => {
              const count = lanterns[shrine.mint];
              return (
                <article key={shrine.mint} className="shrine-card shrine-card--pictured">
                  <SpacePreview kind="shrine" styleId={ownLook(shrine.mint).styleId} spaceId={shrine.mint} />
                  <div className="shrine-card__top">
                    {shrine.imageUrl ? (
                      <img src={shrine.imageUrl} alt="" className="token-avatar" loading="lazy" />
                    ) : (
                      <span className="mood-dot mood-dot--ember" aria-hidden="true" />
                    )}
                    <span className="shrine-card__symbol">${shrine.symbol}</span>
                    <CardSkyPill label="Restless sky" className="pill--sky-ember" change24hPct={shrine.change24hPct} />
                  </div>
                  <h3 className="shrine-card__name">{shrine.name}</h3>
                  <p className="shrine-card__tagline">Hard day for ${shrine.symbol}&apos;s believers. Keep them company.</p>
                  <div className="shrine-metrics">
                    <span>Pool depth: {formatCompactUsd(shrine.liquidityUsd)}</span>
                    <span>24h volume: {formatCompactUsd(shrine.volume24hUsd)}</span>
                    <Change24hMetric change24hPct={shrine.change24hPct} />
                  </div>
                  {count !== undefined && (
                    <p className="quiet-hint">
                      {count === 0n
                        ? '🏮 No lantern yet. Be the first.'
                        : `🏮 ${count.toString()} vigil lantern${count === 1n ? '' : 's'} lit here`}
                    </p>
                  )}
                  <code className="mint-chip" title={shrine.mint}>
                    {shortenAddress(shrine.mint, 6, 6)}
                  </code>
                  <div className="shrine-card__actions">
                    <Link to={`/s/${shrine.mint}`} className="btn btn--secondary btn--full">
                      Read the Omens &amp; keep vigil
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="quiet-hint">Lanterns keep company; they don&apos;t move markets. Offerings never buy the token.</p>
        </>
      )}
      <AttributionBadge meta={feedMeta} pendingDetail="Solana pools" />
    </section>
  );
}
