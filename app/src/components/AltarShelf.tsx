import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicKey } from '@solana/web3.js';
import { devnetExplorerUrl } from '../config/shrine';
import { fetchCoreJsonMetadata } from '../lib/cardMetadata';
import {
  amount,
  coinOf,
  firstPiece,
  makerLine,
  missingLine,
  notReadLine,
  ownWorkLine,
  percentOf,
  pieceState,
  shelfOrder,
  takeNotice,
  takenLine,
  type AltarPiece,
  type PieceState,
  type SpaceWord,
} from '../lib/altarShelf';
import { listingPicture, ownFirstSentence } from '../lib/magicShop';
import '../styles/altar-shelf.css';

type Metadata = Record<string, unknown> | null;
/** Files already read: a taken piece refreshes the shelf, and its pictures must not blink. */
const filesRead = new Map<string, Metadata>();

/** The pieces' metadata files, by address. Missing = still on its way, null = it didn't load. */
export function usePieceFiles(pieces: readonly AltarPiece[] | null): ReadonlyMap<string, Metadata> {
  const [files, setFiles] = useState<ReadonlyMap<string, Metadata>>(() => new Map(filesRead));
  const wanted = [...new Set((pieces ?? []).map((p) => p.uri))].join('\n');
  useEffect(() => {
    let gone = false;
    for (const uri of wanted ? wanted.split('\n') : []) {
      if (filesRead.has(uri)) continue;
      void fetchCoreJsonMetadata(uri, 20_000).then((file) => {
        if (file) filesRead.set(uri, file); // a failed read is tried again the next time
        if (!gone) setFiles((old) => new Map(old).set(uri, file));
      });
    }
    return () => {
      gone = true;
    };
  }, [wanted]);
  return files;
}

export interface TakeProps {
  spaceWord: SpaceWord;
  /** What the visitor has in this space, already without what was spent. `null` = not read yet. */
  has: bigint | null;
  /** What they have couldn't be read. */
  hasFailed?: boolean;
  connected: boolean;
  /** The piece that is on its way to the Altar. */
  busy: bigint | null;
  /** What went wrong, in plain words. */
  note: string | null;
  /** The piece that has just been taken. */
  done: { id: bigint; signature: string; altarHref: string } | null;
  onTake: (piece: AltarPiece) => void;
  onConnect: () => void;
  /** Leads to the prayer of this space, which is free. */
  onPray: () => void;
  /** Leads to the offerings of this space. */
  onOffer: () => void;
  onReadAgain?: () => void;
}

const OFF: Partial<Record<PieceState, string>> = {
  resting: 'This piece rests at the moment.',
  'taken-down': 'We have taken this piece off the shelf.',
};

/** One piece: what it costs, what You have, what is missing, and the button. The shop's stage uses it too. */
export function AltarPieceDeal({ piece, ...p }: TakeProps & { piece: AltarPiece }) {
  const coin = coinOf(p.spaceWord);
  const state = pieceState(piece, p.has, p.connected);
  const busy = p.busy === piece.id;
  const done = p.done?.id === piece.id ? p.done : null;
  const has = p.connected ? p.has : null;
  return (
    <div className="altar-deal">
      <p className="altar-deal__cost">
        <strong>
          {amount(piece.cost)} {coin}
        </strong>
        <span>{takenLine(piece)}</span>
      </p>

      {has !== null && (
        <div className="altar-deal__have">
          <span className="altar-deal__bar" aria-hidden="true">
            <span style={{ width: `${percentOf(piece, has)}%` }} />
          </span>
          <span>
            You have {amount(has)} {coin} here
          </span>
        </div>
      )}

      {done && (
        <p className="altar-deal__done" role="status">
          <strong>It stands on Your Altar now.</strong> <Link to={done.altarHref}>Open My Altar</Link>
          {' · '}
          <a href={devnetExplorerUrl('tx', done.signature)} target="_blank" rel="noreferrer">
            See it on the chain
          </a>
        </p>
      )}
      {state === 'short' && has !== null && !done && (
        <>
          <p className="altar-deal__missing">{missingLine(piece, has, p.spaceWord)}</p>
          {/* The free way first, and both alike: nobody shall see only the one that costs money. */}
          <div className="altar-deal__ways">
            <button type="button" className="btn btn--secondary" onClick={p.onPray}>
              Light a lantern
            </button>
            <button type="button" className="btn btn--secondary" onClick={p.onOffer}>
              See the offerings
            </button>
          </div>
        </>
      )}
      {state === 'connect' && (
        <>
          <p className="altar-deal__missing">Connect Your wallet to see Your {coin} here.</p>
          <button type="button" className="btn btn--primary" onClick={p.onConnect}>
            Connect a devnet wallet
          </button>
        </>
      )}
      {state === 'unknown' &&
        (p.hasFailed ? (
          <p className="altar-deal__missing" role="status">
            {notReadLine(p.spaceWord)}{' '}
            {p.onReadAgain && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={p.onReadAgain}>
                Try again
              </button>
            )}
          </p>
        ) : (
          <p className="altar-deal__missing" role="status">
            Reading Your {coin} here…
          </p>
        ))}
      {OFF[state] && <p className="altar-deal__missing">{OFF[state]}</p>}
      {state === 'ready' && (
        <>
          <button type="button" className="btn btn--primary" disabled={p.busy !== null} onClick={() => p.onTake(piece)}>
            {busy ? 'Placing it on Your Altar…' : 'Choose it for My Altar'}
          </button>
          <p className="altar-deal__small">{takeNotice(piece, p.spaceWord)}</p>
        </>
      )}

      {p.note && (
        <p className="helper-box helper-box--inline" role="status">
          {p.note}
        </p>
      )}
    </div>
  );
}

