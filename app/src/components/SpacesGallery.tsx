import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, devnetExplorerUrl } from '../config/shrine';
import { shortenAddress } from '../config/solana';
import { STYLES } from '../scene/styles';
import { SHOWCASE_ALTARS, ownLook, type SpaceKindName } from '../lib/spaceLook';
import { SpacePreview } from './SpacePreview';

type Tab = 'all' | SpaceKindName;
const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['all', 'All'],
  ['temple', 'Temples'],
  ['shrine', 'Shrines'],
  ['altar', 'Altars'],
];

interface Card {
  key: string;
  kind: SpaceKindName;
  styleId: ReturnType<typeof ownLook>['styleId'];
  kindLabel?: string;
  symbol?: string;
  name: string;
  note: React.ReactNode;
  to: string;
  action: string;
}

/** "Spaces to visit": every Temple and Shrine open on devnet, Your Altar and Our showcase Altars, as cards. */
export function SpacesGallery() {
  const { publicKey } = useWallet();
  const [tab, setTab] = useState<Tab>('all');

  const cards = useMemo<Card[]>(() => {
    const onChain: Card[] = DEVNET_LIVE_SPACES.map((s) => {
      const kind: SpaceKindName = s.kind === 'Temple' ? 'temple' : 'shrine';
      return {
        key: s.spaceId,
        kind,
        styleId: ownLook(s.spaceId).styleId,
        symbol: s.symbol,
        name: s.name,
        note: (
          <>
            {s.tagline && <span className="space-card__tagline">{s.tagline} </span>}
            <a href={devnetExplorerUrl('address', s.spacePda)} target="_blank" rel="noreferrer" className="link-muted">
              Space {shortenAddress(s.spacePda, 4, 4)} ↗
            </a>
          </>
        ),
        to: `/s/${s.spaceId}`,
        action: kind === 'temple' ? 'Enter the Temple' : 'Read the Omens & enter',
      };
    });
    const wallet = publicKey?.toBase58();
    const mine: Card = {
      key: 'my-altar',
      kind: 'altar',
      styleId: ownLook(`altar:${wallet ?? 'demo'}`).styleId,
      name: wallet ? 'My Altar' : 'The Demo Altar',
      note: wallet ? shortenAddress(wallet, 4, 4) : 'A sample Altar: connect a devnet wallet for Yours',
      to: wallet ? `/a/${wallet}` : '/a/demo',
      action: 'Visit the Altar',
    };
    const showcase: Card[] = SHOWCASE_ALTARS.map((a) => ({
      key: a.id,
      kind: 'altar',
      styleId: a.styleId,
      kindLabel: 'Showcase Altar',
      name: STYLES[a.styleId].altarName,
      note: 'Showcase · made by Our team',
      to: `/a/demo?showcase=${a.id}`,
      action: 'Visit the Altar',
    }));
    return [...onChain.filter((c) => c.kind === 'temple'), ...onChain.filter((c) => c.kind === 'shrine'), mine, ...showcase];
  }, [publicKey]);

  const shown = tab === 'all' ? cards : cards.filter((c) => c.kind === tab);
  const emptyWord = TABS.find(([t]) => t === tab)?.[1].replace(/s$/, '') ?? '';

  return (
    <section className="section-block spaces" aria-labelledby="spaces-heading">
      <div className="section-header">
        <div>
          <h2 id="spaces-heading">Spaces to visit</h2>
          <p className="section-sub">
            Shrines for Solana tokens, Temples for Our own gods, and the Altars where relics are kept. Everything runs on
            Solana devnet with test SOL, through program{' '}
            <a href={devnetExplorerUrl('address', SHRINE_PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer" className="link-muted">
              {shortenAddress(SHRINE_PROGRAM_ID.toBase58(), 6, 6)} ↗
            </a>
            .
          </p>
        </div>
        <div className="tab-strip tab-strip--compact spaces__tabs" role="tablist" aria-label="Kinds of space">
          {TABS.map(([t, label]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`tab-btn${tab === t ? ' tab-btn--active' : ''}`}
              onClick={() => setTab(t)}
            >
              {label}
              <span className="spaces__count">{t === 'all' ? cards.length : cards.filter((c) => c.kind === t).length}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="quiet-hint">No {emptyWord} open on devnet yet.</p>
      ) : (
        <div className="spaces__grid" role="tabpanel">
          {shown.map((c) => (
            <article key={c.key} className="space-card">
              <Link to={c.to} className="space-card__picture" tabIndex={-1} aria-hidden="true">
                <SpacePreview kind={c.kind} styleId={c.styleId} label={c.kindLabel} />
              </Link>
              <div className="space-card__body">
                <h3 className="space-card__name">
                  {c.symbol && <span className="space-card__symbol">${c.symbol}</span>} {c.name}
                </h3>
                <p className="space-card__note">{c.note}</p>
                <Link to={c.to} className={`btn btn--full ${c.kind === 'altar' ? 'btn--secondary' : 'btn--primary'}`}>
                  {c.action}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
