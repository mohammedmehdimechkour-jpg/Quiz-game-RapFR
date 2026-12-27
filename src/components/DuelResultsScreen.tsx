import { useMemo, useState } from 'react';
import {
  Award,
  Home,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Swords,
  Trophy,
} from 'lucide-react';
import { FALLBACK_VINYL_IMAGE } from '../game/artists';
import { sanitizePlayerName, summarizeDuelMatch } from '../game/duel';
import { shouldUnlockJamalForDuelPlayer } from '../game/easterEgg';
import { DuelRoundOutcome, GameConfig } from '../game/types';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { DifficultyBadge } from './DifficultyBadge';
import { Equalizer } from './Equalizer';
import { JamalBadge, JamalEasterEggBanner } from './JamalEasterEggBanner';

interface DuelResultsScreenProps {
  outcomes: DuelRoundOutcome[];
  config: GameConfig;
  player1Name: string;
  player2Name: string;
  audio: SingleAudioController;
  onReplay: () => void;
  onConfigure: () => void;
  onHome: () => void;
}

export function DuelResultsScreen({
  outcomes,
  config,
  player1Name,
  player2Name,
  audio,
  onReplay,
  onConfigure,
  onHome,
}: DuelResultsScreenProps) {
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});
  const p1Label = sanitizePlayerName(player1Name, 'Joueur 1');
  const p2Label = sanitizePlayerName(player2Name, 'Joueur 2');

  const summary = useMemo(() => summarizeDuelMatch(outcomes), [outcomes]);
  const p1Jamal = useMemo(
    () => shouldUnlockJamalForDuelPlayer(config, outcomes, 'p1'),
    [config, outcomes]
  );
  const p2Jamal = useMemo(
    () => shouldUnlockJamalForDuelPlayer(config, outcomes, 'p2'),
    [config, outcomes]
  );
  const jamalWinners = useMemo(() => {
    const list: string[] = [];
    if (p1Jamal) list.push(p1Label);
    if (p2Jamal) list.push(p2Label);
    return list;
  }, [p1Jamal, p2Jamal, p1Label, p2Label]);

  const handleToggleTrackAudio = (previewUrl: string) => {
    if (audio.currentUrl === previewUrl) {
      audio.togglePlayPause();
    } else {
      audio.playTrack(previewUrl, true);
    }
  };

  const headline =
    summary.winner === 'p1'
      ? `Victoire de ${p1Label}`
      : summary.winner === 'p2'
        ? `Victoire de ${p2Label}`
        : 'Égalité parfaite !';

  const subline =
    summary.winner === 'draw'
      ? `Score identique après ${summary.totalTracks} pistes : la revanche s'impose.`
      : `${summary.scoreDelta} pts d'écart sur ${summary.totalTracks} pistes Rap FR.`;

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 py-8 sm:px-8 sm:py-12">
        {jamalWinners.length > 0 && (
          <JamalEasterEggBanner unlockedBy={jamalWinners} />
        )}

        {/* Podium Hero */}
        <section
          aria-label="Podium du duel"
          className="rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-9"
        >
          <div className="mb-6 flex flex-col items-start justify-between gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-amber-300">
                <Swords className="h-4 w-4" aria-hidden="true" />
                <span>Duel local — Partie 1 : Rap FR</span>
                <DifficultyBadge difficulty={config.difficulty} showMultiplier />
              </div>
              <h1
                data-testid="duel-winner-title"
                className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
              >
                {headline}
              </h1>
              <p className="text-sm text-zinc-400">{subline}</p>
            </div>

            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-400/12 text-amber-300 ring-1 ring-amber-400/30">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>

          {/* Head-to-Head Player Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(
              [
                {
                  id: 'p1' as const,
                  name: p1Label,
                  stats: summary.p1,
                  isWinner: summary.winner === 'p1',
                  isJamalUnlocked: p1Jamal,
                  accentText: 'text-emerald-400',
                  border:
                    summary.winner === 'p1'
                      ? 'border-emerald-500/60 bg-emerald-500/[0.08]'
                      : 'border-white/[0.08] bg-[#0D0F13]',
                },
                {
                  id: 'p2' as const,
                  name: p2Label,
                  stats: summary.p2,
                  isWinner: summary.winner === 'p2',
                  isJamalUnlocked: p2Jamal,
                  accentText: 'text-amber-300',
                  border:
                    summary.winner === 'p2'
                      ? 'border-amber-400/60 bg-amber-400/[0.08]'
                      : 'border-white/[0.08] bg-[#0D0F13]',
                },
              ] as const
            ).map((player) => (
              <div
                key={player.id}
                data-testid={`duel-summary-${player.id}`}
                className={`rounded-xl border p-5 ${player.border}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-base font-bold ${player.accentText}`}>
                        {player.name}
                      </span>
                      {player.isWinner && (
                        <span className="text-xs font-medium text-amber-300">
                          · Vainqueur
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400">
                      {player.isJamalUnlocked ? (
                        <JamalBadge size="sm" />
                      ) : (
                        <>
                          <Award className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{player.stats.rank.title}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-3xl font-bold tabular-nums text-white">
                      {player.stats.totalScore}
                    </div>
                    <div className="text-xs text-zinc-400">points</div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-4 text-xs sm:grid-cols-4">
                  <div>
                    <div className="text-zinc-400">Manches</div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                      {player.stats.roundsWon}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400">Artistes</div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                      {player.stats.artistsFound}/{summary.totalTracks}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400">Feats</div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-300">
                      {summary.totalFeats > 0
                        ? `${player.stats.featsFound}/${summary.totalFeats}`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400">Titres</div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-400">
                      {player.stats.titlesFound}/{summary.totalTracks}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Revanche (nouvelles pistes)</span>
            </button>
            <button
              type="button"
              onClick={onConfigure}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0D0F13] px-5 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Réglages</span>
            </button>
            <button
              type="button"
              onClick={onHome}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0D0F13] px-5 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Accueil</span>
            </button>
          </div>
        </section>

        {/* Track Recap with Per-Player Scores & Replay */}
        <section aria-labelledby="duel-recap-heading" className="mt-9">
          <div className="mb-4 flex items-center justify-between">
            <h2
              id="duel-recap-heading"
              className="text-lg font-semibold text-white"
            >
              Récapitulatif des pistes du duel
            </h2>
            <span className="text-xs text-zinc-500">
              Réécoute chaque extrait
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
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span className="font-semibold text-emerald-400">
                        {p1Label}: +{item.p1.breakdown.total}
                      </span>
                      <span className="text-zinc-600" aria-hidden="true">
                        /
                      </span>
                      <span className="font-semibold text-amber-300">
                        {p2Label}: +{item.p2.breakdown.total}
                      </span>
                    </div>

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
                      className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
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
