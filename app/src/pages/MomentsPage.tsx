import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SpacePreview } from '../components/SpacePreview';
import {
  MOMENTS_CATALOG,
  readMomentVigilState,
  verifyMemorialProposal,
  type MomentMode,
} from '../lib/moments';

interface ProposalRecord {
  title: string;
  mode: MomentMode;
  summary: string;
  hosts: string[];
  createdAt: string;
}

const PROPOSALS_KEY = 'gaf.moment.proposals.v1';

export function MomentsPage() {
  const [filter, setFilter] = useState<'all' | MomentMode>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [propTitle, setPropTitle] = useState('');
  const [propMode, setPropMode] = useState<MomentMode>('moment');
  const [propSummary, setPropSummary] = useState('');
  const [src1, setSrc1] = useState('');
  const [src2, setSrc2] = useState('');
  const [propNote, setPropNote] = useState<string | null>(null);
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);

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

  const handleSubmitProposal = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validation.valid) {
      setPropNote(validation.errors[0] ?? 'Please review the verification requirements below.');
      return;
    }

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
    setPropNote(
      propMode === 'memorial'
        ? 'Saved on this device. A person checks both sources before a memorial opens.'
        : 'Saved on this device.'
    );
  };

  return (
    <div className="page-container">
      <section className="hero-panel shop-hero" aria-labelledby="moments-heading">
        <div className="shop-hero__head">
          <div>
            <span className="eyebrow">Freeze v1.15 · Cultural Archive &amp; Quiet Event Policy</span>
            <h1 id="moments-heading" className="hero-panel__title">
              Moments &amp; Quiet Event Memorials
            </h1>
            <p className="hero-panel__subtitle">
              Lighthearted Wave-1 internet &amp; wildlife statues live alongside{' '}
              <strong>Quiet Event Memorials</strong> — keeping sensitive remembrance apart from token rows, Arena rankings, and coins.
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
          <span className="pill pill--gold">4 Wave-1 Cultural Moments</span>
          <span className="pill pill--live">Memorials need two sources</span>
        </div>
      </section>

      {drawerOpen && (
        <section className="shop-drawer" aria-labelledby="moment-proposal-title">
          <div className="shop-drawer__header">
            <div>
              <span className="eyebrow">Two sources, then a person checks</span>
              <h2 id="moment-proposal-title">Propose a Wave-2 Cultural Moment or Quiet Memorial</h2>
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDrawerOpen(false)}>
              Close
            </button>
          </div>

          <form className="shop-drawer__fields moments-proposal-form" onSubmit={handleSubmitProposal}>
            <div className="shop-form-row">
              <div className="shop-field">
                <label htmlFor="moment-title-input" className="field-label">
                  Title (3–48 chars)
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
                  Space Classification
                </label>
                <select
                  id="moment-mode-select"
                  className="text-input"
                  value={propMode}
                  onChange={(e) => setPropMode(e.target.value as MomentMode)}
                >
                  <option value="moment">Cultural Moment (Lighthearted / Community)</option>
                  <option value="memorial">Quiet memorial (two sources)</option>
                </select>
              </div>
            </div>

            {propMode === 'memorial' && (
              <div className="shop-form-row">
                <div className="shop-field">
                  <label htmlFor="moment-src1" className="field-label">
                    Verification Source #1 (https://)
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
                    Verification Source #2 (Distinct Domain)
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
                Context &amp; Community Meaning (16–260 chars)
              </label>
              <textarea
                id="moment-summary-input"
                rows={2}
                maxLength={260}
                className="text-input"
                value={propSummary}
                onChange={(e) => setPropSummary(e.target.value)}
                placeholder="Describe why this story or quiet vigil belongs in the sanctuary archive..."
              />
            </div>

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

            {propNote && (
              <p className="tx-banner" role="status">
                {propNote}
              </p>
            )}

            <button type="submit" className="btn btn--primary" disabled={!validation.valid}>
              Submit Community Proposal
            </button>
          </form>

          {proposals.length > 0 && (
            <div className="moments-submitted-list">
              <h3>Your Submitted Queue ({proposals.length})</h3>
              <ul>
                {proposals.map((p, idx) => (
                  <li key={`${p.title}-${idx}`}>
                    <strong>{p.title}</strong> ({p.mode === 'memorial' ? 'Quiet Memorial' : 'Cultural Moment'}) · {p.createdAt}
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
                ['moment', 'Cultural Moments (4)'],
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

        <div className="shrine-grid">
          {visibleMoments.map((entry) => {
            const localVigil = readMomentVigilState(entry.slug);
            return (
              <article
                key={entry.id}
                className={`shrine-card shrine-card--pictured${entry.mode === 'memorial' ? ' moment-card--memorial' : ''}`}
              >
                <SpacePreview kind="temple" styleId={entry.styleId} />
                <div className="shrine-card__top">
                  <span className={`pill ${entry.mode === 'memorial' ? 'pill--live' : 'pill--gold'}`}>
                    {entry.mode === 'memorial' ? 'Quiet memorial' : 'Moment'}
                  </span>
                  {localVigil.candlesAdded > 0 && (
                    <span className="pill pill--subtle">You lit {localVigil.candlesAdded}</span>
                  )}
                </div>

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
