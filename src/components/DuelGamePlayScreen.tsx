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
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { FALLBACK_VINYL_IMAGE } from '../game/artists';
import { getDifficultyMeta, pickAudioPlaybackProfile } from '../game/difficulty';
import { buildDuelRoundOutcome, sanitizePlayerName } from '../game/duel';
import { evaluateFreeGuess } from '../game/matcher';
import { buildQcmQuestions } from '../game/qcm';
import { playComboChime, playHitChime, playMissTone } from '../game/soundFx';
import {
  DuelRoundOutcome,
  GameConfig,
  NormalizedTrack,
  PlayerId,
  QcmStep,
} from '../game/types';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { DifficultyBadge } from './DifficultyBadge';
import { Equalizer } from './Equalizer';

interface DuelGamePlayScreenProps {
  tracks: NormalizedTrack[];
  artistTracksMap: Map<string, NormalizedTrack[]>;
  allPoolTracks: NormalizedTrack[];
  config: GameConfig;
  audio: SingleAudioController;
  onFinishDuel: (outcomes: DuelRoundOutcome[]) => void;
  onQuit: () => void;
}

interface PlayerRoundProgress {
  foundMainArtist: boolean;
  foundFeaturedArtists: string[];
  foundTitle: boolean;
  finishedTimeRemaining: number;
  qcmStep: QcmStep;
  qcmPicked: string | null;
  qcmLocked: boolean;
  qcmDone: boolean;
}

interface TargetClaimMap {
  mainArtist: PlayerId | null;
  feats: Record<string, PlayerId | null>;
  title: PlayerId | null;
}

const BUZZ_WINDOW_SECONDS = 8;
const BUZZ_COOLDOWN_MS = 2400;

function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function createInitialPlayerProgress(): PlayerRoundProgress {
  return {
    foundMainArtist: false,
    foundFeaturedArtists: [],
    foundTitle: false,
    finishedTimeRemaining: 0,
    qcmStep: 'artist',
    qcmPicked: null,
    qcmLocked: false,
    qcmDone: false,
  };
}