export interface AltarShelfViewProps extends TakeProps {
  /** `null` while they load. */
  pieces: AltarPiece[] | 'failed' | null;
  files: ReadonlyMap<string, Metadata>;
  /** Our own wallet (the program's admin). What it signed is Ours; under everything else stands its maker's address. */
  houseAddress: PublicKey | null;
  /** The visitor keeps this space or makes something in it. */
  ownSpace?: boolean;
}

/** The whole shelf of one space; it never talks to the chain itself. */
export function AltarShelfView({ pieces, files, houseAddress, ownSpace, ...deal }: AltarShelfViewProps) {
  const [picked, setPicked] = useState<bigint | null>(null);
  const coin = coinOf(deal.spaceWord);
  const list = Array.isArray(pieces) ? shelfOrder(pieces) : [];
  const shown = list.find((p) => p.id === picked) ?? firstPiece(list, deal.has, deal.connected);
  const file = shown ? files.get(shown.uri) : undefined;
  const line = shown && houseAddress?.equals(shown.creator) ? ownFirstSentence(shown.uri, file) : undefined;

  return (
    <section className="altar-shelf" aria-labelledby="altar-shelf-title">
      <header className="altar-shelf__head">
        <h2 id="altar-shelf-title">For Your Altar</h2>
        <p>
          These pieces cost {coin}, not SOL. You receive {coin} in this {deal.spaceWord} for offerings and prayers.
        </p>
      </header>

      {pieces === null && (
        <p className="quiet-hint" role="status">
          Reading the shelf…
        </p>
      )}
      {pieces === 'failed' && (
        <p className="quiet-hint" role="status">
          The shelf didn&apos;t load.{' '}
          {deal.onReadAgain && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={deal.onReadAgain}>
              Try again
            </button>
          )}
        </p>
      )}
      {Array.isArray(pieces) && !shown && (
        <p className="quiet-hint">
          No piece for the Altar here yet. An artist with an offering in this {deal.spaceWord} can make one.
        </p>
      )}

      {shown && (
        <article className="altar-shelf__shown">
          <Picture uri={shown.uri} files={files} name={shown.name} large />
          <div className="altar-shelf__about">
            <h3>{shown.name}</h3>
            <p className="altar-shelf__maker">{makerLine(shown.creator, houseAddress)}</p>
            {line && <p className="altar-shelf__line">{line}</p>}
            <AltarPieceDeal
              piece={shown}
              {...deal}
              onTake={(piece) => {
                setPicked(piece.id); // what happens next is told under this piece, also when somebody else was faster
                deal.onTake(piece);
              }}
            />
          </div>
        </article>
      )}

      {list.length > 1 && (
        <div className="altar-shelf__row" role="group" aria-label="All pieces on this shelf">
          {list.map((p) => {
            const state = pieceState(p, deal.has, deal.connected);
            return (
              <button
                key={String(p.id)}
                type="button"
                className={`altar-tile altar-tile--${state}`}
                aria-pressed={p === shown}
                onClick={() => setPicked(p.id)}
              >
                <Picture uri={p.uri} files={files} name="" />
                <span className="altar-tile__name">{p.name}</span>
                <span className="altar-tile__cost">{state === 'all-taken' ? 'All taken' : `${amount(p.cost)} ${coin}`}</span>
                {state === 'ready' && <span className="altar-tile__mark">Within reach</span>}
              </button>
            );
          })}
        </div>
      )}

      {ownSpace && <p className="altar-shelf__rule">{ownWorkLine(coin)}</p>}
    </section>
  );
}

/** The piece's own picture. Without one, a quiet tile says so; never another piece's picture. */
function Picture({ uri, files, name, large }: { uri: string; files: ReadonlyMap<string, Metadata>; name: string; large?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = listingPicture(uri, files.get(uri));
  const className = `altar-picture${large ? ' altar-picture--large' : ''}`;
  if (!src || broken === src) {
    const waiting = !src && !files.has(uri);
    return <span className={`${className} altar-picture--none${waiting ? ' is-waiting' : ''}`}>{waiting || !large ? '' : 'No picture'}</span>;
  }
  return <img className={className} src={src} alt={name} width={large ? 800 : 160} height={large ? 800 : 160} loading="lazy" decoding="async" onError={() => setBroken(src)} />;
}
