import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, devnetExplorerUrl } from '../config/shrine';
import { shortenAddress } from '../config/solana';
import { STYLES } from '../scene/styles';
import { SHOWCASE_ALTARS, ownLook, type SpaceKindName } from '../lib/spaceLook';
import { SpacePreview } from './SpacePreview';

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

/** Every Temple and Shrine open on devnet, Your Altar and Our showcase Altars, as cards (Temples, Shrines, Altars). */
function useSpaceCards(): Card[] {
  const { publicKey } = useWallet();
  return useMemo<Card[]>(() => {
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
}

const SECTIONS: Record<SpaceKindName, { id: string; title: string; sub: ReactNode }> = {
  temple: {
    id: 'temples',
    title: 'Temples',
    sub: (
      <>
        Houses of Our own gods. Each Temple has its own Grace coin on devnet: pray, make an offering, and see what the
        Temple has gathered. Everything runs on Solana devnet with test SOL, through program{' '}
        <a href={devnetExplorerUrl('address', SHRINE_PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer" className="link-muted">
          {shortenAddress(SHRINE_PROGRAM_ID.toBase58(), 6, 6)} ↗
        </a>
        .
      </>
    ),
  },
  shrine: {
    id: 'shrines',
    title: 'Shrines',
    sub: 'Every Solana token can have a Shrine. Read its three Omens, light a lantern, make an offering. These are open on devnet; paste any token address above to open another.',
  },
  altar: {
    id: 'altars',
    title: 'Altars',
    sub: 'Where relics are kept: the Core NFTs You were given or bought. Connect a devnet wallet for Your own, or visit the Altars Our team dressed.',
  },
};

/** One kind of space as its own section of the main page: a header, then its cards, then anything it brings along. */
export function SpaceSection({ kind, children }: { kind: SpaceKindName; children?: ReactNode }) {
  const cards = useSpaceCards();
  const shown = cards.filter((c) => c.kind === kind);
  const { id, title, sub } = SECTIONS[kind];

  return (
    <section id={id} className="section-block spaces" aria-labelledby={`${id}-heading`}>
      <div className="section-header">
        <div>
          <h2 id={`${id}-heading`}>
            {title} <span className="spaces__count">{shown.length}</span>
          </h2>
          <p className="section-sub">{sub}</p>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="quiet-hint">No {title.replace(/s$/, '')} open on devnet yet.</p>
      ) : (
        <div className={`spaces__grid${shown.length > 6 ? ' cards-of-many' : ''}`}>
          {shown.map((c, i) => (
            <article key={c.key} className="space-card" data-tour={i === 0 ? kind : undefined}>
              <Link to={c.to} className="space-card__picture" tabIndex={-1} aria-hidden="true">
                <SpacePreview kind={c.kind} styleId={c.styleId} label={c.kindLabel} spaceId={c.key} />
              </Link>
              <div className="space-card__body">
                <h3 className="space-card__name">
                  {c.symbol && c.kind === 'shrine' && <span className="space-card__symbol">${c.symbol}</span>} {c.name}
                </h3>
                {c.kind === 'temple' && c.symbol && <span className="grace-chip">Grace coin {c.symbol} · devnet</span>}
                <p className="space-card__note">{c.note}</p>
                <Link to={c.to} className={`btn btn--full ${c.kind === 'altar' ? 'btn--secondary' : 'btn--primary'}`}>
                  {c.action}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}
