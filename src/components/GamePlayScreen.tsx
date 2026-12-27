import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  Disc3,
  Eye,
  Flame,
  LogOut,
  Pause,
  Play,
  Send,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FALLBACK_VINYL_IMAGE } from '../game/artists';
import { getDifficultyMeta, pickAudioPlaybackProfile } from '../game/difficulty';
import { evaluateFreeGuess } from '../game/matcher';
import { buildQcmQuestions } from '../game/qcm';
import { calculateRoundScore } from '../game/scoring';
import { playComboChime, playHitChime, playMissTone } from '../game/soundFx';
import {
  GameConfig,
  NormalizedTrack,
  QcmStep,
  RoundOutcome,
} from '../game/types';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { DifficultyBadge } from './DifficultyBadge';
import { Equalizer } from './Equalizer';

interface GamePlayScreenProps {
  tracks: NormalizedTrack[];
  artistTracksMap: Map<string, NormalizedTrack[]>;
  allPoolTracks: NormalizedTrack[];
  config: GameConfig;
  audio: SingleAudioController;
  onFinishGame: (outcomes: RoundOutcome[]) => void;
  onQuit: () => void;
}

function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function GamePlayScreen({
  tracks,
  artistTracksMap,
  allPoolTracks,
  config,
  audio,
  onFinishGame,
  onQuit,
}: GamePlayScreenProps) {
  const [roundIndex, setRoundIndex] = useState(0);
  const [phase, setPhase] = useState<'guessing' | 'revealed'>('guessing');
  const [timeLeft, setTimeLeft] = useState<number>(config.timerSeconds);

  const [foundMainArtist, setFoundMainArtist] = useState(false);
  const [foundFeaturedArtists, setFoundFeaturedArtists] = useState<string[]>(
    []
  );
  const [foundTitle, setFoundTitle] = useState(false);

  // Free-text input state
  const [guessText, setGuessText] = useState('');
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'success' | 'gold' | 'error';
    message: string;
  } | null>(null);

  // QCM step state
  const [qcmStep, setQcmStep] = useState<QcmStep>('artist');
  const [qcmPicked, setQcmPicked] = useState<string | null>(null);
  const [qcmLocked, setQcmLocked] = useState(false);

  // Track artwork fallback state
  const [coverFailed, setCoverFailed] = useState(false);

  // Completed round outcomes
  const [outcomes, setOutcomes] = useState<RoundOutcome[]>([]);
  const [currentOutcome, setCurrentOutcome] = useState<RoundOutcome | null>(
    null
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const revealCalledRef = useRef(false);
  const qcmTimerRef = useRef<number | null>(null);

  const currentTrack = tracks[roundIndex];
  const totalRounds = tracks.length;
  const hasFeats = currentTrack.featuredArtists.length > 0;
  const totalArtistsToFind = 1 + currentTrack.featuredArtists.length;
  const diffMeta = getDifficultyMeta(config.difficulty);
  const hideLetterHints = diffMeta.hideLetterHints && phase === 'guessing';
  const hideFeatBanner = diffMeta.hideFeatBanner && phase === 'guessing';

  const runningScore = useMemo(() => {
    const pastScore = outcomes.reduce((sum, o) => sum + o.breakdown.total, 0);
    return pastScore;
  }, [outcomes]);

  const qcmQuestions = useMemo(() => {
    if (config.answerMode !== 'qcm') return null;
    return buildQcmQuestions(
      currentTrack,
      artistTracksMap,
      allPoolTracks,
      Math.random,
      config.difficulty
    );
  }, [
    config.answerMode,
    config.difficulty,
    currentTrack,
    artistTracksMap,
    allPoolTracks,
  ]);

  const clearQcmTimer = useCallback(() => {
    if (qcmTimerRef.current !== null) {
      window.clearTimeout(qcmTimerRef.current);
      qcmTimerRef.current = null;
    }
  }, []);

  const sfxVolumeRef = useRef(0.75);
  sfxVolumeRef.current = audio.isMuted ? 0 : audio.volume;

  // Finalize & reveal current round (without stopping audio!)
  const revealRound = useCallback(
    (finalState: {
      main: boolean;
      feats: string[];
      title: boolean;
      remaining: number;
      skipped: boolean;
    }) => {
      if (revealCalledRef.current) return;
      revealCalledRef.current = true;
      clearQcmTimer();

      const breakdown = calculateRoundScore({
        track: currentTrack,
        foundMainArtist: finalState.main,
        foundFeaturedCount: finalState.feats.length,
        foundTitle: finalState.title,
        timeRemaining: finalState.remaining,
        totalTime: config.timerSeconds,
        difficulty: config.difficulty,
      });

      const outcome: RoundOutcome = {
        track: currentTrack,
        foundMainArtist: finalState.main,
        foundFeaturedArtists: finalState.feats,
        foundTitle: finalState.title,
        timeRemaining: finalState.remaining,
        totalTime: config.timerSeconds,
        skipped: finalState.skipped,
        breakdown,
      };

      setFoundMainArtist(finalState.main);
      setFoundFeaturedArtists(finalState.feats);
      setFoundTitle(finalState.title);
      setCurrentOutcome(outcome);
      setOutcomes((prev) => [...prev, outcome]);
      setPhase('revealed');

      if (breakdown.isFullCombo) {
        playComboChime(sfxVolumeRef.current);
      }
    },
    [clearQcmTimer, config.difficulty, config.timerSeconds, currentTrack]
  );

  // Start / reset round whenever roundIndex changes
  useEffect(() => {
    if (!currentTrack) return;
    revealCalledRef.current = false;
    clearQcmTimer();

    setPhase('guessing');
    setTimeLeft(config.timerSeconds);
    setFoundMainArtist(false);
    setFoundFeaturedArtists([]);
    setFoundTitle(false);
    setGuessText('');
    setFeedback(null);
    setQcmStep('artist');
    setQcmPicked(null);
    setQcmLocked(false);
    setCoverFailed(false);
    setCurrentOutcome(null);

    // Play current track automatically via single HTML5 Audio controller
    // Easy/Normal start at 0s and loop for 40s rounds; Hard starts at 6-13s; Legend starts at 8-15s with 12s clip cap
    const profile = pickAudioPlaybackProfile(config.difficulty);
    audio.playTrack(
      currentTrack.previewUrl,
      true,
      profile.shouldLoopWhileGuessing,
      {
        startOffsetSec: profile.startOffsetSec,
        maxListenDurationSec: profile.maxListenDurationSec,
      }
    );

    if (config.answerMode === 'free') {
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    }

    return () => {
      clearQcmTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundIndex, currentTrack?.trackId]);

  const { setLoop, clearClipLimit } = audio;
  useEffect(() => {
    if (phase === 'revealed') {
      clearClipLimit();
      setLoop(false);
    } else {
      setLoop(diffMeta.maxListenDurationSec === null);
    }
  }, [phase, setLoop, clearClipLimit, diffMeta.maxListenDurationSec]);

  // Keep latest found state in a ref so timer expiration reads exact values without restarting the timer
  const foundRef = useRef({
    main: foundMainArtist,
    feats: foundFeaturedArtists,
    title: foundTitle,
  });
  foundRef.current = {
    main: foundMainArtist,
    feats: foundFeaturedArtists,
    title: foundTitle,
  };

  // Countdown timer loop (only ticks while guessing; never resets on partial hits)
  useEffect(() => {
    if (phase !== 'guessing') return;

    const startedAt = Date.now();
    const durationMs = config.timerSeconds * 1000;

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, (durationMs - elapsed) / 1000);
      setTimeLeft(remaining);

      if (remaining <= 0) {
        window.clearInterval(interval);
        revealRound({
          main: foundRef.current.main,
          feats: foundRef.current.feats,
          title: foundRef.current.title,
          remaining: 0,
          skipped: false,
        });
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [phase, roundIndex, config.timerSeconds, revealRound]);

  const handleNextRound = useCallback(() => {
    if (roundIndex + 1 < totalRounds) {
      setRoundIndex((i) => i + 1);
    } else {
      audio.stopAudio();
      onFinishGame(outcomes);
    }
  }, [audio, onFinishGame, outcomes, roundIndex, totalRounds]);

  // Allow pressing Enter in revealed phase to advance quickly
  useEffect(() => {
    if (phase !== 'revealed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleNextRound();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleNextRound]);

  // Handle Free-Text guess submission
  const handleFreeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'guessing' || !guessText.trim()) return;

    const result = evaluateFreeGuess(
      guessText,
      currentTrack,
      {
        mainArtist: foundMainArtist,
        featuredArtists: foundFeaturedArtists,
        title: foundTitle,
      },
      config.difficulty
    );

    if (result.matchedAny) {
      const nextMain = foundMainArtist || result.matchedMainArtist;
      const nextFeats = [
        ...foundFeaturedArtists,
        ...result.matchedFeaturedArtists,
      ];
      const nextTitle = foundTitle || result.matchedTitle;

      setFoundMainArtist(nextMain);
      setFoundFeaturedArtists(nextFeats);
      setFoundTitle(nextTitle);
      setGuessText('');

      const foundLabels: string[] = [];
      if (result.matchedMainArtist) foundLabels.push('Artiste (+100 pts)');
      if (result.matchedFeaturedArtists.length > 0) {
        foundLabels.push(
          `Feat : ${result.matchedFeaturedArtists.join(', ')} (+${
            result.matchedFeaturedArtists.length * 75
          } pts)`
        );
      }
      if (result.matchedTitle) foundLabels.push('Titre (+100 pts)');

      const allComplete =
        nextMain &&
        nextTitle &&
        nextFeats.length >= currentTrack.featuredArtists.length;

      if (allComplete) {
        setFeedback({
          tone: 'gold',
          message: 'Combo complet ! +50 pts bonus',
        });
        revealRound({
          main: nextMain,
          feats: nextFeats,
          title: nextTitle,
          remaining: timeLeft,
          skipped: false,
        });
      } else {
        playHitChime(audio.isMuted ? 0 : audio.volume);
        setFeedback({
          tone: 'success',
          message: `Trouvé : ${foundLabels.join(' · ')}`,
        });
      }
    } else if (result.alreadyFound) {
      setGuessText('');
      setFeedback({
        tone: 'neutral',
        message: 'Déjà validé sur cette piste !',
      });
    } else {
      playMissTone(audio.isMuted ? 0 : audio.volume);
      setFeedback({
        tone: 'error',
        message: 'Pas encore… écoute bien le refrain ou tente un autre nom.',
      });
    }
  };

  // Handle QCM option selection
  const handleQcmChoice = (choice: string) => {
    if (phase !== 'guessing' || qcmLocked || !qcmQuestions) return;
    setQcmPicked(choice);
    setQcmLocked(true);

    let nextMain = foundMainArtist;
    let nextFeats = [...foundFeaturedArtists];
    let nextTitle = foundTitle;
    let isCorrect = false;

    if (qcmStep === 'artist') {
      isCorrect = choice === currentTrack.mainArtist;
      if (isCorrect) nextMain = true;
      setFoundMainArtist(nextMain);
    } else if (qcmStep === 'feat') {
      isCorrect = choice === qcmQuestions.featAnswerLabel;
      if (isCorrect) nextFeats = [...currentTrack.featuredArtists];
      setFoundFeaturedArtists(nextFeats);
    } else if (qcmStep === 'title') {
      isCorrect = choice === currentTrack.cleanTitle;
      if (isCorrect) nextTitle = true;
      setFoundTitle(nextTitle);
    }

    if (isCorrect) {
      playHitChime(audio.isMuted ? 0 : audio.volume);
    } else {
      playMissTone(audio.isMuted ? 0 : audio.volume);
    }

    qcmTimerRef.current = window.setTimeout(() => {
      setQcmPicked(null);
      setQcmLocked(false);

      if (qcmStep === 'artist') {
        setQcmStep(hasFeats ? 'feat' : 'title');
      } else if (qcmStep === 'feat') {
        setQcmStep('title');
      } else {
        revealRound({
          main: nextMain,
          feats: nextFeats,
          title: nextTitle,
          remaining: timeLeft,
          skipped: false,
        });
      }
    }, 450);
  };

  const handleSkipReveal = () => {
    if (phase !== 'guessing') return;
    revealRound({
      main: foundMainArtist,
      feats: foundFeaturedArtists,
      title: foundTitle,
      remaining: 0,
      skipped: true,
    });
  };

  const timerRatio = Math.max(0, Math.min(1, timeLeft / config.timerSeconds));
  const isUrgent = phase === 'guessing' && timeLeft <= 5;
  const audioProgressRatio =
    audio.duration > 0 ? Math.min(1, audio.currentTime / audio.duration) : 0;

  const qcmStepNumber =
    qcmStep === 'artist' ? 1 : qcmStep === 'feat' ? 2 : hasFeats ? 3 : 2;
  const qcmTotalSteps = hasFeats ? 3 : 2;
  const activeQcmChoices =
    qcmStep === 'artist'
      ? qcmQuestions?.artistChoices ?? []
      : qcmStep === 'feat'
        ? qcmQuestions?.featChoices ?? []
        : qcmQuestions?.titleChoices ?? [];
  const activeQcmCorrect =
    qcmStep === 'artist'
      ? currentTrack.mainArtist
      : qcmStep === 'feat'
        ? qcmQuestions?.featAnswerLabel ?? ''
        : currentTrack.cleanTitle;

  const coverSrc =
    !coverFailed && currentTrack.artworkUrl
      ? currentTrack.artworkUrl
      : FALLBACK_VINYL_IMAGE;

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 py-6 sm:px-8 sm:py-8">
        {/* Compact Game HUD Header */}
        <header className="mb-6 flex items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
            <span className="font-mono text-sm font-semibold tabular-nums text-white">
              Piste {roundIndex + 1} / {totalRounds}
            </span>
            <DifficultyBadge difficulty={config.difficulty} showMultiplier />
            <span className="hidden text-zinc-600 sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden text-xs text-zinc-400 sm:inline">
              {config.answerMode === 'free' ? 'Saisie libre' : 'Mode QCM'}
            </span>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right">
              <span className="mr-2 text-xs text-zinc-400">Score</span>
              <span
                data-testid="live-score"
                className="font-mono text-lg font-bold tabular-nums text-amber-400"
              >
                {runningScore} pts
              </span>
            </div>

            <button
              type="button"
              onClick={onQuit}
              aria-label="Quitter la partie"
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Quitter</span>
            </button>
          </div>
        </header>

        {/* Main 2-Column Blind Test Stage */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-8">
          {/* Left Column: Album Art, Timer & Audio Player (5 cols) */}
          <section
            aria-label="Lecteur audio et pochette"
            className="flex flex-col gap-3.5 lg:col-span-5 lg:gap-5"
          >
            {/* Mobile Compact Strip + Desktop Full Square Cover */}
            <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#14161B] p-3.5 lg:block lg:border-0 lg:bg-transparent lg:p-0">
              <div className="relative aspect-square w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0D0F13] sm:w-32 lg:w-full lg:rounded-2xl">
                <img
                  src={coverSrc}
                  alt={
                    phase === 'revealed'
                      ? `Pochette de ${currentTrack.cleanTitle} par ${currentTrack.mainArtist}`
                      : 'Pochette floutée en attente de révélation'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setCoverFailed(true)}
                  className={`h-full w-full object-cover transition-all duration-700 ${
                    phase === 'revealed'
                      ? 'scale-100 blur-0 brightness-100'
                      : 'scale-115 blur-2xl brightness-75'
                  }`}
                />

                {/* Subtle mystery veil while guessing */}
                {phase === 'guessing' && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/25 p-2 text-center lg:p-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/15 lg:h-16 lg:w-16">
                      <Equalizer
                        active={audio.isPlaying}
                        size="sm"
                        tone={hasFeats && !hideFeatBanner ? 'gold' : 'emerald'}
                      />
                    </div>
                    <p className="mt-2 hidden text-xs font-medium tracking-wide text-zinc-200 lg:block">
                      {audio.clipEnded && phase === 'guessing'
                        ? 'Extrait terminé'
                        : audio.isPlaying
                          ? 'Écoute en cours…'
                          : 'Audio en pause'}
                    </p>
                  </div>
                )}

                {/* Autoplay blocked one-tap overlay */}
                {audio.autoplayBlocked && !audio.isPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-2">
                    <button
                      type="button"
                      onClick={audio.togglePlayPause}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition-transform hover:bg-emerald-400 active:scale-95 lg:min-h-[48px] lg:px-5 lg:py-3 lg:text-sm"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span className="hidden lg:inline">Lancer l’extrait audio</span>
                      <span className="lg:hidden">Lire</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile-inline Timer & Status beside compact cover */}
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 lg:hidden">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-400">
                    {phase === 'revealed'
                      ? 'Manche terminée'
                      : isUrgent
                        ? 'Temps presque écoulé'
                        : 'Temps restant'}
                  </span>
                  <span
                    className={`font-mono text-base font-bold tabular-nums ${
                      phase === 'revealed'
                        ? 'text-zinc-400'
                        : isUrgent
                          ? 'text-rose-400'
                          : timeLeft <= 10
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                    }`}
                  >
                    {phase === 'revealed'
                      ? `${Math.ceil(currentOutcome?.timeRemaining ?? 0)} s`
                      : `${Math.ceil(timeLeft)} s`}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full rounded-full transition-colors duration-200 ${
                      phase === 'revealed'
                        ? 'bg-zinc-600'
                        : isUrgent
                          ? 'bg-rose-500'
                          : timeLeft <= 10
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                    }`}
                    style={{
                      width: '100%',
                      transform: `scaleX(${phase === 'revealed' ? 0 : timerRatio})`,
                      transformOrigin: 'left',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>{audio.isPlaying ? 'Extrait en lecture' : 'En pause'}</span>
                  <span className="font-mono tabular-nums">
                    {formatTimecode(audio.currentTime)} / {formatTimecode(audio.duration)}
                  </span>
                </div>
              </div>
            </div>

            {/* Desktop Countdown Timer Bar */}
            <div className="hidden rounded-xl border border-white/[0.08] bg-[#14161B] p-4 lg:block">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">
                  {phase === 'revealed'
                    ? 'Manche terminée'
                    : isUrgent
                      ? 'Temps presque écoulé'
                      : 'Temps restant'}
                </span>
                <span
                  data-testid="round-timer"
                  className={`font-mono text-base font-bold tabular-nums ${
                    phase === 'revealed'
                      ? 'text-zinc-400'
                      : isUrgent
                        ? 'text-rose-400'
                        : timeLeft <= 10
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                  }`}
                >
                  {phase === 'revealed'
                    ? `${Math.ceil(currentOutcome?.timeRemaining ?? 0)} s`
                    : `${Math.ceil(timeLeft)} s`}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-colors duration-200 ${
                    phase === 'revealed'
                      ? 'bg-zinc-600'
                      : isUrgent
                        ? 'bg-rose-500'
                        : timeLeft <= 10
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                  }`}
                  style={{
                    width: '100%',
                    transform: `scaleX(${phase === 'revealed' ? 0 : timerRatio})`,
                    transformOrigin: 'left',
                  }}
                />
              </div>
            </div>

            {/* Audio Controls Bar */}
            <div className="rounded-xl border border-white/[0.08] bg-[#14161B] p-4">
              {phase === 'guessing' && audio.clipMaxDuration !== null && (
                <div
                  data-testid="legend-short-clip-badge"
                  className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-gradient-to-r from-amber-500/15 to-rose-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Flame className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>Extrait court {audio.clipMaxDuration}s — Mode Légende</span>
                  </span>
                  {audio.clipEnded && (
                    <span className="font-mono text-[11px] text-rose-300">
                      Terminé
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  disabled={
                    phase === 'guessing' &&
                    audio.clipEnded &&
                    audio.clipMaxDuration !== null
                  }
                  onClick={audio.togglePlayPause}
                  aria-label={audio.isPlaying ? 'Mettre en pause' : 'Lire l’extrait'}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
                >
                  {audio.isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play
                      className="ml-0.5 h-5 w-5 fill-current"
                      aria-hidden="true"
                    />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  {/* Seekable audio progress */}
                  <button
                    type="button"
                    disabled={phase === 'guessing' && audio.clipMaxDuration !== null}
                    aria-label="Progression de l'extrait audio"
                    onClick={(e) => {
                      if (phase === 'guessing' && audio.clipMaxDuration !== null) {
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = (e.clientX - rect.left) / rect.width;
                      audio.seekTo(ratio);
                    }}
                    className="group relative flex h-5 w-full cursor-pointer items-center disabled:cursor-default"
                  >
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{
                          width: '100%',
                          transform: `scaleX(${audioProgressRatio})`,
                          transformOrigin: 'left',
                        }}
                      />
                    </div>
                  </button>
                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-zinc-400">
                    <span>{formatTimecode(audio.currentTime)}</span>
                    <span>{formatTimecode(audio.duration)}</span>
                  </div>
                </div>

                {/* Equalizer */}
                <div className="hidden shrink-0 sm:block">
                  <Equalizer active={audio.isPlaying} size="sm" tone="emerald" />
                </div>
              </div>

              {/* Volume Control */}
              <div className="mt-3 flex items-center gap-3 border-t border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={audio.toggleMute}
                  aria-label={audio.isMuted ? 'Réactiver le son' : 'Couper le son'}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  {audio.isMuted || audio.volume === 0 ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <label htmlFor="audio-volume-slider" className="sr-only">
                  Volume audio
                </label>
                <input
                  id="audio-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={audio.isMuted ? 0 : audio.volume}
                  onChange={(e) => audio.setVolume(parseFloat(e.target.value))}
                  className="studio-slider flex-1"
                />
                <span className="w-9 text-right font-mono text-[11px] tabular-nums text-zinc-400">
                  {Math.round((audio.isMuted ? 0 : audio.volume) * 100)}%
                </span>
              </div>

              {audio.audioError && (
                <p className="mt-2 text-xs text-rose-400">{audio.audioError}</p>
              )}
            </div>
          </section>

          {/* Right Column: Targets, Guessing Input / QCM, or Reveal Panel (7 cols) */}
          <section
            aria-label="Zone de réponse"
            className="flex flex-col gap-5 lg:col-span-7"
          >
            {/* FEAT DÉTECTÉ Prominent Banner (hidden during guessing in Legend mode) */}
            {hasFeats && !hideFeatBanner && (
              <div
                data-testid="feat-detected-banner"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3"
              >
                <div className="flex items-center gap-2.5">
                  <Users
                    className="h-4 w-4 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-bold tracking-wider text-amber-300">
                    FEAT DÉTECTÉ
                  </span>
                </div>
                <span className="text-xs font-medium text-amber-200/90 tabular-nums">
                  {totalArtistsToFind} artistes à trouver (1 principal +{' '}
                  {currentTrack.featuredArtists.length} feat
                  {currentTrack.featuredArtists.length > 1 ? 's' : ''})
                </span>
              </div>
            )}

            {/* Live Target Discovery Checklist */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#14161B] p-5">
              <div className="mb-3.5 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Éléments à trouver
                </h2>
                <span className="text-xs text-zinc-500">
                  {phase === 'revealed'
                    ? 'Réponses révélées'
                    : config.answerMode === 'free'
                      ? 'Dans n’importe quel ordre'
                      : `Étape ${qcmStepNumber} / ${qcmTotalSteps}`}
                </span>
              </div>

              <div className="flex flex-col gap-2.5">
                {/* Main Artist Slot */}
                <div
                  data-testid="slot-main-artist"
                  data-found={foundMainArtist ? 'true' : 'false'}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors duration-200 ${
                    foundMainArtist
                      ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-100'
                      : phase === 'revealed'
                        ? 'border-rose-500/25 bg-rose-950/20 text-zinc-300'
                        : 'border-white/[0.07] bg-[#0D0F13] text-zinc-400'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        foundMainArtist
                          ? 'bg-emerald-500 text-zinc-950'
                          : phase === 'revealed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-white/[0.06] text-zinc-500'
                      }`}
                    >
                      {foundMainArtist ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      ) : phase === 'revealed' ? (
                        <X className="h-3.5 w-3.5" />
                      ) : (
                        '1'
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] text-zinc-400">
                        Artiste principal
                      </div>
                      <div className="truncate text-sm font-semibold text-white">
                        {foundMainArtist || phase === 'revealed'
                          ? currentTrack.mainArtist
                          : hideLetterHints
                            ? 'À trouver'
                            : '••••••••'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                      foundMainArtist ? 'text-emerald-400' : 'text-zinc-500'
                    }`}
                  >
                    {foundMainArtist ? '+100 pts' : '100 pts'}
                  </span>
                </div>

                {/* Featured Artist Slots (hidden while unfound in Legend mode) */}
                {currentTrack.featuredArtists.map((featName, idx) => {
                  const isFound = foundFeaturedArtists.includes(featName);
                  if (hideFeatBanner && !isFound) {
                    return null;
                  }
                  return (
                    <div
                      key={`${featName}-${idx}`}
                      data-testid={`slot-feat-${idx}`}
                      data-found={isFound ? 'true' : 'false'}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors duration-200 ${
                        isFound
                          ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-100'
                          : phase === 'revealed'
                            ? 'border-rose-500/25 bg-rose-950/20 text-zinc-300'
                            : 'border-amber-400/20 bg-[#0D0F13] text-zinc-400'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isFound
                              ? 'bg-emerald-500 text-zinc-950'
                              : phase === 'revealed'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-400/15 text-amber-300'
                          }`}
                        >
                          {isFound ? (
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          ) : phase === 'revealed' ? (
                            <X className="h-3.5 w-3.5" />
                          ) : (
                            'F'
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] text-amber-300/80">
                            Featuring{' '}
                            {currentTrack.featuredArtists.length > 1
                              ? `#${idx + 1}`
                              : ''}
                          </div>
                          <div className="truncate text-sm font-semibold text-white">
                            {isFound || phase === 'revealed'
                              ? featName
                              : hideLetterHints
                                ? 'À trouver'
                                : '••••••••'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                          isFound ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {isFound ? '+75 pts' : '75 pts'}
                      </span>
                    </div>
                  );
                })}

                {/* Track Title Slot */}
                <div
                  data-testid="slot-title"
                  data-found={foundTitle ? 'true' : 'false'}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors duration-200 ${
                    foundTitle
                      ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-100'
                      : phase === 'revealed'
                        ? 'border-rose-500/25 bg-rose-950/20 text-zinc-300'
                        : 'border-white/[0.07] bg-[#0D0F13] text-zinc-400'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        foundTitle
                          ? 'bg-emerald-500 text-zinc-950'
                          : phase === 'revealed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-white/[0.06] text-zinc-500'
                      }`}
                    >
                      {foundTitle ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      ) : phase === 'revealed' ? (
                        <X className="h-3.5 w-3.5" />
                      ) : (
                        'T'
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] text-zinc-400">
                        Titre du son
                      </div>
                      <div className="truncate text-sm font-semibold text-white">
                        {foundTitle || phase === 'revealed'
                          ? currentTrack.cleanTitle
                          : hideLetterHints
                            ? 'À trouver'
                            : '••••••••••••'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                      foundTitle ? 'text-emerald-400' : 'text-zinc-500'
                    }`}
                  >
                    {foundTitle ? '+100 pts' : '100 pts'}
                  </span>
                </div>
              </div>
            </div>

            {/* GUESSING CONTROLS */}
            {phase === 'guessing' && config.answerMode === 'free' && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#14161B] p-5">
                <form onSubmit={handleFreeSubmit} className="flex flex-col gap-3">
                  <label
                    htmlFor="blindtest-guess-input"
                    className="text-xs font-medium text-zinc-300"
                  >
                    {config.difficulty === 'easy'
                      ? 'Ta réponse (valide avec Entrée — tolérance large sur les fautes et alias)'
                      : config.difficulty === 'legend'
                        ? 'Ta réponse (valide avec Entrée — tolérance stricte : 1 faute max, alias acceptés)'
                        : 'Ta réponse (valide avec Entrée — tolère fautes de frappe et alias)'}
                  </label>
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <input
                      ref={inputRef}
                      id="blindtest-guess-input"
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={guessText}
                      onChange={(e) => setGuessText(e.target.value)}
                      placeholder="Ex : Ninho, B2O, Madrina..."
                      className="min-h-[48px] flex-1 rounded-xl border border-white/12 bg-[#090A0D] px-4 py-3 text-base text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Valider</span>
                    </button>
                  </div>
                </form>

                {/* Instant Feedback */}
                <div className="mt-3 min-h-[22px]">
                  {feedback && (
                    <p
                      role="status"
                      className={`text-xs font-medium ${
                        feedback.tone === 'success'
                          ? 'text-emerald-400'
                          : feedback.tone === 'gold'
                            ? 'text-amber-300'
                            : feedback.tone === 'error'
                              ? 'text-rose-400'
                              : 'text-zinc-400'
                      }`}
                    >
                      {feedback.message}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-end border-t border-white/[0.06] pt-3.5">
                  <button
                    type="button"
                    onClick={handleSkipReveal}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Passer / Révéler</span>
                  </button>
                </div>
              </div>
            )}

            {/* QCM CONTROLS */}
            {phase === 'guessing' && config.answerMode === 'qcm' && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#14161B] p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-white">
                    {qcmStep === 'artist'
                      ? "1. Qui est l'artiste principal ?"
                      : qcmStep === 'feat'
                        ? '2. Qui est en featuring sur ce son ?'
                        : `${qcmStepNumber}. Quel est le titre de ce son ?`}
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {activeQcmChoices.map((choice) => {
                    const isSelected = qcmPicked === choice;
                    const isRightAnswer = choice === activeQcmCorrect;
                    let stateClasses =
                      'border-white/10 bg-[#0D0F13] text-zinc-100 hover:border-emerald-500/50 hover:bg-[#171B22]';

                    if (qcmLocked) {
                      if (isRightAnswer) {
                        stateClasses =
                          'border-emerald-500 bg-emerald-500/20 text-emerald-100';
                      } else if (isSelected && !isRightAnswer) {
                        stateClasses =
                          'border-rose-500 bg-rose-500/20 text-rose-100';
                      } else {
                        stateClasses =
                          'border-white/[0.05] bg-[#0D0F13]/50 text-zinc-500';
                      }
                    }

                    return (
                      <button
                        key={choice}
                        type="button"
                        disabled={qcmLocked}
                        onClick={() => handleQcmChoice(choice)}
                        className={`flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-default ${stateClasses}`}
                      >
                        <span className="truncate">{choice}</span>
                        {qcmLocked && isRightAnswer && (
                          <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                        )}
                        {qcmLocked && isSelected && !isRightAnswer && (
                          <X className="h-4 w-4 shrink-0 text-rose-400" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-center justify-end border-t border-white/[0.06] pt-3.5">
                  <button
                    type="button"
                    onClick={handleSkipReveal}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Passer / Révéler</span>
                  </button>
                </div>
              </div>
            )}

            {/* REVEAL PANEL (while audio continues playing!) */}
            {phase === 'revealed' && currentOutcome && (
              <div
                data-testid="reveal-panel"
                className="rounded-2xl border border-emerald-500/30 bg-[#14161B] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                      <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Piste révélée</span>
                      {currentOutcome.breakdown.isFullCombo && (
                        <>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <Award className="h-3.5 w-3.5" aria-hidden="true" />
                            Combo parfait !
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-xl font-bold text-white sm:text-2xl">
                      {currentTrack.rawTrackName}
                    </h3>
                    <p className="text-sm text-zinc-300">
                      <span className="font-semibold text-white">
                        {currentTrack.mainArtist}
                      </span>
                      {currentTrack.featuredArtists.length > 0 && (
                        <span className="text-amber-300">
                          {' '}
                          feat. {currentTrack.featuredArtists.join(', ')}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Album : {currentTrack.albumName}
                      {currentTrack.releaseYear
                        ? ` · ${currentTrack.releaseYear}`
                        : ''}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="text-xs text-zinc-400">Manche</div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-emerald-400">
                      +{currentOutcome.breakdown.total} pts
                    </div>
                  </div>
                </div>

                {/* Transparent Score Breakdown */}
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/[0.08] pt-4 font-mono text-xs tabular-nums text-zinc-400">
                  <span
                    className={
                      currentOutcome.breakdown.mainArtistPoints > 0
                        ? 'text-emerald-300'
                        : 'text-zinc-500'
                    }
                  >
                    Artiste +{currentOutcome.breakdown.mainArtistPoints}
                  </span>
                  {hasFeats && (
                    <>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          currentOutcome.breakdown.featuredPoints > 0
                            ? 'text-emerald-300'
                            : 'text-zinc-500'
                        }
                      >
                        Feat +{currentOutcome.breakdown.featuredPoints}
                      </span>
                    </>
                  )}
                  <span className="text-zinc-700" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={
                      currentOutcome.breakdown.titlePoints > 0
                        ? 'text-emerald-300'
                        : 'text-zinc-500'
                    }
                  >
                    Titre +{currentOutcome.breakdown.titlePoints}
                  </span>
                  {currentOutcome.breakdown.comboBonus > 0 && (
                    <>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-amber-300">
                        Combo +{currentOutcome.breakdown.comboBonus}
                      </span>
                    </>
                  )}
                  {currentOutcome.breakdown.speedBonus > 0 && (
                    <>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-amber-300">
                        Rapidité +{currentOutcome.breakdown.speedBonus}
                      </span>
                    </>
                  )}
                  {(currentOutcome.breakdown.multiplier ?? 1) > 1 && (
                    <>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span
                        data-testid="round-multiplier"
                        className="font-semibold text-orange-300"
                      >
                        ×{currentOutcome.breakdown.multiplier}
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={handleNextRound}
                    className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                  >
                    <span>
                      {roundIndex + 1 < totalRounds
                        ? 'Piste suivante'
                        : 'Voir les résultats'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