export function DuelGamePlayScreen({
  tracks,
  artistTracksMap,
  allPoolTracks,
  config,
  audio,
  onFinishDuel,
  onQuit,
}: DuelGamePlayScreenProps) {
  const p1Label = sanitizePlayerName(config.player1Name, 'Joueur 1');
  const p2Label = sanitizePlayerName(config.player2Name, 'Joueur 2');

  const [roundIndex, setRoundIndex] = useState(0);
  const [phase, setPhase] = useState<'guessing' | 'revealed'>('guessing');
  const [timeLeft, setTimeLeft] = useState<number>(config.timerSeconds);
  const [coverFailed, setCoverFailed] = useState(false);

  const [p1State, setP1State] = useState<PlayerRoundProgress>(
    createInitialPlayerProgress
  );
  const [p2State, setP2State] = useState<PlayerRoundProgress>(
    createInitialPlayerProgress
  );

  // Free-text Buzzer Duel state
  const [claims, setClaims] = useState<TargetClaimMap>({
    mainArtist: null,
    feats: {},
    title: null,
  });
  const [activeBuzzer, setActiveBuzzer] = useState<PlayerId | null>(null);
  const [buzzTimeLeft, setBuzzTimeLeft] = useState<number>(BUZZ_WINDOW_SECONDS);
  const [cooldownUntil, setCooldownUntil] = useState<{ p1: number; p2: number }>({
    p1: 0,
    p2: 0,
  });
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [guessText, setGuessText] = useState('');
  const [buzzFeedback, setBuzzFeedback] = useState<{
    player: PlayerId | null;
    tone: 'neutral' | 'success' | 'error';
    message: string;
  } | null>(null);

  const [outcomes, setOutcomes] = useState<DuelRoundOutcome[]>([]);
  const [currentOutcome, setCurrentOutcome] = useState<DuelRoundOutcome | null>(
    null
  );

  const currentTrack = tracks[roundIndex];
  const totalRounds = tracks.length;
  const hasFeats = currentTrack.featuredArtists.length > 0;
  const totalArtistsToFind = 1 + currentTrack.featuredArtists.length;
  const diffMeta = getDifficultyMeta(config.difficulty);
  const hideLetterHints = diffMeta.hideLetterHints && phase === 'guessing';
  const hideFeatBanner = diffMeta.hideFeatBanner && phase === 'guessing';

  const p1InputRef = useRef<HTMLInputElement | null>(null);
  const p2InputRef = useRef<HTMLInputElement | null>(null);
  const revealCalledRef = useRef(false);
  const qcmTimersRef = useRef<{ p1: number | null; p2: number | null }>({
    p1: null,
    p2: null,
  });

  // Live refs so timers & keyboard listeners always read latest values cleanly
  const p1Ref = useRef(p1State);
  p1Ref.current = p1State;
  const p2Ref = useRef(p2State);
  p2Ref.current = p2State;
  const timeLeftRef = useRef(timeLeft);
  timeLeftRef.current = timeLeft;
  const sfxVolumeRef = useRef(0.75);
  sfxVolumeRef.current = audio.isMuted ? 0 : audio.volume;

  const totals = useMemo(() => {
    return outcomes.reduce(
      (acc, o) => ({
        p1: acc.p1 + o.p1.breakdown.total,
        p2: acc.p2 + o.p2.breakdown.total,
      }),
      { p1: 0, p2: 0 }
    );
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

  const clearQcmTimers = useCallback(() => {
    if (qcmTimersRef.current.p1 !== null) {
      window.clearTimeout(qcmTimersRef.current.p1);
      qcmTimersRef.current.p1 = null;
    }
    if (qcmTimersRef.current.p2 !== null) {
      window.clearTimeout(qcmTimersRef.current.p2);
      qcmTimersRef.current.p2 = null;
    }
  }, []);

  const revealRound = useCallback(
    (finalP1: PlayerRoundProgress, finalP2: PlayerRoundProgress, skipped: boolean) => {
      if (revealCalledRef.current) return;
      revealCalledRef.current = true;
      clearQcmTimers();
      setActiveBuzzer(null);

      const outcome = buildDuelRoundOutcome({
        track: currentTrack,
        totalTime: config.timerSeconds,
        skipped,
        difficulty: config.difficulty,
        p1: {
          foundMainArtist: finalP1.foundMainArtist,
          foundFeaturedArtists: finalP1.foundFeaturedArtists,
          foundTitle: finalP1.foundTitle,
          timeRemaining: finalP1.finishedTimeRemaining,
        },
        p2: {
          foundMainArtist: finalP2.foundMainArtist,
          foundFeaturedArtists: finalP2.foundFeaturedArtists,
          foundTitle: finalP2.foundTitle,
          timeRemaining: finalP2.finishedTimeRemaining,
        },
      });

      setCurrentOutcome(outcome);
      setOutcomes((prev) => [...prev, outcome]);
      setPhase('revealed');

      if (outcome.p1.breakdown.isFullCombo || outcome.p2.breakdown.isFullCombo) {
        playComboChime(sfxVolumeRef.current);
      }
    },
    [clearQcmTimers, config.difficulty, config.timerSeconds, currentTrack]
  );

  // Reset round on track change
  useEffect(() => {
    if (!currentTrack) return;
    revealCalledRef.current = false;
    clearQcmTimers();

    const initialFeatClaims: Record<string, PlayerId | null> = {};
    for (const f of currentTrack.featuredArtists) {
      initialFeatClaims[f] = null;
    }

    setPhase('guessing');
    setTimeLeft(config.timerSeconds);
    setCoverFailed(false);
    setP1State(createInitialPlayerProgress());
    setP2State(createInitialPlayerProgress());
    setClaims({ mainArtist: null, feats: initialFeatClaims, title: null });
    setActiveBuzzer(null);
    setBuzzTimeLeft(BUZZ_WINDOW_SECONDS);
    setCooldownUntil({ p1: 0, p2: 0 });
    setGuessText('');
    setBuzzFeedback(null);
    setCurrentOutcome(null);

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

    return () => {
      clearQcmTimers();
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

  // Main round countdown loop
  useEffect(() => {
    if (phase !== 'guessing') return;
    const startedAt = Date.now();
    const durationMs = config.timerSeconds * 1000;

    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const remaining = Math.max(0, (durationMs - (now - startedAt)) / 1000);
      setTimeLeft(remaining);

      if (remaining <= 0) {
        window.clearInterval(interval);
        revealRound(p1Ref.current, p2Ref.current, false);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [phase, roundIndex, config.timerSeconds, revealRound]);

  // Buzz response window timer (8s per buzz in Free-Text Duel)
  const buzzResetCounterRef = useRef(0);
  const [buzzWindowVersion, setBuzzWindowVersion] = useState(0);

  useEffect(() => {
    if (phase !== 'guessing' || config.answerMode !== 'free' || !activeBuzzer) {
      return;
    }
    const startedAt = Date.now();
    const durationMs = BUZZ_WINDOW_SECONDS * 1000;
    setBuzzTimeLeft(BUZZ_WINDOW_SECONDS);

    const interval = window.setInterval(() => {
      const remaining = Math.max(0, (durationMs - (Date.now() - startedAt)) / 1000);
      setBuzzTimeLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        const expiredPlayer = activeBuzzer;
        playMissTone(sfxVolumeRef.current);
        setCooldownUntil((prev) => ({
          ...prev,
          [expiredPlayer]: Date.now() + BUZZ_COOLDOWN_MS,
        }));
        setActiveBuzzer(null);
        setGuessText('');
        setBuzzFeedback({
          player: expiredPlayer,
          tone: 'error',
          message: `Temps de buzz écoulé pour ${
            expiredPlayer === 'p1' ? p1Label : p2Label
          } — main libre !`,
        });
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    phase,
    config.answerMode,
    activeBuzzer,
    buzzWindowVersion,
    p1Label,
    p2Label,
  ]);

  // Trigger buzz for player 1 or player 2
  const triggerBuzz = useCallback(
    (player: PlayerId) => {
      if (phase !== 'guessing' || config.answerMode !== 'free') return;
      if (activeBuzzer !== null) return;
      if (Date.now() < cooldownUntil[player]) return;

      playHitChime(sfxVolumeRef.current);
      setActiveBuzzer(player);
      setGuessText('');
      setBuzzFeedback({
        player,
        tone: 'neutral',
        message: `${
          player === 'p1' ? p1Label : p2Label
        } a la main ! Tape ta réponse et valide avec Entrée.`,
      });
      buzzResetCounterRef.current += 1;
      setBuzzWindowVersion(buzzResetCounterRef.current);

      window.setTimeout(() => {
        if (player === 'p1') p1InputRef.current?.focus();
        else p2InputRef.current?.focus();
      }, 30);
    },
    [activeBuzzer, config.answerMode, cooldownUntil, p1Label, p2Label, phase]
  );

  const releaseBuzz = useCallback(() => {
    if (!activeBuzzer) return;
    setActiveBuzzer(null);
    setGuessText('');
    setBuzzFeedback({
      player: null,
      tone: 'neutral',
      message: 'Main rendue — buzzers ouverts (A / L) !',
    });
  }, [activeBuzzer]);

  // Submit free-text guess for active buzzer player
  const handleFreeDuelSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'guessing' || !activeBuzzer || !guessText.trim()) return;

    const alreadyClaimedFeats = Object.entries(claims.feats)
      .filter(([, owner]) => owner !== null)
      .map(([name]) => name);

    const evaluation = evaluateFreeGuess(
      guessText,
      currentTrack,
      {
        mainArtist: claims.mainArtist !== null,
        featuredArtists: alreadyClaimedFeats,
        title: claims.title !== null,
      },
      config.difficulty
    );

    const player = activeBuzzer;
    const playerName = player === 'p1' ? p1Label : p2Label;

    if (evaluation.matchedAny) {
      const nextClaims: TargetClaimMap = {
        mainArtist: evaluation.matchedMainArtist ? player : claims.mainArtist,
        feats: { ...claims.feats },
        title: evaluation.matchedTitle ? player : claims.title,
      };
      for (const feat of evaluation.matchedFeaturedArtists) {
        nextClaims.feats[feat] = player;
      }
      setClaims(nextClaims);

      const updatePlayer = (prev: PlayerRoundProgress): PlayerRoundProgress => ({
        ...prev,
        foundMainArtist: prev.foundMainArtist || evaluation.matchedMainArtist,
        foundFeaturedArtists: [
          ...prev.foundFeaturedArtists,
          ...evaluation.matchedFeaturedArtists,
        ],
        foundTitle: prev.foundTitle || evaluation.matchedTitle,
        finishedTimeRemaining: Math.max(
          prev.finishedTimeRemaining,
          timeLeftRef.current
        ),
      });

      const nextP1 = player === 'p1' ? updatePlayer(p1Ref.current) : p1Ref.current;
      const nextP2 = player === 'p2' ? updatePlayer(p2Ref.current) : p2Ref.current;
      setP1State(nextP1);
      setP2State(nextP2);
      setGuessText('');

      const hitParts: string[] = [];
      if (evaluation.matchedMainArtist) hitParts.push('Artiste (+100)');
      if (evaluation.matchedFeaturedArtists.length > 0) {
        hitParts.push(
          `Feat : ${evaluation.matchedFeaturedArtists.join(', ')} (+${
            evaluation.matchedFeaturedArtists.length * 75
          })`
        );
      }
      if (evaluation.matchedTitle) hitParts.push('Titre (+100)');

      const allFeatsClaimed = currentTrack.featuredArtists.every(
        (f) => nextClaims.feats[f] !== null
      );
      const allClaimed =
        nextClaims.mainArtist !== null &&
        nextClaims.title !== null &&
        allFeatsClaimed;

      if (allClaimed) {
        revealRound(nextP1, nextP2, false);
      } else {
        playHitChime(sfxVolumeRef.current);
        buzzResetCounterRef.current += 1;
        setBuzzWindowVersion(buzzResetCounterRef.current);
        setBuzzFeedback({
          player,
          tone: 'success',
          message: `${playerName} marque : ${hitParts.join(' · ')} — continue ou passe la main !`,
        });
      }
    } else if (evaluation.alreadyFound) {
      setGuessText('');
      setBuzzFeedback({
        player,
        tone: 'neutral',
        message: 'Déjà trouvé sur cette piste ! Tente un autre élément.',
      });
    } else {
      playMissTone(sfxVolumeRef.current);
      setCooldownUntil((prev) => ({
        ...prev,
        [player]: Date.now() + BUZZ_COOLDOWN_MS,
      }));
      setActiveBuzzer(null);
      setGuessText('');
      setBuzzFeedback({
        player,
        tone: 'error',
        message: `Raté pour ${playerName} ! L’adversaire peut buzzer pour voler les points.`,
      });
    }
  };

  // QCM choice handler for independent split-screen player
  const handleDuelQcmChoice = useCallback(
    (player: PlayerId, choice: string) => {
      if (phase !== 'guessing' || config.answerMode !== 'qcm' || !qcmQuestions) {
        return;
      }

      const currentState = player === 'p1' ? p1Ref.current : p2Ref.current;
      if (currentState.qcmLocked || currentState.qcmDone) return;

      let nextMain = currentState.foundMainArtist;
      let nextFeats = [...currentState.foundFeaturedArtists];
      let nextTitle = currentState.foundTitle;
      let isCorrect = false;

      if (currentState.qcmStep === 'artist') {
        isCorrect = choice === currentTrack.mainArtist;
        if (isCorrect) nextMain = true;
      } else if (currentState.qcmStep === 'feat') {
        isCorrect = choice === qcmQuestions.featAnswerLabel;
        if (isCorrect) nextFeats = [...currentTrack.featuredArtists];
      } else if (currentState.qcmStep === 'title') {
        isCorrect = choice === currentTrack.cleanTitle;
        if (isCorrect) nextTitle = true;
      }

      if (isCorrect) {
        playHitChime(sfxVolumeRef.current);
      } else {
        playMissTone(sfxVolumeRef.current);
      }

      const lockedState: PlayerRoundProgress = {
        ...currentState,
        foundMainArtist: nextMain,
        foundFeaturedArtists: nextFeats,
        foundTitle: nextTitle,
        qcmPicked: choice,
        qcmLocked: true,
      };

      if (player === 'p1') setP1State(lockedState);
      else setP2State(lockedState);

      qcmTimersRef.current[player] = window.setTimeout(() => {
        const isLastStep = currentState.qcmStep === 'title';
        const nextStep: QcmStep =
          currentState.qcmStep === 'artist'
            ? hasFeats
              ? 'feat'
              : 'title'
            : 'title';

        const updatedPlayer: PlayerRoundProgress = {
          ...lockedState,
          qcmStep: isLastStep ? 'title' : nextStep,
          qcmPicked: null,
          qcmLocked: false,
          qcmDone: isLastStep,
          finishedTimeRemaining: isLastStep
            ? timeLeftRef.current
            : lockedState.finishedTimeRemaining,
        };

        const finalP1 = player === 'p1' ? updatedPlayer : p1Ref.current;
        const finalP2 = player === 'p2' ? updatedPlayer : p2Ref.current;

        if (player === 'p1') setP1State(updatedPlayer);
        else setP2State(updatedPlayer);

        if (finalP1.qcmDone && finalP2.qcmDone) {
          revealRound(finalP1, finalP2, false);
        }
      }, 380);
    },
    [config.answerMode, currentTrack, hasFeats, phase, qcmQuestions, revealRound]
  );

  const handleNextRound = useCallback(() => {
    if (roundIndex + 1 < totalRounds) {
      setRoundIndex((i) => i + 1);
    } else {
      audio.stopAudio();
      onFinishDuel(outcomes);
    }
  }, [audio, onFinishDuel, outcomes, roundIndex, totalRounds]);

  // Unified Duel Keyboard Controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === 'revealed') {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleNextRound();
        }
        return;
      }

      if (config.answerMode === 'free') {
        if (activeBuzzer !== null) {
          if (e.key === 'Escape') {
            e.preventDefault();
            releaseBuzz();
          }
          return;
        }
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

        const key = e.key.toLowerCase();
        if (key === 'a') {
          e.preventDefault();
          triggerBuzz('p1');
        } else if (key === 'l') {
          e.preventDefault();
          triggerBuzz('p2');
        }
        return;
      }

      // Split-screen QCM shortcuts: 1-4 for P1, 7-0 for P2
      if (config.answerMode === 'qcm' && qcmQuestions) {
        const p1Keys = ['1', '2', '3', '4'];
        const p2Keys = ['7', '8', '9', '0'];
        const p1Idx = p1Keys.indexOf(e.key);
        const p2Idx = p2Keys.indexOf(e.key);

        if (p1Idx !== -1) {
          const step = p1Ref.current.qcmStep;
          const list =
            step === 'artist'
              ? qcmQuestions.artistChoices
              : step === 'feat'
                ? qcmQuestions.featChoices
                : qcmQuestions.titleChoices;
          if (list[p1Idx]) {
            e.preventDefault();
            handleDuelQcmChoice('p1', list[p1Idx]);
          }
        } else if (p2Idx !== -1) {
          const step = p2Ref.current.qcmStep;
          const list =
            step === 'artist'
              ? qcmQuestions.artistChoices
              : step === 'feat'
                ? qcmQuestions.featChoices
                : qcmQuestions.titleChoices;
          if (list[p2Idx]) {
            e.preventDefault();
            handleDuelQcmChoice('p2', list[p2Idx]);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBuzzer,
    config.answerMode,
    handleDuelQcmChoice,
    handleNextRound,
    phase,
    qcmQuestions,
    releaseBuzz,
    triggerBuzz,
  ]);

  const handleSkipReveal = () => {
    if (phase !== 'guessing') return;
    revealRound(p1Ref.current, p2Ref.current, true);
  };

  const timerRatio = Math.max(0, Math.min(1, timeLeft / config.timerSeconds));
  const isUrgent = phase === 'guessing' && timeLeft <= 5;
  const audioProgressRatio =
    audio.duration > 0 ? Math.min(1, audio.currentTime / audio.duration) : 0;

  const coverSrc =
    !coverFailed && currentTrack.artworkUrl
      ? currentTrack.artworkUrl
      : FALLBACK_VINYL_IMAGE;

  const p1CooldownMs = Math.max(0, cooldownUntil.p1 - nowTick);
  const p2CooldownMs = Math.max(0, cooldownUntil.p2 - nowTick);

  const renderQcmPanel = (player: PlayerId) => {
    const state = player === 'p1' ? p1State : p2State;
    const isP1 = player === 'p1';
    const label = isP1 ? p1Label : p2Label;
    const keys = isP1 ? ['1', '2', '3', '4'] : ['7', '8', '9', '0'];
    const totalSteps = hasFeats ? 3 : 2;
    const stepNum =
      state.qcmStep === 'artist' ? 1 : state.qcmStep === 'feat' ? 2 : totalSteps;

    const choices =
      state.qcmStep === 'artist'
        ? qcmQuestions?.artistChoices ?? []
        : state.qcmStep === 'feat'
          ? qcmQuestions?.featChoices ?? []
          : qcmQuestions?.titleChoices ?? [];
    const correctAnswer =
      state.qcmStep === 'artist'
        ? currentTrack.mainArtist
        : state.qcmStep === 'feat'
          ? qcmQuestions?.featAnswerLabel ?? ''
          : currentTrack.cleanTitle;

    const accentBorder = isP1 ? 'border-emerald-500/35' : 'border-amber-400/35';
    const accentText = isP1 ? 'text-emerald-400' : 'text-amber-300';
    const accentHover = isP1
      ? 'hover:border-emerald-500/60 hover:bg-emerald-500/[0.08]'
      : 'hover:border-amber-400/60 hover:bg-amber-400/[0.08]';

    return (
      <section
        aria-label={`Panneau ${label}`}
        data-testid={`duel-panel-${player}`}
        className={`flex flex-col rounded-2xl border bg-[#14161B] p-4 sm:p-5 ${accentBorder}`}
      >
        {/* Player Header */}
        <div className="mb-3.5 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <span className={`text-sm font-bold ${accentText}`}>{label}</span>
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-zinc-400">
              {state.qcmDone
                ? 'Réponses validées'
                : `Étape ${stepNum} / ${totalSteps}`}
            </span>
          </div>
          <span className="hidden font-mono text-[11px] text-zinc-500 sm:inline">
            Touches {keys[0]}–{keys[3]}
          </span>
        </div>

        {/* Mini Found Indicators */}
        <div className="mb-3.5 flex flex-wrap items-center gap-3 text-xs">
          <span
            className={
              state.foundMainArtist ? 'font-medium text-emerald-400' : 'text-zinc-500'
            }
          >
            {state.foundMainArtist ? '✓ Artiste' : '• Artiste'}
          </span>
          {hasFeats &&
            (!hideFeatBanner ||
              state.foundFeaturedArtists.length > 0 ||
              state.qcmStep === 'feat') && (
              <span
                className={
                  state.foundFeaturedArtists.length > 0
                    ? 'font-medium text-amber-300'
                    : 'text-zinc-500'
                }
              >
                {state.foundFeaturedArtists.length > 0 ? '✓ Feat' : '• Feat'}
              </span>
            )}
          <span
            className={
              state.foundTitle ? 'font-medium text-emerald-400' : 'text-zinc-500'
            }
          >
            {state.foundTitle ? '✓ Titre' : '• Titre'}
          </span>
        </div>

        {state.qcmDone ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#0D0F13] px-4 py-8 text-center">
            <Check
              className={`mb-2 h-7 w-7 ${accentText}`}
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-white">
              {label} a terminé cette piste !
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              En attente de {isP1 ? p2Label : p1Label}…
            </p>
          </div>
        ) : (
          <>
            <h3 className="mb-3 text-sm font-semibold text-white">
              {state.qcmStep === 'artist'
                ? "1. Qui est l'artiste principal ?"
                : state.qcmStep === 'feat'
                  ? '2. Qui est en featuring ?'
                  : `${stepNum}. Quel est le titre du son ?`}
            </h3>

            <div className="grid grid-cols-1 gap-2">
              {choices.map((choice, idx) => {
                const isSelected = state.qcmPicked === choice;
                const isRight = choice === correctAnswer;
                let btnStyle = `border-white/10 bg-[#0D0F13] text-zinc-100 ${accentHover}`;

                if (state.qcmLocked) {
                  if (isRight) {
                    btnStyle =
                      'border-emerald-500 bg-emerald-500/20 text-emerald-100';
                  } else if (isSelected && !isRight) {
                    btnStyle = 'border-rose-500 bg-rose-500/20 text-rose-100';
                  } else {
                    btnStyle =
                      'border-white/[0.05] bg-[#0D0F13]/50 text-zinc-500';
                  }
                }

                return (
                  <button
                    key={`${player}-${choice}`}
                    type="button"
                    disabled={state.qcmLocked}
                    onClick={() => handleDuelQcmChoice(player, choice)}
                    className={`flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-default ${btnStyle}`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.06] font-mono text-[11px] text-zinc-400 sm:inline-flex">
                        {keys[idx]}
                      </span>
                      <span className="truncate">{choice}</span>
                    </div>
                    {state.qcmLocked && isRight && (
                      <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    {state.qcmLocked && isSelected && !isRight && (
                      <X className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    );
  };

  const renderBuzzerPanel = (player: PlayerId) => {
    const isP1 = player === 'p1';
    const label = isP1 ? p1Label : p2Label;
    const keyHint = isP1 ? 'A' : 'L';
    const isMyTurn = activeBuzzer === player;
    const isOpponentTurn = activeBuzzer !== null && activeBuzzer !== player;
    const cooldownMs = isP1 ? p1CooldownMs : p2CooldownMs;
    const isCoolingDown = cooldownMs > 0;
    const playerState = isP1 ? p1State : p2State;

    const panelBorder = isMyTurn
      ? isP1
        ? 'border-emerald-400 bg-emerald-500/[0.08]'
        : 'border-amber-400 bg-amber-400/[0.08]'
      : isP1
        ? 'border-emerald-500/25 bg-[#14161B]'
        : 'border-amber-400/25 bg-[#14161B]';

    const titleColor = isP1 ? 'text-emerald-400' : 'text-amber-300';
    const buzzBtnClass = isP1
      ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
      : 'bg-amber-400 text-zinc-950 hover:bg-amber-300';

    const claimedCount =
      (playerState.foundMainArtist ? 1 : 0) +
      playerState.foundFeaturedArtists.length +
      (playerState.foundTitle ? 1 : 0);

    return (
      <section
        aria-label={`Zone ${label}`}
        data-testid={`duel-panel-${player}`}
        className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors duration-150 sm:p-5 ${panelBorder}`}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className={`text-sm font-bold ${titleColor}`}>{label}</span>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            {claimedCount} élément{claimedCount > 1 ? 's' : ''} trouvé
            {claimedCount > 1 ? 's' : ''}
          </span>
        </div>

        {isMyTurn ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-semibold ${titleColor}`}>
                À toi de jouer !
              </span>
              <span className="font-mono font-semibold tabular-nums text-white">
                {Math.ceil(buzzTimeLeft)} s
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${
                  isP1 ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
                style={{
                  width: '100%',
                  transform: `scaleX(${Math.max(
                    0,
                    buzzTimeLeft / BUZZ_WINDOW_SECONDS
                  )})`,
                  transformOrigin: 'left',
                }}
              />
            </div>

            <form
              onSubmit={handleFreeDuelSubmit}
              className="flex flex-col gap-2.5"
            >
              <label htmlFor={`duel-input-${player}`} className="sr-only">
                Réponse de {label}
              </label>
              <input
                ref={isP1 ? p1InputRef : p2InputRef}
                id={`duel-input-${player}`}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder="Artiste, feat ou titre..."
                className="min-h-[46px] w-full rounded-xl border border-white/15 bg-[#090A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className={`inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${buzzBtnClass}`}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Valider</span>
                </button>
                <button
                  type="button"
                  onClick={releaseBuzz}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/12 px-3.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                >
                  Passer la main
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 py-3">
            <button
              type="button"
              disabled={isOpponentTurn || isCoolingDown}
              onClick={() => triggerBuzz(player)}
              data-testid={`buzzer-${player}`}
              className={`flex min-h-[72px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-5 py-4 text-center font-bold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-zinc-800/80 disabled:text-zinc-500 ${buzzBtnClass}`}
            >
              <span className="inline-flex items-center gap-2 text-base">
                <Zap className="h-5 w-5 fill-current" aria-hidden="true" />
                <span>
                  {isCoolingDown
                    ? `Blocage (${(cooldownMs / 1000).toFixed(1)}s)`
                    : isOpponentTurn
                      ? `${isP1 ? p2Label : p1Label} a la main…`
                      : `Buzzer ${label}`}
                </span>
              </span>
              {!isOpponentTurn && !isCoolingDown && (
                <span className="font-mono text-xs font-semibold opacity-80">
                  Touche [{keyHint}] ou clic
                </span>
              )}
            </button>
          </div>
        )}
      </section>
    );
  };

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-6xl flex-col px-4 py-5 sm:px-6 sm:py-7">
        {/* Top Duel HUD Bar */}
        <header className="mb-5 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <Swords className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span className="font-mono text-sm font-semibold tabular-nums text-white">
              Piste {roundIndex + 1} / {totalRounds}
            </span>
            <DifficultyBadge difficulty={config.difficulty} showMultiplier />
            <span className="hidden text-zinc-600 sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden text-xs text-zinc-400 sm:inline">
              Duel ·{' '}
              {config.answerMode === 'free'
                ? 'Saisie libre (Buzzer)'
                : 'QCM écran partagé'}
            </span>
          </div>

          <button
            type="button"
            onClick={onQuit}
            aria-label="Quitter le duel"
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quitter</span>
          </button>
        </header>

        {/* Live Head-to-Head Scoreboard + Timer */}
        <section
          aria-label="Tableau des scores du duel"
          className="mb-5 grid grid-cols-3 items-center gap-3 rounded-2xl border border-white/10 bg-[#14161B] px-4 py-3.5 sm:px-6"
        >
          {/* Player 1 Score */}
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-emerald-400">
              {p1Label}
            </div>
            <div
              data-testid="duel-score-p1"
              className="font-mono text-xl font-bold tabular-nums text-white sm:text-2xl"
            >
              {totals.p1} <span className="text-xs font-normal text-zinc-400">pts</span>
            </div>
          </div>

          {/* Center Countdown */}
          <div className="flex flex-col items-center justify-center">
            <span
              data-testid="duel-timer"
              className={`font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                phase === 'revealed'
                  ? 'text-zinc-500'
                  : isUrgent
                    ? 'text-rose-400'
                    : timeLeft <= 10
                      ? 'text-amber-400'
                      : 'text-emerald-400'
              }`}
            >
              {phase === 'revealed' ? 'Fin' : `${Math.ceil(timeLeft)} s`}
            </span>
            <div className="mt-1.5 h-1.5 w-full max-w-[140px] overflow-hidden rounded-full bg-white/10">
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
            {isUrgent && (
              <span className="mt-1 text-[11px] font-semibold text-rose-400">
                Temps presque écoulé
              </span>
            )}
          </div>

          {/* Player 2 Score */}
          <div className="min-w-0 text-right">
            <div className="truncate text-xs font-semibold text-amber-300">
              {p2Label}
            </div>
            <div
              data-testid="duel-score-p2"
              className="font-mono text-xl font-bold tabular-nums text-white sm:text-2xl"
            >
              {totals.p2} <span className="text-xs font-normal text-zinc-400">pts</span>
            </div>
          </div>
        </section>

        {/* Shared Compact Cover + Audio Player + Feat Banner */}
        <section
          aria-label="Extrait audio partagé"
          className="mb-5 flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#14161B] p-4 sm:flex-row sm:items-center sm:gap-5"
        >
          {/* Blurred / Revealed Cover */}
          <div className="relative mx-auto aspect-square w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0D0F13] sm:mx-0 sm:w-28">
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
            {phase === 'guessing' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 ring-1 ring-white/15">
                  <Equalizer
                    active={audio.isPlaying}
                    size="sm"
                    tone={hasFeats && !hideFeatBanner ? 'gold' : 'emerald'}
                  />
                </div>
              </div>
            )}
            {audio.autoplayBlocked && !audio.isPlaying && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                <button
                  type="button"
                  onClick={audio.togglePlayPause}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Lire</span>
                </button>
              </div>
            )}
          </div>

          {/* Shared Audio Controls & Feat Indicator */}
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {phase === 'guessing' && audio.clipMaxDuration !== null && (
              <div
                data-testid="legend-short-clip-badge"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-gradient-to-r from-amber-500/15 to-rose-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>Extrait court {audio.clipMaxDuration}s — Mode Légende</span>
                </span>
                {audio.clipEnded && (
                  <span className="font-mono text-[11px] text-rose-300">
                    Extrait terminé
                  </span>
                )}
              </div>
            )}

            {hasFeats && !hideFeatBanner && (
              <div
                data-testid="feat-detected-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-amber-300">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  FEAT DÉTECTÉ
                </span>
                <span className="text-xs font-medium text-amber-200/90 tabular-nums">
                  {totalArtistsToFind} artistes à trouver (1 principal +{' '}
                  {currentTrack.featuredArtists.length} feat
                  {currentTrack.featuredArtists.length > 1 ? 's' : ''})
                </span>
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={
                  phase === 'guessing' &&
                  audio.clipEnded &&
                  audio.clipMaxDuration !== null
                }
                onClick={audio.togglePlayPause}
                aria-label={audio.isPlaying ? 'Mettre en pause' : 'Lire l’extrait'}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
              >
                {audio.isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play
                    className="ml-0.5 h-4 w-4 fill-current"
                    aria-hidden="true"
                  />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  disabled={phase === 'guessing' && audio.clipMaxDuration !== null}
                  aria-label="Progression de l'extrait audio"
                  onClick={(e) => {
                    if (phase === 'guessing' && audio.clipMaxDuration !== null) {
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    audio.seekTo((e.clientX - rect.left) / rect.width);
                  }}
                  className="flex h-4 w-full cursor-pointer items-center disabled:cursor-default"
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

              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={audio.toggleMute}
                  aria-label={audio.isMuted ? 'Réactiver le son' : 'Couper le son'}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                >
                  {audio.isMuted || audio.volume === 0 ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <label htmlFor="duel-volume-slider" className="sr-only">
                  Volume audio
                </label>
                <input
                  id="duel-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={audio.isMuted ? 0 : audio.volume}
                  onChange={(e) => audio.setVolume(parseFloat(e.target.value))}
                  className="studio-slider w-24"
                />
              </div>
            </div>
          </div>
        </section>

        {/* GUESSING PHASE: SPLIT-SCREEN ARENA */}
        {phase === 'guessing' && config.answerMode === 'free' && (
          <div className="flex flex-col gap-4">
            {/* Shared Target Slots showing who claimed each item */}
            <div
              className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${
                hasFeats && !hideFeatBanner ? 'lg:grid-cols-3' : ''
              }`}
            >
              {/* Main Artist */}
              <div
                data-testid="duel-slot-artist"
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                  claims.mainArtist === 'p1'
                    ? 'border-emerald-500/50 bg-emerald-500/12'
                    : claims.mainArtist === 'p2'
                      ? 'border-amber-400/50 bg-amber-400/12'
                      : 'border-white/[0.08] bg-[#14161B]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-400">Artiste principal</div>
                  <div className="truncate text-sm font-semibold text-white">
                    {claims.mainArtist
                      ? currentTrack.mainArtist
                      : hideLetterHints
                        ? 'À trouver'
                        : '••••••••'}
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-semibold ${
                    claims.mainArtist === 'p1'
                      ? 'text-emerald-400'
                      : claims.mainArtist === 'p2'
                        ? 'text-amber-300'
                        : 'text-zinc-500'
                  }`}
                >
                  {claims.mainArtist === 'p1'
                    ? `${p1Label} +100`
                    : claims.mainArtist === 'p2'
                      ? `${p2Label} +100`
                      : '100 pts'}
                </span>
              </div>

              {/* Feats (hidden while unclaimed in Legend mode) */}
              {currentTrack.featuredArtists.map((featName, idx) => {
                const owner = claims.feats[featName];
                if (hideFeatBanner && !owner) return null;
                return (
                  <div
                    key={`${featName}-${idx}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                      owner === 'p1'
                        ? 'border-emerald-500/50 bg-emerald-500/12'
                        : owner === 'p2'
                          ? 'border-amber-400/50 bg-amber-400/12'
                          : 'border-amber-400/20 bg-[#14161B]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-amber-300/80">
                        Featuring{' '}
                        {currentTrack.featuredArtists.length > 1
                          ? `#${idx + 1}`
                          : ''}
                      </div>
                      <div className="truncate text-sm font-semibold text-white">
                        {owner
                          ? featName
                          : hideLetterHints
                            ? 'À trouver'
                            : '••••••••'}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-xs font-semibold ${
                        owner === 'p1'
                          ? 'text-emerald-400'
                          : owner === 'p2'
                            ? 'text-amber-300'
                            : 'text-zinc-500'
                      }`}
                    >
                      {owner === 'p1'
                        ? `${p1Label} +75`
                        : owner === 'p2'
                          ? `${p2Label} +75`
                          : '75 pts'}
                    </span>
                  </div>
                );
              })}

              {/* Track Title */}
              <div
                data-testid="duel-slot-title"
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                  claims.title === 'p1'
                    ? 'border-emerald-500/50 bg-emerald-500/12'
                    : claims.title === 'p2'
                      ? 'border-amber-400/50 bg-amber-400/12'
                      : 'border-white/[0.08] bg-[#14161B]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-400">Titre du son</div>
                  <div className="truncate text-sm font-semibold text-white">
                    {claims.title
                      ? currentTrack.cleanTitle
                      : hideLetterHints
                        ? 'À trouver'
                        : '••••••••••••'}
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-semibold ${
                    claims.title === 'p1'
                      ? 'text-emerald-400'
                      : claims.title === 'p2'
                        ? 'text-amber-300'
                        : 'text-zinc-500'
                  }`}
                >
                  {claims.title === 'p1'
                    ? `${p1Label} +100`
                    : claims.title === 'p2'
                      ? `${p2Label} +100`
                      : '100 pts'}
                </span>
              </div>
            </div>

            {/* Live Buzzer Status Message */}
            {buzzFeedback && (
              <p
                role="status"
                className={`text-center text-xs font-medium ${
                  buzzFeedback.tone === 'success'
                    ? 'text-emerald-400'
                    : buzzFeedback.tone === 'error'
                      ? 'text-rose-400'
                      : 'text-zinc-300'
                }`}
              >
                {buzzFeedback.message}
              </p>
            )}

            {/* Split-Screen 2-Player Buzzer Arena */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {renderBuzzerPanel('p1')}
              {renderBuzzerPanel('p2')}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSkipReveal}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Passer / Révéler la piste</span>
              </button>
            </div>
          </div>
        )}

        {/* SPLIT-SCREEN SIMULTANEOUS QCM ARENA */}
        {phase === 'guessing' && config.answerMode === 'qcm' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {renderQcmPanel('p1')}
              {renderQcmPanel('p2')}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSkipReveal}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Passer / Révéler la piste</span>
              </button>
            </div>
          </div>
        )}

        {/* REVEALED PHASE: FULL TRACK INFO + HEAD-TO-HEAD ROUND COMPARISON */}
        {phase === 'revealed' && currentOutcome && (
          <section
            data-testid="duel-reveal-panel"
            aria-label="Révélation de la manche"
            className="rounded-2xl border border-emerald-500/30 bg-[#14161B] p-5 sm:p-6"
          >
            <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-start">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Piste révélée</span>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-amber-300">
                    {currentOutcome.roundWinner === 'p1'
                      ? `Manche remportée par ${p1Label}`
                      : currentOutcome.roundWinner === 'p2'
                        ? `Manche remportée par ${p2Label}`
                        : 'Égalité sur cette manche'}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-white sm:text-2xl">
                  {currentTrack.rawTrackName}
                </h2>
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
            </div>

            {/* Side-by-Side Round Breakdown */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(
                [
                  {
                    id: 'p1' as PlayerId,
                    name: p1Label,
                    res: currentOutcome.p1,
                    border:
                      currentOutcome.roundWinner === 'p1'
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-white/[0.08] bg-[#0D0F13]',
                    accent: 'text-emerald-400',
                  },
                  {
                    id: 'p2' as PlayerId,
                    name: p2Label,
                    res: currentOutcome.p2,
                    border:
                      currentOutcome.roundWinner === 'p2'
                        ? 'border-amber-400/50 bg-amber-400/10'
                        : 'border-white/[0.08] bg-[#0D0F13]',
                    accent: 'text-amber-300',
                  },
                ] as const
              ).map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xl border p-4 ${entry.border}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-bold ${entry.accent}`}>
                      {entry.name}
                    </span>
                    <span
                      className={`font-mono text-lg font-bold tabular-nums ${entry.accent}`}
                    >
                      +{entry.res.breakdown.total} pts
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-zinc-400">
                    <span>Artiste +{entry.res.breakdown.mainArtistPoints}</span>
                    {hasFeats && (
                      <span>Feat +{entry.res.breakdown.featuredPoints}</span>
                    )}
                    <span>Titre +{entry.res.breakdown.titlePoints}</span>
                    {entry.res.breakdown.comboBonus > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Award className="h-3 w-3" aria-hidden="true" />
                        Combo +{entry.res.breakdown.comboBonus}
                      </span>
                    )}
                    {entry.res.breakdown.speedBonus > 0 && (
                      <span className="text-zinc-300">
                        Rapidité +{entry.res.breakdown.speedBonus}
                      </span>
                    )}
                    {(entry.res.breakdown.multiplier ?? 1) > 1 && (
                      <span className="font-semibold text-orange-300">
                        ×{entry.res.breakdown.multiplier}
                      </span>
                    )}
                  </div>
                </div>
              ))}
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
                    : 'Voir le podium final'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
