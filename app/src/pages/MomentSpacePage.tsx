import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MechanicsDrawer } from '../components/MechanicsDrawer';
import { ShareCardModal } from '../components/ShareCardModal';
import { SpaceLookBar, useBrightness, useQuality, useSpaceLook } from '../components/SpaceLookBar';
import { SceneHoverLabel, SceneToast, SpaceInspector, useSceneInspector } from '../components/SpaceInspector';
import { findMomentBySlug, readMomentVigilState, saveMomentVigilState } from '../lib/moments';
import { readVigilStreak, recordVigilDay, type VigilStreakSnapshot } from '../lib/streak';
import type { SkyWeather } from '../scene/types';

const LazyMomentScene = lazy(() =>
  import('../scene/ShrineWebGPUScene').then((mod) => ({ default: mod.ShrineScene }))
);

export function MomentSpacePage() {
  const { slug } = useParams<{ slug: string }>();
  const moment = useMemo(() => findMomentBySlug(slug), [slug]);

  const [look, setLook, lookChanged] = useSpaceLook(
    moment ? `moment:${moment.slug}` : 'moment:missing',
    moment?.styleId
  );
  const [brightness, setBrightness] = useBrightness();
  const [quality, setQuality] = useQuality();
  const scene = useSceneInspector(setLook, look.decor);

  const [candlesAdded, setCandlesAdded] = useState(0);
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
  }, [moment]);

  if (!moment) {
    return (
      <div className="page-container">
        <section className="hero-panel">
          <h1>Sanctuary Not Found</h1>
          <p className="hero-panel__subtitle">
            This Cultural Moment or Memorial slug is not in the Wave-1 directory.
          </p>
          <Link to="/m" className="btn btn--primary">
            Back to Moments &amp; Memorials
          </Link>
        </section>
      </div>
    );
  }

  const isQuietMemorial = moment.mode === 'memorial';
  const totalCandles = moment.baseVigils + candlesAdded;

  const weather: SkyWeather = {
    momentum: isQuietMemorial ? 0 : 0.14,
    liquidityDepth: 0.45,
    mood: isQuietMemorial ? 'calm' : 'aurora',
    turbulence: 0.08,
    ridge: [0.42, 0.46, 0.48, 0.50, 0.49],
  };

  const handleLightCandle = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const cleanNote = noteInput.trim();
    const nextCandles = candlesAdded + 1;
    const nextNotes = cleanNote ? [cleanNote, ...notes].slice(0, 12) : notes;
    setCandlesAdded(nextCandles);
    setNotes(nextNotes);
    setNoteInput('');
    saveMomentVigilState(moment.slug, {
      candlesAdded: nextCandles,
      notes: nextNotes,
      userProposals: [],
    });

    if (!isQuietMemorial) {
      const nextStreak = recordVigilDay();
      setStreak(nextStreak);
      setStatusMsg(
        `Lantern lit! Vigil Streak: ${nextStreak.currentStreak} day(s) · ${nextStreak.embers} Embers.`
      );
    } else {
      setStatusMsg('Quiet vigil candle lit in stillness. Zero tokens, zero rank, always free.');
    }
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
              lanternCount={Math.min(30, totalCandles)}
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
                {isQuietMemorial ? 'Quiet Memorial Mode · v1.15' : moment.subtitle}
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
            <span className="quiet-hint">
              {isQuietMemorial
                ? 'Zero Grace coin · Zero curve · Zero ranking'
                : 'Wave-1 Community Statue · Sculpted in Blender 5.1'}
            </span>
            <span className="pill">Vigil candles lit: {totalCandles}</span>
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
              <strong>Freeze v1.15 Quiet Memorial Mode Active</strong>
              <p>
                In accordance with Quiet List Policy, this sanctuary permanently disables Grace tokens, bonding curves,
                God Arena rankings, paid offerings, and flex badges. Candles and remembrance notes are free forever.
              </p>
            </div>
          )}

          <h2>{moment.title}</h2>
          <p className="hud-copy">{moment.lore}</p>

          {!isQuietMemorial && (
            <div className="onchain-stats-grid" aria-label="Moment Vigil Streak">
              <div className="stat-tile">
                <span className="stat-tile__label">Candles Lit</span>
                <span className="stat-tile__value">{totalCandles}</span>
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

          <form className="list-item-form" onSubmit={handleLightCandle}>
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
            <button type="submit" className="btn btn--primary btn--full">
              {isQuietMemorial ? 'Light a Quiet Candle (Free)' : 'Light Vigil Lantern'}
            </button>
          </form>

          {statusMsg && (
            <p className="tx-banner" role="status">
              {statusMsg}
            </p>
          )}

          {moment.sources.length > 0 && (
            <section className="crafter-card" aria-label="Verified reference citations">
              <strong>Verified Event Citations ({moment.sources.length} Distinct Domains)</strong>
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

          <section className="crafter-card" aria-label="Community Vigil Wall">
            <strong>Community Tributes</strong>
            <ul className="memorial-tributes">
              {[...notes, ...moment.seedTributes].map((msg, idx) => (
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
            statPrimaryLabel: 'Vigil Candles',
            statPrimaryValue: totalCandles.toLocaleString('en-US'),
            statSecondaryLabel: 'Sanctuary Mode',
            statSecondaryValue: 'Wave-1 Cultural Moment',
            streakText: `${streak.currentStreak}d · ${streak.embers} Embers`,
            routePath: `/m/${moment.slug}`,
          }}
        />
      )}
    </div>
  );
}
