import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  Home,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { FALLBACK_VINYL_IMAGE } from '../game/artists';
import { getDifficultyMeta } from '../game/difficulty';
import {
  calculateAccuracyRatio,
  calculateAverageSolveTimeSeconds,
  shouldUnlockJamalEasterEgg,
} from '../game/easterEgg';
import { calculateRank } from '../game/scoring';
import { GameConfig, RoundOutcome } from '../game/types';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { DifficultyBadge } from './DifficultyBadge';
import { Equalizer } from './Equalizer';
import {
  JamalAtmosphereBackdrop,
  JamalPlaque,
  JamalUnlockedStrip,
} from './JamalEasterEggBanner';
import { JamalTridentCanvas } from './JamalTridentCanvas';

interface ResultsScreenProps {
  outcomes: RoundOutcome[];
  config: GameConfig;
  isNewRecord: boolean;
  bestScore: number;
  audio: SingleAudioController;
  onReplay: () => void;
  onHome: () => void;
}

function formatFrenchNumber(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function ResultsScreen({
  outcomes,
  config,
  isNewRecord,
  bestScore,
  audio,
  onReplay,
  onHome,
}: ResultsScreenProps) {
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});

  const summary = useMemo(() => {
    const totalScore = outcomes.reduce((sum, o) => sum + o.breakdown.total, 0);
    const artistsFound = outcomes.filter((o) => o.foundMainArtist).length;
    const titlesFound = outcomes.filter((o) => o.foundTitle).length;
    const totalFeats = outcomes.reduce(
      (sum, o) => sum + o.track.featuredArtists.length,
      0
    );
    const featsFound = outcomes.reduce(
      (sum, o) => sum + o.foundFeaturedArtists.length,
      0
    );
    const combos = outcomes.filter((o) => o.breakdown.isFullCombo).length;
    const rank = calculateRank(totalScore, outcomes);
    const accuracy = calculateAccuracyRatio(outcomes);
    const accuracyPercent = Math.round(accuracy.ratio * 100);
    const avgTimeSeconds = calculateAverageSolveTimeSeconds(outcomes);

    return {
      totalScore,
      artistsFound,
      titlesFound,
      totalFeats,
      featsFound,
      combos,
      rank,
      accuracy,
      accuracyPercent,
      avgTimeSeconds,
    };
  }, [outcomes]);

  const isJamalUnlocked = useMemo(
    () => shouldUnlockJamalEasterEgg(config, outcomes),
    [config, outcomes]
  );

  const difficultyMeta = useMemo(
    () => getDifficultyMeta(config.difficulty),
    [config.difficulty]
  );

  const handleToggleTrackAudio = (previewUrl: string) => {
    if (!previewUrl) return;
    if (audio.currentUrl === previewUrl) {
      audio.togglePlayPause();
    } else {
      audio.playTrack(previewUrl, true);
    }
  };

  // Dedicated dark brutal forged-metal Werenoi Easter Egg experience
  if (isJamalUnlocked) {
    const multiplierLabel =
      difficultyMeta.multiplier !== 1
        ? ` (${difficultyMeta.multiplierLabel})`
        : '';
    const difficultyShortLabel = difficultyMeta.shortLabel;

    return (
      <main
        data-testid="jamal-easter-egg"
        className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-[#07080A] text-[#F4F5F7]"
      >
        {/* Slow animated dark charcoal smoke & dim central halo (zero sparkles) */}
        <JamalAtmosphereBackdrop />

        {/* Foreground semantic DOM layout */}
        <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-[1380px] flex-1 flex-col justify-between px-5 py-5 sm:px-8 sm:py-6 lg:px-10">
          {/* Top Header: Brand Lockup (Left) + Riveted "NIVEAU JAMAL" Plaque (Center) */}
          <header className="relative z-20 grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <div className="font-display text-2xl font-bold tracking-tight text-[#2DA36B]">
                Quiz Game
              </div>
              <p className="mt-0.5 text-xs font-medium text-zinc-400">
                Partie 1 — Blind Test : Rap FR · Werenoi Spécial
              </p>
            </div>

            <div
              data-testid="final-rank"
              className="flex justify-center lg:col-span-4"
            >
              <JamalPlaque size="lg" />
            </div>

            <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />
          </header>

          {/* Single 3D Three.js rotating forged trident canvas: inline centered on mobile, full-stage behind center spine on desktop */}
          <div
            data-testid="jamal-trident"
            className="pointer-events-none relative z-[5] mx-auto my-2 h-[300px] w-full max-w-[380px] sm:h-[340px] lg:absolute lg:inset-0 lg:my-0 lg:h-full lg:max-w-none"
          >
            <JamalTridentCanvas variant="hero" className="h-full w-full" />
          </div>

          {/* Main 3-Zone Showcase: Left Stats | Center VRAI JAMAL | Right Found Tracks */}
          <div className="relative z-20 my-2 grid flex-1 grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
            {/* Center Showcase on mobile first (below trident), center column on desktop */}
            <section
              aria-label="Easter Egg Vrai Jamal"
              className="order-1 flex flex-col items-center justify-end text-center lg:order-2 lg:col-span-6 lg:min-h-[620px] lg:pb-3"
            >
              {/* Spacer on desktop so the monumental 3D trident head owns the center frame */}
              <div className="hidden flex-1 lg:block" aria-hidden="true" />

              <h1
                data-testid="jamal-headline"
                className="jamal-bronze-text jamal-title-reveal text-5xl leading-[0.95] font-black tracking-[0.06em] uppercase sm:text-6xl lg:text-[74px] xl:text-[82px]"
              >
                VRAI JAMAL
              </h1>

              <div className="mt-3">
                <JamalUnlockedStrip accuracyPercent={summary.accuracyPercent} />
              </div>

              {/* Action Buttons (always z-20 above canvas, 100% clickable) */}
              <div className="mt-6 flex w-full max-w-md flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={onReplay}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-emerald-500/45 bg-[#154F37] px-6 py-2.5 text-sm font-semibold text-zinc-100 shadow-[0_6px_20px_rgba(0,0,0,0.65)] transition-colors hover:border-emerald-400/70 hover:bg-[#1B6547] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Rejouer (Nouvelle partie)</span>
                </button>
                <button
                  type="button"
                  onClick={onHome}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#16181C] px-6 py-2.5 text-sm font-semibold text-zinc-200 shadow-[0_6px_20px_rgba(0,0,0,0.65)] transition-colors hover:border-white/30 hover:bg-[#202329] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:w-auto"
                >
                  <Home className="h-4 w-4" aria-hidden="true" />
                  <span>Retour à l&apos;accueil</span>
                </button>
              </div>
            </section>

            {/* Left Column: Statistiques de la partie */}
            <section
              aria-label="Statistiques de la partie"
              className="jamal-dark-card order-2 rounded-xl p-5 lg:order-1 lg:col-span-3"
            >
              <h2 className="border-b border-[#C6A15B]/20 pb-3 font-sans text-xs font-bold tracking-[0.09em] text-[#D7BE8A] uppercase">
                Statistiques de la partie
              </h2>

              <dl className="mt-4 space-y-3.5 text-sm">
                <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <dt className="text-zinc-400">- Score final :</dt>
                  <dd
                    data-testid="final-score"
                    className="font-mono font-bold tabular-nums text-white"
                  >
                    {formatFrenchNumber(summary.totalScore)} pts
                    {multiplierLabel}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <dt className="text-zinc-400">- Précision :</dt>
                  <dd className="font-mono font-bold tabular-nums text-white">
                    {summary.accuracyPercent}% ({summary.accuracy.foundElements}/
                    {summary.accuracy.totalElements})
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <dt className="text-zinc-400">- Temps moyen :</dt>
                  <dd className="font-mono font-bold tabular-nums text-white">
                    {summary.avgTimeSeconds.toFixed(1)}s
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-zinc-400">- Mode :</dt>
                  <dd className="font-semibold text-white">
                    {difficultyShortLabel}
                  </dd>
                </div>
              </dl>

              {isNewRecord && summary.totalScore > 0 && (
                <p className="mt-4 border-t border-[#C6A15B]/15 pt-3 text-xs font-medium text-[#D7BE8A]">
                  Nouveau record personnel · Meilleur :{' '}
                  {formatFrenchNumber(bestScore)} pts
                </p>
              )}
            </section>

            {/* Right Column: Pistes trouvées (with click-to-listen audio replay) */}
            <section
              aria-label="Pistes trouvées"
              className="jamal-dark-card order-3 rounded-xl p-5 lg:order-3 lg:col-span-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#C6A15B]/20 pb-3">
                <h2 className="font-sans text-xs font-bold tracking-[0.09em] text-[#D7BE8A] uppercase">
                  Pistes trouvées
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {summary.titlesFound}/{outcomes.length}
                </span>
              </div>

              <ul className="mt-3 max-h-[300px] divide-y divide-white/[0.05] overflow-y-auto pr-1">
                {outcomes.map((item, idx) => {
                  const isThisPlaying =
                    Boolean(item.track.previewUrl) &&
                    audio.currentUrl === item.track.previewUrl &&
                    audio.isPlaying;
                  const fullyFound =
                    item.foundMainArtist &&
                    item.foundTitle &&
                    item.foundFeaturedArtists.length ===
                      item.track.featuredArtists.length;
                  const partiallyFound =
                    item.foundMainArtist ||
                    item.foundTitle ||
                    item.foundFeaturedArtists.length > 0;

                  return (
                    <li
                      key={`${item.track.trackId}-${idx}`}
                      className="flex items-center justify-between gap-2.5 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleTrackAudio(item.track.previewUrl)
                        }
                        disabled={!item.track.previewUrl}
                        aria-label={
                          isThisPlaying
                            ? `Mettre en pause ${item.track.cleanTitle}`
                            : `Réécouter ${item.track.cleanTitle}`
                        }
                        className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left transition-colors disabled:cursor-default"
                      >
                        <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-zinc-500">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-sm font-medium text-zinc-200 group-hover:text-white">
                          {item.track.cleanTitle}
                        </span>
                        {isThisPlaying ? (
                          <Pause
                            className="h-3.5 w-3.5 shrink-0 fill-current text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : item.track.previewUrl ? (
                          <Play
                            className="h-3 w-3 shrink-0 fill-current text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>

                      <span
                        title={
                          fullyFound
                            ? 'Piste trouvée'
                            : partiallyFound
                              ? 'Partiellement trouvée'
                              : 'Manquée'
                        }
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] ${
                          fullyFound
                            ? 'bg-[#1D7F4F] text-white'
                            : partiallyFound
                              ? 'bg-[#7A5B2A] text-amber-100'
                              : 'bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {fullyFound || partiallyFound ? (
                          <Check className="h-3.5 w-3.5 stroke-[2.8]" aria-hidden="true" />
                        ) : (
                          <X className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      </main>
    );
  }

  // Standard Results Screen (untouched when Easter Egg is not triggered)
  const rankAccent =
    summary.rank.tier === 'diamond'
      ? 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      : summary.rank.tier === 'platinum'
        ? 'text-zinc-100 border-zinc-300/35 bg-zinc-400/12'
        : summary.rank.tier === 'gold'
          ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
          : summary.rank.tier === 'silver'
            ? 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10'
            : 'text-zinc-300 border-white/12 bg-white/[0.04]';

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-4xl flex-col px-5 py-8 sm:px-8 sm:py-12">
        {/* Final Score & Certification Hero */}
        <section
          aria-label="Résultat final"
          className="rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-9"
        >
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-400">
                <span>Partie 1 — Rap FR</span>
                <span aria-hidden="true">·</span>
                <DifficultyBadge difficulty={config.difficulty} showMultiplier />
                <span aria-hidden="true">·</span>
                <span>{outcomes.length} pistes jouées</span>
                {isNewRecord && summary.totalScore > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-400">
                      Nouveau record personnel
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-baseline gap-3">
                <h1
                  data-testid="final-score"
                  className="font-mono text-4xl font-bold tracking-tight tabular-nums text-white sm:text-5xl"
                >
                  {summary.totalScore}
                </h1>
                <span className="text-lg font-medium text-zinc-400">pts</span>
              </div>

              <p className="max-w-lg text-sm text-zinc-400">
                {summary.rank.tagline}
              </p>
            </div>

            {/* Certification Rank Plaque */}
            <div
              className={`flex shrink-0 flex-col items-start gap-1.5 rounded-2xl border px-5 py-4 sm:items-end ${rankAccent}`}
            >
              <div className="flex items-center gap-2 text-xs font-medium opacity-80">
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>Rang obtenu</span>
              </div>
              <div
                data-testid="final-rank"
                className="font-display text-xl font-bold tracking-tight"
              >
                {summary.rank.title}
              </div>
              <div className="font-mono text-xs tabular-nums opacity-75">
                Meilleur score : {bestScore} pts
              </div>
            </div>
          </div>

          {/* Detailed Stats Row */}
          <div className="mt-7 grid grid-cols-2 gap-4 border-t border-white/[0.08] pt-6 sm:grid-cols-4">
            <div>
              <div className="text-xs text-zinc-400">Artistes trouvés</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
                {summary.artistsFound} / {outcomes.length}
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Feats trouvés</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-300">
                {summary.totalFeats > 0
                  ? `${summary.featsFound} / ${summary.totalFeats}`
                  : '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Sons trouvés</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-400">
                {summary.titlesFound} / {outcomes.length}
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Combos parfaits</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold tabular-nums text-white">
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>{summary.combos}</span>
              </div>
            </div>
          </div>

          {/* Primary & Secondary Actions */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Rejouer (nouvelles pistes)</span>
            </button>
            <button
              type="button"
              onClick={onHome}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0D0F13] px-6 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Retour à l’accueil</span>
            </button>
          </div>
        </section>

        {/* Track Recap with Audio Replay */}
        <section aria-labelledby="recap-heading" className="mt-9">
          <div className="mb-4 flex items-center justify-between">
            <h2
              id="recap-heading"
              className="text-lg font-semibold text-white"
            >
              Récapitulatif des pistes
            </h2>
            <span className="text-xs text-zinc-500">
              Clique sur lecture pour réécouter un extrait
            </span>
          </div>

          <ul className="divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#14161B]">
            {outcomes.map((item, idx) => {
              const isThisPlaying =
                audio.currentUrl === item.track.previewUrl && audio.isPlaying;
              const coverSrc =
                !failedCovers[item.track.trackId] && item.track.artworkUrl
                  ? item.track.artworkUrl
                  : FALLBACK_VINYL_IMAGE;

              return (
                <li
                  key={`${item.track.trackId}-${idx}`}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="w-5 shrink-0 text-center font-mono text-xs tabular-nums text-zinc-500">
                      {idx + 1}
                    </span>

                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#0D0F13]">
                      <img
                        src={coverSrc}
                        alt={`Pochette de ${item.track.cleanTitle}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedCovers((prev) => ({
                            ...prev,
                            [item.track.trackId]: true,
                          }))
                        }
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-white">
                          {item.track.rawTrackName}
                        </p>
                        {isThisPlaying && (
                          <Equalizer active={true} size="sm" tone="emerald" />
                        )}
                      </div>
                      <p className="truncate text-xs text-zinc-400">
                        <span className="text-zinc-200">
                          {item.track.mainArtist}
                        </span>
                        {item.track.featuredArtists.length > 0 && (
                          <span className="text-amber-300/90">
                            {' '}
                            feat. {item.track.featuredArtists.join(', ')}
                          </span>
                        )}
                        <span className="text-zinc-600" aria-hidden="true">
                          {' '}
                          ·{' '}
                        </span>
                        <span>{item.track.albumName}</span>
                      </p>

                      {/* Clean unboxed found indicators */}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            item.foundMainArtist
                              ? 'text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          {item.foundMainArtist ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <X className="h-3 w-3" aria-hidden="true" />
                          )}
                          Artiste
                        </span>

                        {item.track.featuredArtists.length > 0 && (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              item.foundFeaturedArtists.length ===
                              item.track.featuredArtists.length
                                ? 'text-emerald-400'
                                : item.foundFeaturedArtists.length > 0
                                  ? 'text-amber-300'
                                  : 'text-zinc-500'
                            }`}
                          >
                            {item.foundFeaturedArtists.length > 0 ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <X className="h-3 w-3" aria-hidden="true" />
                            )}
                            Feat ({item.foundFeaturedArtists.length}/
                            {item.track.featuredArtists.length})
                          </span>
                        )}

                        <span
                          className={`inline-flex items-center gap-1 ${
                            item.foundTitle
                              ? 'text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          {item.foundTitle ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <X className="h-3 w-3" aria-hidden="true" />
                          )}
                          Titre
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <span className="font-mono text-sm font-semibold tabular-nums text-emerald-400">
                      +{item.breakdown.total} pts
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        handleToggleTrackAudio(item.track.previewUrl)
                      }
                      aria-label={
                        isThisPlaying
                          ? `Mettre en pause ${item.track.cleanTitle}`
                          : `Réécouter ${item.track.cleanTitle}`
                      }
                      className={`inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                        isThisPlaying
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/10 bg-[#0D0F13] text-zinc-200 hover:border-emerald-500/40 hover:text-white'
                      }`}
                    >
                      {isThisPlaying ? (
                        <>
                          <Pause
                            className="h-3.5 w-3.5 fill-current"
                            aria-hidden="true"
                          />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play
                            className="h-3.5 w-3.5 fill-current"
                            aria-hidden="true"
                          />
                          <span>Écouter</span>
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}
