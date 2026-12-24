import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import { MemorialOfferings } from '../components/MemorialOfferings';
import { ShareCardModal } from '../components/ShareCardModal';
import { SpaceLookBar, useBrightness, useQuality, useSpaceLook } from '../components/SpaceLookBar';
import { SceneHoverLabel, SceneToast, SpaceInspector, useSceneInspector } from '../components/SpaceInspector';
import { MEMORIALS } from '../config/shrine';
import { orMissing } from '../lib/missingFile';
import { fetchCandles, isLitToday, lightCandle, rememberLit } from '../lib/candles';
import { findMomentBySlug, readMomentVigilState, saveMomentVigilState } from '../lib/moments';
import { readVigilStreak, recordVigilDay, type VigilStreakSnapshot } from '../lib/streak';
import type { SkyWeather } from '../scene/types';

const LazyMomentScene = lazy(
  orMissing(() => import('../scene/ShrineWebGPUScene').then((mod) => ({ default: mod.ShrineScene })))
);

export function MomentSpacePage() {
  const { slug } = useParams<{ slug: string }>();
  const moment = useMemo(() => findMomentBySlug(slug), [slug]);

  const [look, setLook, lookChanged] = useSpaceLook(
    moment ? `moment:${moment.slug}` : 'moment:missing',
    moment && { styleId: moment.styleId, renderAppearance: moment.renderAppearance }
  );
  const [brightness, setBrightness] = useBrightness();
  const [quality, setQuality] = useQuality();
  const scene = useSceneInspector(setLook, look.decor);

  const [candlesAdded, setCandlesAdded] = useState(0);
  /** Everyone's candles on this page; `null` while they aren't known. */
  const [total, setTotal] = useState<number | null>(null);
  const [lit, setLit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [streak, setStreak] = useState<VigilStreakSnapshot>(() => readVigilStreak());

  useEffect(() => {
    if (!moment) return;
    const saved = readMomentVigilState(moment.slug);
    setCandlesAdded(saved.candlesAdded);
    setNotes(saved.notes);
    setStatusMsg(null);
    setTotal(null);
    setLit(isLitToday(moment.slug));

    // Again whenever the visitor comes back to the tab: others may have lit candles meanwhile.
    const stop = new AbortController();
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchCandles(stop.signal).then((all) => {
        if (all && !stop.signal.aborted) setTotal(all[moment.slug] ?? 0);
      });
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stop.abort();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [moment]);

  if (!moment) {
    return (
      <div className="page-container">
        <section className="hero-panel">
          <h1>Sanctuary Not Found</h1>
          <p className="hero-panel__subtitle">
            There is no Moment or Memorial at this address.
          </p>
          <Link to="/m" className="btn btn--primary">
            Back to Moments &amp; Memorials
          </Link>
        </section>
      </div>
    );
  }

  const isQuietMemorial = moment.mode === 'memorial';
  const memorial = isQuietMemorial ? MEMORIALS[moment.slug] : undefined;

  const weather: SkyWeather = {
    momentum: isQuietMemorial ? 0 : 0.14,
    liquidityDepth: 0.45,
    mood: isQuietMemorial ? 'calm' : 'aurora',
    turbulence: 0.08,
    ridge: [0.42, 0.46, 0.48, 0.50, 0.49],
  };

  const handleLightCandle = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (busy) return;
    const cleanNote = noteInput.trim();
    let candlesNow = candlesAdded;

    if (!lit) {
      setBusy(true);
      const result = await lightCandle(moment.slug);
      setBusy(false);
      if (result.state === 'unavailable') {
        setStatusMsg("The candle couldn't be lit just now. Please try again in a moment.");
        return;
      }
      setTotal(result.candles);
      if (result.state === 'enough') {
        setStatusMsg('Many candles were lit from Your network today. Please come back tomorrow.');
        return;
      }
      rememberLit(moment.slug);
      setLit(true);
      candlesNow += 1;
      if (isQuietMemorial) {
        setStatusMsg('Your candle is lit. Everyone who comes here sees it.');
      } else {
        const nextStreak = recordVigilDay();
        setStreak(nextStreak);
        setStatusMsg(
          `Your lantern is lit, and everyone who comes here sees it. Streak: ${nextStreak.currentStreak} day(s) · ${nextStreak.embers} Embers.`
        );
      }
    } else {
      setStatusMsg('Your note is saved on this device.');
    }

    const nextNotes = cleanNote ? [cleanNote, ...notes].slice(0, 12) : notes;
    setCandlesAdded(candlesNow);
    setNotes(nextNotes);
    setNoteInput('');
    saveMomentVigilState(moment.slug, { candlesAdded: candlesNow, notes: nextNotes, userProposals: [] });
  };

  return (
    <div className="page-container page-container--space">
      <div className="shrine-layout">
        <div className="shrine-stage">
          <Suspense
            fallback={
              <div className="scene-fallback" role="status">
                <div className="scene-fallback__glyph" aria-hidden="true">
                  🏮
                </div>
                <p className="scene-fallback__title">Preparing {moment.title}...</p>
                <p className="scene-fallback__sub">Streaming 3D sanctuary statue</p>
              </div>
            }
          >
            <LazyMomentScene
              mint={`moment-${moment.slug}`}
              symbol={isQuietMemorial ? 'VIGIL' : 'MOMENT'}
              spaceKind="temple"
              weather={weather}
              lanternCount={Math.min(30, total ?? 0)}
              styleId={look.styleId}
              renderAppearance={look.renderAppearance}
              floorMode={moment.floorMode}
              hero={{ kind: 'statue', uri: moment.statueUri }}
              cosmeticLoadout={look.decor}
              offerings={isQuietMemorial ? [] : undefined}
              showcaseFill={!isQuietMemorial}
              brightness={brightness}
              quality={quality}
              onHoverChange={scene.setHover}
              onInspect={scene.setInfo}
              inspectOpen={scene.info !== null}
              onToast={scene.showToast}
            />
          </Suspense>

          <div className="stage-overlay stage-overlay--top">
            <div>
              <span className={`pill ${isQuietMemorial ? 'pill--live' : 'pill--gold'}`}>
                {moment.subtitle}
              </span>
              <h1 className="stage-title">{moment.title}</h1>
            </div>
            <div className="stage-top-actions">
              {!isQuietMemorial && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setShareOpen(true)}
                >
                  Share Card
                </button>
              )}
              {/* It explains Grace, Power and Astral: a memorial has none of them. */}
              {!isQuietMemorial && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDrawerOpen(true)}>
                  Temple mechanics ?
                </button>
              )}
            </div>
          </div>

          <div className="stage-overlay stage-overlay--bottom">
            <span className="quiet-hint">
              {isQuietMemorial
                ? 'No coin · no ranking'
                : 'An original statue, made for this page'}
            </span>
            {total !== null && <span className="pill">Candles lit: {total.toLocaleString('en-US')}</span>}
          </div>

          <SceneToast message={scene.toast} />
          <SpaceInspector
            info={scene.info}
            onClose={scene.close}
            spaceWord={isQuietMemorial ? 'Memorial' : 'Moment'}
            decorNow={look.decor}
            onTryDecor={scene.tryDecor}
          />
        </div>
        <SceneHoverLabel hover={scene.info ? null : scene.hover} />

        <SpaceLookBar
          kind="temple"
          fixedCentre
          look={look}
          onChange={setLook}
          changed={lookChanged}
          brightness={brightness}
          onBrightness={setBrightness}
          quality={quality}
          onQuality={setQuality}
        />

        <aside className="shrine-hud" aria-label="Moment vigil panel">
          {isQuietMemorial && (
            <div className="memorial-quiet-banner" role="note">
              <strong>A quiet memorial</strong>
              <p>
                This page has no coin, no ranking and no badges. Lighting a candle and leaving a note are free.
              </p>
            </div>
          )}

          <h2>{moment.title}</h2>
          <p className="hud-copy">{moment.lore}</p>

          {!isQuietMemorial && (
            <div className="onchain-stats-grid" aria-label="Moment Vigil Streak">
              <div className="stat-tile">
                <span className="stat-tile__label">Candles lit</span>
                <span className="stat-tile__value">{total === null ? '—' : total.toLocaleString('en-US')}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-tile__label">Your Streak</span>
                <span className="stat-tile__value">{streak.currentStreak}d ({streak.tierLabel})</span>
              </div>
              <div className="stat-tile">
                <span className="stat-tile__label">Vigil Embers</span>
                <span className="stat-tile__value">{streak.embers}</span>
              </div>
            </div>
          )}

          <form className="list-item-form" onSubmit={(e) => void handleLightCandle(e)}>
            <label htmlFor="moment-note-input" className="field-label">
              {isQuietMemorial ? 'Leave a quiet note of remembrance (optional)' : 'Leave a vigil note (optional)'}
            </label>
            <input
              id="moment-note-input"
              type="text"
              maxLength={120}
              className="text-input"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder={isQuietMemorial ? 'Write a peaceful remembrance message...' : 'Light a daily lantern with an intention...'}
            />
            <button type="submit" className="btn btn--primary btn--full" disabled={busy || (lit && !noteInput.trim())}>
              {busy
                ? 'Lighting…'
                : !lit
                  ? isQuietMemorial ? 'Light a candle (free)' : 'Light a lantern (free)'
                  : noteInput.trim() ? 'Save the note' : 'Lit for today. Come back tomorrow'}
            </button>
          </form>

          {statusMsg && (
            <p className="tx-banner" role="status">
              {statusMsg}
            </p>
          )}

          {memorial && <MemorialOfferings key={memorial.id} memorialId={memorial.id} inMemoryOf={memorial.inMemoryOf} />}

          {moment.sources.length > 0 && (
            <section className="crafter-card" aria-label="Sources">
              <strong>Sources</strong>
              <ul className="memorial-sources">
                {moment.sources.map((src) => (
                  <li key={src.url}>
                    <a href={src.url} target="_blank" rel="noreferrer">
                      {src.label} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="crafter-card" aria-label="Your notes">
            <strong>Your notes</strong>
            <p className="quiet-hint">
              {notes.length > 0 ? 'Kept on this device only.' : 'No notes yet. They stay on this device.'}
            </p>
            <ul className="memorial-tributes">
              {notes.map((msg, idx) => (
                <li key={`${idx}-${msg.slice(0, 12)}`}>{msg}</li>
              ))}
            </ul>
          </section>

          <div className="shrine-card__actions">
            <Link to="/m" className="btn btn--secondary btn--full">
              All Moments &amp; Memorials
            </Link>
          </div>
        </aside>
      </div>

      <MechanicsDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      {!isQuietMemorial && (
        <ShareCardModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          defaultBadges={['temple_keeper', 'repost_herald']}
          input={{
            spaceKind: 'moment',
            title: moment.title,
            subtitle: moment.tagline,
            statPrimaryLabel: total === null ? 'My candles' : 'Candles lit',
            statPrimaryValue: (total ?? candlesAdded).toLocaleString('en-US'),
            statSecondaryLabel: 'Sanctuary Mode',
            statSecondaryValue: 'Internet moment',
            streakText: `${streak.currentStreak}d · ${streak.embers} Embers`,
            routePath: `/m/${moment.slug}`,
          }}
        />
      )}
    </div>
  );
}
