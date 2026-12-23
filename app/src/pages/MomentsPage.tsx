import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Link } from 'react-router-dom';
import { SpacePreview } from '../components/SpacePreview';
import { fetchCandles } from '../lib/candles';
import {
  MOMENTS_CATALOG,
  momentPictureUri,
  verifyMemorialProposal,
  type MomentMode,
} from '../lib/moments';
import { proposalNote, sendProposal } from '../lib/proposals';
import { SymbolPicker } from '../components/SymbolPicker';

interface ProposalRecord {
  title: string;
  mode: MomentMode;
  summary: string;
  hosts: string[];
  createdAt: string;
}

/** What this device has sent. The proposals of v1 were kept here only and never reached us, so they aren't shown as sent. */
const PROPOSALS_KEY = 'gaf.moment.proposals.v2';

export function MomentsPage() {
  const [filter, setFilter] = useState<'all' | MomentMode>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [propTitle, setPropTitle] = useState('');
  const [propMode, setPropMode] = useState<MomentMode>('moment');
  const [propSummary, setPropSummary] = useState('');
  const [src1, setSrc1] = useState('');
  const [src2, setSrc2] = useState('');
  const [propSymbol, setPropSymbol] = useState<string | null>(null);
  const [propNote, setPropNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const { publicKey } = useWallet();
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);

  /** Everyone's candles, page by page; `null` while they aren't known, and then no number is shown. */
  const [candles, setCandles] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    void fetchCandles(stop.signal).then((all) => {
      if (!stop.signal.aborted) setCandles(all);
    });
    return () => stop.abort();
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROPOSALS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ProposalRecord[];
        if (Array.isArray(parsed)) setProposals(parsed);
      }
    } catch {
      // Ignore unavailable storage
    }
  }, []);

  const visibleMoments = useMemo(() => {
    if (filter === 'all') return MOMENTS_CATALOG;
    return MOMENTS_CATALOG.filter((m) => m.mode === filter);
  }, [filter]);

  const validation = useMemo(
    () =>
      verifyMemorialProposal({
        title: propTitle,
        summary: propSummary,
        mode: propMode,
        sourceUrls: propMode === 'memorial' ? [src1, src2] : [src1],
      }),
    [propTitle, propSummary, propMode, src1, src2]
  );

  const handleSubmitProposal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    if (!validation.valid) {
      setPropNote(validation.errors[0] ?? 'Please review the verification requirements below.');
      return;
    }

    setSending(true);
    setPropNote(null);
    const result = await sendProposal({
      mode: propMode,
      title: propTitle.trim(),
      summary: propSummary.trim(),
      sources: propMode === 'memorial' ? [src1.trim(), src2.trim()] : [],
      wallet: publicKey?.toBase58() ?? null,
      symbol: propMode === 'memorial' ? propSymbol : null,
    });
    setSending(false);
    setPropNote(proposalNote(result, propMode));
    if (result !== 'first' && result !== 'later') return; // the form keeps its text

    const next: ProposalRecord = {
      title: propTitle.trim(),
      mode: propMode,
      summary: propSummary.trim(),
      hosts: validation.distinctHosts,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const updated = [next, ...proposals].slice(0, 8);
    setProposals(updated);
    try {
      localStorage.setItem(PROPOSALS_KEY, JSON.stringify(updated));
    } catch {
      // Safe fallback
    }
    setPropTitle('');
    setPropSummary('');
    setSrc1('');
    setSrc2('');
    setPropSymbol(null);
  };

  return (
    <div className="page-container">
      <section className="hero-panel shop-hero" aria-labelledby="moments-heading">
        <div className="shop-hero__head">
          <div>
            <div className="hero-panel__badge">What the internet laughed at, and what it mourned</div>
            <h1 id="moments-heading" className="hero-panel__title">
              Moments &amp; quiet memorials
            </h1>
            <p className="hero-panel__subtitle">
              Light-hearted statues for the internet's animals, and beside them <strong>quiet memorials</strong>: a place to light
              a candle, with no coin and no ranking.
            </p>
          </div>
          <div className="shop-hero__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
            >
              {drawerOpen ? 'Hide Proposal Form' : 'Propose a Moment or Memorial'}
            </button>
          </div>
        </div>

        <div className="shop-stats-strip">
          <span className="pill pill--gold">4 Moments</span>
          <span className="pill pill--live">Memorials need two sources</span>
        </div>
      </section>

      {drawerOpen && (
        <section className="shop-drawer" aria-labelledby="moment-proposal-title">
          <div className="shop-drawer__header">
            <div>
              <div className="hero-panel__badge">Two sources, then a person checks</div>
              <h2 id="moment-proposal-title">Propose a Moment or a quiet memorial</h2>
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDrawerOpen(false)}>
              Close
            </button>
          </div>

          <form className="shop-drawer__fields moments-proposal-form" onSubmit={(e) => void handleSubmitProposal(e)}>
            <div className="shop-form-row">
              <div className="shop-field">
                <label htmlFor="moment-title-input" className="field-label">
                  Title (3–48 characters)
                </label>
                <input
                  id="moment-title-input"
                  type="text"
                  maxLength={48}
                  className="text-input"
                  value={propTitle}
                  onChange={(e) => setPropTitle(e.target.value)}
                  placeholder="e.g. Harbor Seal Guardian"
                />
              </div>

              <div className="shop-field">
                <label htmlFor="moment-mode-select" className="field-label">
                  What kind of page?
                </label>
                <select
                  id="moment-mode-select"
                  className="text-input"
                  value={propMode}
                  onChange={(e) => setPropMode(e.target.value as MomentMode)}
                >
                  <option value="moment">Moment (light-hearted)</option>
                  <option value="memorial">Quiet memorial (two articles)</option>
                </select>
              </div>
            </div>

            {propMode === 'memorial' && (
              <div className="shop-form-row">
                <div className="shop-field">
                  <label htmlFor="moment-src1" className="field-label">
                    First article (link)
                  </label>
                  <input
                    id="moment-src1"
                    type="url"
                    className="text-input"
                    value={src1}
                    onChange={(e) => setSrc1(e.target.value)}
                  />
                </div>
                <div className="shop-field">
                  <label htmlFor="moment-src2" className="field-label">
                    Second article, from another site (link)
                  </label>
                  <input
                    id="moment-src2"
                    type="url"
                    className="text-input"
                    value={src2}
                    onChange={(e) => setSrc2(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="shop-field">
              <label htmlFor="moment-summary-input" className="field-label">
                What happened, and why it matters (16–260 characters)
              </label>
              <textarea
                id="moment-summary-input"
                rows={2}
                maxLength={260}
                className="text-input"
                value={propSummary}
                onChange={(e) => setPropSummary(e.target.value)}
                placeholder="A few plain sentences are enough."
              />
            </div>

            {propMode === 'memorial' && <SymbolPicker value={propSymbol} onChange={setPropSymbol} />}

            {/* An empty form isn't a mistake: nothing is listed before someone types, nor right after sending. */}
            {(propTitle || propSummary || src1 || src2) && (
              <div className={`unbranded-check ${validation.valid ? 'is-ok' : 'is-warn'}`} role="status">
                {validation.valid ? (
                  <span>
                    {propMode === 'memorial' ? 'Two different sites given. A person still checks them.' : 'Looks complete.'}
                  </span>
                ) : (
                  <ul>
                    {validation.errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {propNote && (
              <p className="tx-banner" role="status">
                {propNote}
              </p>
            )}

            <p className="quiet-hint">
              {publicKey
                ? "Your wallet address goes with it, so We know who was first."
                : 'You can send it without a wallet. With one connected, We know who was first.'}
            </p>
            <button type="submit" className="btn btn--primary" disabled={!validation.valid || sending}>
              {sending ? 'Sending…' : 'Send it to Us'}
            </button>
          </form>

          {proposals.length > 0 && (
            <div className="moments-submitted-list">
              <h3>Sent from this device ({proposals.length})</h3>
              <ul>
                {proposals.map((p, idx) => (
                  <li key={`${p.title}-${idx}`}>
                    <strong>{p.title}</strong> ({p.mode === 'memorial' ? 'Quiet memorial' : 'Moment'}) · {p.createdAt}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="section-block" aria-labelledby="moments-grid-heading">
        <div className="arena-toolbar moments-toolbar">
          <div>
            <h2 id="moments-grid-heading">Sanctuary Archive &amp; Vigils</h2>
            <p className="section-sub">
              Click any statue space to enter its interactive 3D WebGPU sanctuary or light a daily candle.
            </p>
          </div>
          <div className="tab-strip tab-strip--compact" role="tablist" aria-label="Filter Moments and Memorials">
            {(
              [
                ['all', `All (${MOMENTS_CATALOG.length})`],
                ['moment', 'Moments (4)'],
                ['memorial', 'Quiet Memorials (1)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`tab-btn${filter === key ? ' tab-btn--active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={`shrine-grid${visibleMoments.length === 5 ? ' cards-in-one-row' : ''}`}>
          {visibleMoments.map((entry) => {
            const lit = candles?.[entry.slug] ?? 0;
            return (
              <article
                key={entry.id}
                className={`shrine-card shrine-card--pictured${entry.mode === 'memorial' ? ' moment-card--memorial' : ''}`}
              >
                <SpacePreview
                  kind="temple"
                  styleId={entry.styleId}
                  label={entry.mode === 'memorial' ? 'Memorial' : 'Moment'}
                  picture={{ uri: momentPictureUri(entry.slug), alt: `The statue of ${entry.title}`, tone: entry.mode }}
                />
                {lit > 0 && (
                  <div className="shrine-card__top">
                    <span className="pill pill--subtle">
                      {lit.toLocaleString('en-US')} {lit === 1 ? 'candle' : 'candles'} lit
                    </span>
                  </div>
                )}

                <h3 className="shrine-card__name">{entry.title}</h3>
                <p className="shrine-card__tagline">{entry.tagline}</p>

                {entry.mode === 'memorial' && (
                  <p className="quiet-hint">
                    No coin · no ranking · a free candle
                  </p>
                )}

                <div className="shrine-card__actions">
                  <Link to={`/m/${entry.slug}`} className="btn btn--secondary btn--full">
                    {entry.mode === 'memorial' ? 'Enter Quiet Memorial' : 'Enter Moment Sanctuary'}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
