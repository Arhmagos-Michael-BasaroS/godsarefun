import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection } from '@solana/wallet-adapter-react';
import { devnetExplorerUrl } from '../config/shrine';
import { shortenAddress } from '../config/solana';
import { ShareCardModal } from '../components/ShareCardModal';
import { readVigilStreak } from '../lib/streak';
import {
  fetchArenaSpaces,
  formatInternalPower,
  sortArenaSpaces,
  type ArenaBoardKind,
  type ArenaFilter,
  type ArenaSpaceEntry,
} from '../lib/arena';
import { SpacePreview } from '../components/SpacePreview';

function formatGraceBurned(raw: bigint): string {
  const whole = raw / 1_000_000n;
  return whole.toLocaleString('en-US');
}

export function ArenaPage() {
  const { connection } = useConnection();
  const [board, setBoard] = useState<ArenaBoardKind>('power');
  const [filter, setFilter] = useState<ArenaFilter>('all');
  const [entries, setEntries] = useState<ArenaSpaceEntry[]>([]);
  const [liveRpc, setLiveRpc] = useState(true);
  const [loading, setLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const streak = useMemo(() => readVigilStreak(), []);

  const loadArena = useCallback(async () => {
    setLoading(true);
    const result = await fetchArenaSpaces(connection);
    setEntries(result.entries);
    setLiveRpc(result.liveRpc);
    setLoading(false);
  }, [connection]);

  useEffect(() => {
    void loadArena();
  }, [loadArena, reloadNonce]);

  const ranked = useMemo(
    () => sortArenaSpaces(entries, board, filter),
    [entries, board, filter]
  );

  const openedCount = useMemo(
    () => entries.filter((entry) => entry.opened).length,
    [entries]
  );

  return (
    <div className="page-container">
      <section className="hero-panel">
        <div className="hero-panel__badge">Solana Devnet Live Rankings · Internal Power Units</div>
        <h1 className="hero-panel__title">The God Arena</h1>
        <p className="hero-panel__subtitle">
          Every open Temple and Token Shrine stands here on devnet by its Power Points (TP / SP), which come from
          purchases and prayers, never from market caps.
        </p>

        <div className="arena-toolbar">
          <div className="tab-strip tab-strip--compact" role="tablist" aria-label="Arena leaderboard views">
            <button
              type="button"
              role="tab"
              aria-selected={board === 'power'}
              className={`tab-btn${board === 'power' ? ' tab-btn--active' : ''}`}
              onClick={() => setBoard('power')}
            >
              Power Board
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={board === 'followers'}
              className={`tab-btn${board === 'followers' ? ' tab-btn--active' : ''}`}
              onClick={() => setBoard('followers')}
            >
              Followers &amp; Lanterns
            </button>
          </div>

          <div className="arena-filters" role="group" aria-label="Space category filter">
            {(
              [
                ['all', 'All Spaces'],
                ['temple', 'Temples'],
                ['shrine', 'Token Shrines'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`btn btn--sm ${filter === key ? 'btn--secondary' : 'btn--ghost'}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={loading}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              {loading ? 'Refreshing...' : 'Refresh On-Chain'}
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShareOpen(true)}
            >
              Share Card
            </button>
          </div>
        </div>

        <div className="hero-panel__meta">
          <span className="quiet-hint">
            {loading
              ? 'Reading live Solana devnet Space accounts...'
              : liveRpc
                ? `Synced ${openedCount} opened spaces on Solana devnet`
                : 'Showing seeded directory baseline (devnet RPC busy; press Refresh to retry).'}
          </span>
        </div>
      </section>

      <section className="section-block" aria-labelledby="arena-rankings-heading">
        <div className="section-header">
          <div>
            <h2 id="arena-rankings-heading">
              {board === 'power' ? 'Power Rankings (TP / SP)' : 'Followers & Daily Lanterns'}
            </h2>
            <p className="section-sub">
              {board === 'power'
                ? 'Primary offerings and daily devotion feed internal Power Points (TP / SP).'
                : 'Ranked by total daily prayer lanterns lit across devnet.'}
            </p>
          </div>
        </div>

        <div className="arena-list">
          {ranked.map((entry, idx) => (
            <article key={entry.spaceId} className="arena-row">
              <div className="arena-row__rank" aria-label={`Rank ${idx + 1}`}>
                #{idx + 1}
              </div>

              <Link to={`/s/${entry.spaceId}`} className="arena-row__thumb" tabIndex={-1} aria-hidden="true">
                <SpacePreview
                  kind={entry.kind === 'Temple' ? 'temple' : 'shrine'}
                  styleId={entry.styleId}
                  spaceId={entry.spaceId}
                />
              </Link>

              <div className="arena-row__main">
                <div className="arena-row__top">
                  <span className={`pill ${entry.kind === 'Temple' ? 'pill--sky-storm' : 'pill--subtle'}`}>
                    {entry.kind === 'Temple' ? 'Temple' : 'Token Shrine'}
                  </span>
                  {entry.opened ? (
                    <span className="pill pill--devnet">Devnet Active</span>
                  ) : (
                    <span className="pill pill--subtle">Ready on First Prayer</span>
                  )}
                </div>

                <h3 className="arena-row__name">
                  {entry.kind === 'Shrine' ? `$${entry.symbol} · ` : ''}
                  {entry.name}
                </h3>
                {entry.tagline && <p className="arena-row__tagline">{entry.tagline}</p>}
                <a
                  href={devnetExplorerUrl('address', entry.spacePda)}
                  target="_blank"
                  rel="noreferrer"
                  className="link-muted"
                >
                  PDA {shortenAddress(entry.spacePda, 4, 4)} ↗
                </a>
              </div>

              <div className="arena-row__metrics">
                <div className="stat-tile">
                  <span className="stat-tile__label">
                    {entry.kind === 'Temple' ? 'Temple Power' : 'Shrine Shine'}
                  </span>
                  <span className="stat-tile__value">
                    {formatInternalPower(entry.internalPower, entry.kind)}
                  </span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile__label">Lanterns Lit</span>
                  <span className="stat-tile__value">{entry.prayersTotal.toString()}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile__label">Grace Burned</span>
                  <span className="stat-tile__value">{formatGraceBurned(entry.burnedRaw)}</span>
                </div>
              </div>

              <div className="arena-row__cta">
                <Link to={`/s/${entry.spaceId}`} className="btn btn--primary btn--full">
                  {entry.kind === 'Temple' ? 'Enter Temple' : 'Read Omens & Enter'}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        defaultBadges={['temple_keeper', 'shrine_keeper']}
        input={{
          spaceKind: 'arena',
          title: 'The God Arena',
          subtitle: `${openedCount} opened Temples & Token Shrines ranked on Solana devnet`,
          statPrimaryLabel: 'Leader',
          statPrimaryValue: ranked[0] ? `${ranked[0].name}` : 'Devnet Arena',
          statSecondaryLabel: 'Top Power',
          statSecondaryValue: ranked[0] ? formatInternalPower(ranked[0].internalPower, ranked[0].kind) : '0 TP',
          streakText: `${streak.currentStreak}d · ${streak.embers} Embers`,
          routePath: '/arena',
        }}
      />
    </div>
  );
}
