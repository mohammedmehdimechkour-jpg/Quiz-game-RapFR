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
import { shouldUnlockJamalEasterEgg } from '../game/easterEgg';
import { calculateRank } from '../game/scoring';
import { GameConfig, RoundOutcome } from '../game/types';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { DifficultyBadge } from './DifficultyBadge';
import { Equalizer } from './Equalizer';
import { JamalBadge, JamalEasterEggBanner } from './JamalEasterEggBanner';

interface ResultsScreenProps {
  outcomes: RoundOutcome[];
  config: GameConfig;
  isNewRecord: boolean;
  bestScore: number;
  audio: SingleAudioController;
  onReplay: () => void;
  onHome: () => void;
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

    return {
      totalScore,
      artistsFound,
      titlesFound,
      totalFeats,
      featsFound,
      combos,
      rank,
    };
  }, [outcomes]);

  const isJamalUnlocked = useMemo(
    () => shouldUnlockJamalEasterEgg(config, outcomes),
    [config, outcomes]
  );

  const rankAccent = isJamalUnlocked
    ? 'text-amber-200 border-amber-400/55 bg-amber-500/15 shadow-[0_0_24px_rgba(245,197,66,0.22)]'
    : summary.rank.tier === 'diamond'
      ? 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      : summary.rank.tier === 'platinum'
        ? 'text-zinc-100 border-zinc-300/35 bg-zinc-400/12'
        : summary.rank.tier === 'gold'
          ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
          : summary.rank.tier === 'silver'
            ? 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10'
            : 'text-zinc-300 border-white/12 bg-white/[0.04]';

  const handleToggleTrackAudio = (previewUrl: string) => {
    if (audio.currentUrl === previewUrl) {
      audio.togglePlayPause();
    } else {
      audio.playTrack(previewUrl, true);
    }
  };

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-4xl flex-col px-5 py-8 sm:px-8 sm:py-12">
        {isJamalUnlocked && <JamalEasterEggBanner />}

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
                {isJamalUnlocked
                  ? 'Maîtrise totale sur le répertoire de Werenoi.'
                  : summary.rank.tagline}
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
                {isJamalUnlocked ? (
                  <JamalBadge size="md" />
                ) : (
                  summary.rank.title
                )}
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
