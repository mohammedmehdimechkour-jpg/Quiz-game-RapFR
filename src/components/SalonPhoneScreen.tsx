import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Check,
  Flag,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  Smartphone,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  formatOrdinalFr,
  getSalonColor,
  HostToClientMessage,
  normalizeRoomCode,
  SALON_AVATAR_ICONS,
  SALON_COLORS,
  SalonAvatarIconId,
  SalonConfigSummary,
  SalonLeaderboardEntry,
  SalonPhase,
  SalonPlayerPublic,
  SalonPlayerRoundState,
  SalonRevealedTrack,
} from '../game/salonProtocol';
import {
  AnswerMode,
  DifficultyLevel,
  QcmRoundQuestions,
  QcmStep,
  RankTitle,
} from '../game/types';
import { useSalonClientPeer } from '../hooks/useSalonPeer';
import { DifficultyBadge } from './DifficultyBadge';
import { JamalBadge, JamalEasterEggBanner } from './JamalEasterEggBanner';
import { SalonAvatar } from './SalonAvatar';

interface SalonPhoneScreenProps {
  initialRoomCode?: string;
  onBackHome: () => void;
}

interface ActivePhoneRound {
  roundIndex: number;
  totalRounds: number;
  timerSeconds: number;
  timeLeft: number;
  answerMode: AnswerMode;
  difficulty: DifficultyLevel;
  featCount: number;
  qcmQuestions: QcmRoundQuestions | null;
  playerState: SalonPlayerRoundState;
  readyCount: number;
  connectedCount: number;
}

interface PhoneRevealData {
  roundIndex: number;
  totalRounds: number;
  track: SalonRevealedTrack;
  leaderboard: SalonLeaderboardEntry[];
  yourPoints: number;
  yourTotalScore: number;
  yourPosition: number;
  isFullCombo: boolean;
}

interface PhoneGameOverData {
  leaderboard: SalonLeaderboardEntry[];
  yourPosition: number;
  yourTotalScore: number;
  yourRankTitle: RankTitle;
  isJamalUnlocked?: boolean;
  difficulty: DifficultyLevel;
  totalTracks: number;
}

export function SalonPhoneScreen({
  initialRoomCode = '',
  onBackHome,
}: SalonPhoneScreenProps) {
  const [roomCodeInput, setRoomCodeInput] = useState<string>(() =>
    normalizeRoomCode(initialRoomCode)
  );
  const [pseudo, setPseudo] = useState('');
  const [colorId, setColorId] = useState<string>(SALON_COLORS[0].id);
  const [avatarId, setAvatarId] = useState<SalonAvatarIconId>('disc');
  const [formError, setFormError] = useState<string | null>(null);

  // Synced state from Host
  const [joinedRoomCode, setJoinedRoomCode] = useState<string | null>(null);
  const [phase, setPhase] = useState<SalonPhase>('lobby');
  const [configSummary, setConfigSummary] = useState<SalonConfigSummary | null>(
    null
  );
  const [players, setPlayers] = useState<SalonPlayerPublic[]>([]);
  const [personalScore, setPersonalScore] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState(
    'L’hôte prépare la playlist...'
  );

  // Active round controller state (NO AUDIO on phone!)
  const [activeRound, setActiveRound] = useState<ActivePhoneRound | null>(null);
  const [guessText, setGuessText] = useState('');
  const [freeFeedback, setFreeFeedback] = useState<{
    tone: 'success' | 'neutral' | 'error';
    message: string;
  } | null>(null);
  const [qcmFeedback, setQcmFeedback] = useState<{
    step: QcmStep;
    picked: string;
    isCorrect: boolean;
    correctAnswer: string;
  } | null>(null);
  const [qcmWaiting, setQcmWaiting] = useState(false);

  const [revealData, setRevealData] = useState<PhoneRevealData | null>(null);
  const [gameOverData, setGameOverData] = useState<PhoneGameOverData | null>(
    null
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const qcmFlashTimerRef = useRef<number | null>(null);

  const handleHostMessage = useCallback((msg: HostToClientMessage) => {
    switch (msg.type) {
      case 'host:welcome':
        setJoinedRoomCode(msg.roomCode);
        setPhase(msg.phase);
        setConfigSummary(msg.configSummary);
        setPlayers(msg.players);
        setPersonalScore(msg.player.totalScore);
        break;

      case 'host:lobby_update':
        setPlayers(msg.players);
        setConfigSummary(msg.configSummary);
        setPhase('lobby');
        setActiveRound(null);
        setRevealData(null);
        setGameOverData(null);
        break;

      case 'host:loading':
        setPhase('loading');
        setLoadingMessage(msg.message);
        break;

      case 'host:round_start':
        if (qcmFlashTimerRef.current !== null) {
          window.clearTimeout(qcmFlashTimerRef.current);
          qcmFlashTimerRef.current = null;
        }
        setPhase('guessing');
        setRevealData(null);
        setGameOverData(null);
        setPersonalScore(msg.totalScore);
        setGuessText('');
        setFreeFeedback(null);
        setQcmFeedback(null);
        setQcmWaiting(false);
        setActiveRound({
          roundIndex: msg.roundIndex,
          totalRounds: msg.totalRounds,
          timerSeconds: msg.timerSeconds,
          timeLeft: msg.timeLeft,
          answerMode: msg.answerMode,
          difficulty: msg.difficulty,
          featCount: msg.featCount,
          qcmQuestions: msg.qcmQuestions,
          playerState: msg.playerState,
          readyCount: msg.readyCount,
          connectedCount: msg.connectedCount,
        });
        if (msg.answerMode === 'free' && !msg.playerState.gaveUp && !msg.playerState.isComplete) {
          window.setTimeout(() => inputRef.current?.focus(), 60);
        }
        break;

      case 'host:timer_sync':
        setActiveRound((prev) =>
          prev && prev.roundIndex === msg.roundIndex
            ? { ...prev, timeLeft: msg.timeLeft }
            : prev
        );
        break;

      case 'host:ready_sync':
        setActiveRound((prev) =>
          prev && prev.roundIndex === msg.roundIndex
            ? {
                ...prev,
                readyCount: msg.readyCount,
                connectedCount: msg.connectedCount,
              }
            : prev
        );
        break;

      case 'host:give_up_ack':
        if (qcmFlashTimerRef.current !== null) {
          window.clearTimeout(qcmFlashTimerRef.current);
          qcmFlashTimerRef.current = null;
        }
        setQcmFeedback(null);
        setQcmWaiting(false);
        setFreeFeedback(null);
        setActiveRound((prev) =>
          prev && prev.roundIndex === msg.roundIndex
            ? {
                ...prev,
                playerState: msg.playerState,
                readyCount: msg.readyCount,
                connectedCount: msg.connectedCount,
              }
            : prev
        );
        break;

      case 'host:guess_feedback':
        setActiveRound((prev) =>
          prev && prev.roundIndex === msg.roundIndex
            ? { ...prev, playerState: msg.playerState }
            : prev
        );
        if (msg.matchedAny) {
          setGuessText('');
          setFreeFeedback({
            tone: 'success',
            message: `Trouvé : ${msg.matchedLabels.join(' · ')}`,
          });
        } else if (msg.alreadyFound) {
          setGuessText('');
          setFreeFeedback({
            tone: 'neutral',
            message: 'Déjà validé sur cette piste !',
          });
        } else {
          setFreeFeedback({
            tone: 'error',
            message: 'Pas encore… écoute bien l’écran principal.',
          });
        }
        break;

      case 'host:qcm_feedback':
        setQcmFeedback({
          step: msg.step,
          picked: msg.picked,
          isCorrect: msg.isCorrect,
          correctAnswer: msg.correctAnswer,
        });
        if (qcmFlashTimerRef.current !== null) {
          window.clearTimeout(qcmFlashTimerRef.current);
        }
        qcmFlashTimerRef.current = window.setTimeout(() => {
          setQcmFeedback(null);
          setQcmWaiting(false);
          setActiveRound((prev) =>
            prev && prev.roundIndex === msg.roundIndex
              ? { ...prev, playerState: msg.playerState }
              : prev
          );
        }, 420);
        break;

      case 'host:round_reveal':
        setPhase('revealed');
        setPersonalScore(msg.yourTotalScore);
        setRevealData({
          roundIndex: msg.roundIndex,
          totalRounds: msg.totalRounds,
          track: msg.track,
          leaderboard: msg.leaderboard,
          yourPoints: msg.yourPoints,
          yourTotalScore: msg.yourTotalScore,
          yourPosition: msg.yourPosition,
          isFullCombo: msg.isFullCombo,
        });
        break;

      case 'host:game_over':
        setPhase('gameover');
        setPersonalScore(msg.yourTotalScore);
        setGameOverData({
          leaderboard: msg.leaderboard,
          yourPosition: msg.yourPosition,
          yourTotalScore: msg.yourTotalScore,
          yourRankTitle: msg.yourRankTitle,
          isJamalUnlocked: Boolean(msg.isJamalUnlocked),
          difficulty: msg.difficulty,
          totalTracks: msg.totalTracks,
        });
        break;
    }
  }, []);

  const client = useSalonClientPeer(handleHostMessage);

  // Local smooth 1s countdown interpolation between Host timer_sync ticks
  useEffect(() => {
    if (phase !== 'guessing' || !activeRound) return;
    const interval = window.setInterval(() => {
      setActiveRound((prev) =>
        prev ? { ...prev, timeLeft: Math.max(0, prev.timeLeft - 0.25) } : null
      );
    }, 250);
    return () => window.clearInterval(interval);
  }, [phase, activeRound?.roundIndex]);

  useEffect(() => {
    return () => {
      if (qcmFlashTimerRef.current !== null) {
        window.clearTimeout(qcmFlashTimerRef.current);
      }
    };
  }, []);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(roomCodeInput);
    const trimmedPseudo = pseudo.trim();
    if (code.length !== 4) {
      setFormError('Entre le code de salle à 4 caractères affiché sur la TV.');
      return;
    }
    if (!trimmedPseudo) {
      setFormError('Choisis un pseudo pour rejoindre le salon.');
      return;
    }
    setFormError(null);
    client.connect({
      roomCode: code,
      name: trimmedPseudo,
      colorId,
      avatarId,
    });
  };

  const handleFreeGuessSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (
      !activeRound ||
      !guessText.trim() ||
      activeRound.playerState.isComplete ||
      activeRound.playerState.gaveUp
    ) {
      return;
    }
    client.send({
      type: 'player:guess_free',
      roundIndex: activeRound.roundIndex,
      text: guessText,
    });
  };

  const handleQcmChoiceClick = (choice: string) => {
    if (
      !activeRound ||
      qcmWaiting ||
      qcmFeedback !== null ||
      activeRound.playerState.qcmDone ||
      activeRound.playerState.gaveUp
    ) {
      return;
    }
    setQcmWaiting(true);
    client.send({
      type: 'player:answer_qcm',
      roundIndex: activeRound.roundIndex,
      step: activeRound.playerState.qcmStep,
      choice,
    });
  };

  const handleGiveUp = () => {
    if (
      phase !== 'guessing' ||
      !activeRound ||
      activeRound.playerState.isComplete ||
      activeRound.playerState.qcmDone ||
      activeRound.playerState.gaveUp
    ) {
      return;
    }
    if (qcmFlashTimerRef.current !== null) {
      window.clearTimeout(qcmFlashTimerRef.current);
      qcmFlashTimerRef.current = null;
    }
    setQcmFeedback(null);
    setQcmWaiting(false);
    setFreeFeedback(null);
    setActiveRound((prev) =>
      prev && prev.roundIndex === activeRound.roundIndex
        ? {
            ...prev,
            playerState: {
              ...prev.playerState,
              gaveUp: true,
            },
          }
        : prev
    );
    client.send({
      type: 'player:give_up',
      roundIndex: activeRound.roundIndex,
    });
  };

  const handleLeave = () => {
    client.disconnect();
    setJoinedRoomCode(null);
    onBackHome();
  };

  const myTheme = getSalonColor(colorId);

  // 1. JOIN FORM (Not yet joined or explicitly back in join form)
  if (!joinedRoomCode) {
    return (
      <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
        <div className="mx-auto flex w-full max-w-md flex-col px-5 py-7 sm:py-10">
          <div className="mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Accueil</span>
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Manette Téléphone</span>
            </span>
          </div>

          <header className="mb-6 space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Rejoindre un salon
            </h1>
            <p className="text-sm text-zinc-400">
              Entre le code à 4 caractères affiché sur l’écran principal pour
              jouer depuis ton téléphone (sans son ici).
            </p>
          </header>

          {(formError || client.errorMessage) && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-sm text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{formError || client.errorMessage}</span>
            </div>
          )}

          <form
            onSubmit={handleJoinSubmit}
            className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-[#14161B] p-5 sm:p-6"
          >
            {/* Room Code */}
            <div>
              <label
                htmlFor="salon-room-code-input"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Code de salle (4 caractères)
              </label>
              <input
                id="salon-room-code-input"
                type="text"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={4}
                value={roomCodeInput}
                onChange={(e) =>
                  setRoomCodeInput(normalizeRoomCode(e.target.value))
                }
                placeholder="EX : K7P2"
                className="min-h-[54px] w-full rounded-xl border border-white/15 bg-[#090A0D] px-4 text-center font-mono text-2xl font-bold tracking-[0.35em] text-white uppercase placeholder:tracking-normal placeholder:text-base placeholder:font-normal placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Pseudo */}
            <div>
              <label
                htmlFor="salon-pseudo-input"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Ton pseudo
              </label>
              <input
                id="salon-pseudo-input"
                type="text"
                maxLength={16}
                autoComplete="nickname"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                placeholder="Ex : Mehdi, Sara, Koba..."
                className="min-h-[48px] w-full rounded-xl border border-white/15 bg-[#090A0D] px-4 text-base text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Color Selection */}
            <div>
              <span className="mb-2 block text-xs font-medium text-zinc-300">
                Couleur
              </span>
              <div
                className="grid grid-cols-6 gap-2"
                role="radiogroup"
                aria-label="Couleur du joueur"
              >
                {SALON_COLORS.map((c) => {
                  const active = colorId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={c.label}
                      onClick={() => setColorId(c.id)}
                      className={`flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border transition-transform active:scale-95 ${
                        active
                          ? `${c.borderClass} ${c.badgeBgClass} ring-2 ring-white/40`
                          : 'border-white/10 bg-[#090A0D] hover:border-white/25'
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full ${c.bgClass}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Avatar Icon Selection */}
            <div>
              <span className="mb-2 block text-xs font-medium text-zinc-300">
                Avatar
              </span>
              <div
                className="grid grid-cols-6 gap-2"
                role="radiogroup"
                aria-label="Avatar du joueur"
              >
                {SALON_AVATAR_ICONS.map((av) => {
                  const active = avatarId === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={av.label}
                      onClick={() => setAvatarId(av.id)}
                      className={`flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border transition-all ${
                        active
                          ? `${myTheme.borderClass} ${myTheme.badgeBgClass} ring-2 ring-white/30`
                          : 'border-white/10 bg-[#090A0D] opacity-65 hover:opacity-100'
                      }`}
                    >
                      <SalonAvatar colorId={colorId} avatarId={av.id} size="sm" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={client.status === 'connecting'}
              className="mt-1 inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3 text-base font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-wait disabled:bg-emerald-500/60"
            >
              {client.status === 'connecting' ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>Connexion au salon…</span>
                </>
              ) : (
                <span>Rejoindre</span>
              )}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // 2. DISCONNECTED / RECONNECT BANNER OVERLAY (if connection drops mid-session)
  const isDisconnected =
    client.status === 'disconnected' || client.status === 'error';

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-md flex-col px-4 py-5 sm:px-5 sm:py-7">
        {/* Compact Phone Top Strip */}
        <header className="mb-4 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <SalonAvatar colorId={colorId} avatarId={avatarId} size="sm" />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">
                {pseudo.trim() || 'Joueur'}
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                <span>Salon {joinedRoomCode}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    isDisconnected ? 'text-rose-400' : 'text-emerald-400'
                  }
                >
                  {isDisconnected ? 'Déconnecté' : 'Connecté'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] text-zinc-500">Score</div>
              <div
                data-testid="phone-score"
                className="font-mono text-base font-bold tabular-nums text-amber-400"
              >
                {personalScore} pts
              </div>
            </div>
            <button
              type="button"
              onClick={handleLeave}
              aria-label="Quitter le salon"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 text-zinc-400 hover:border-white/25 hover:text-white"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Disconnected Alert with One-Tap Reconnect */}
        {isDisconnected && (
          <div
            role="alert"
            className="mb-4 flex flex-col gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/35 p-4"
          >
            <div className="flex items-start gap-2.5 text-sm text-rose-200">
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>
                {client.errorMessage ||
                  'Connexion interrompue avec l’écran principal.'}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={client.reconnect}
                className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Se reconnecter</span>
              </button>
              <button
                type="button"
                onClick={handleLeave}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white"
              >
                Quitter
              </button>
            </div>
          </div>
        )}

        {/* PHASE: LOBBY WAITING */}
        {phase === 'lobby' && (
          <section
            data-testid="phone-lobby-waiting"
            className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-[#14161B] p-6 text-center"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/35">
              <Wifi className="h-7 w-7" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wide text-emerald-400">
                Connecté au salon {joinedRoomCode}
              </p>
              <h1 className="text-xl font-bold text-white">
                En attente que l’hôte lance la partie…
              </h1>
              <p className="text-xs text-zinc-400">
                L’audio sortira uniquement sur l’écran principal. Prépare tes
                doigts ici !
              </p>
            </div>

            {configSummary && (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-white/[0.06] bg-[#0D0F13] px-4 py-3 text-xs text-zinc-300">
                <DifficultyBadge
                  difficulty={configSummary.difficulty}
                  showMultiplier
                />
                <span>
                  {configSummary.filterLabel} ·{' '}
                  {configSummary.answerMode === 'free' ? 'Saisie libre' : 'QCM'} ·{' '}
                  {configSummary.trackCount} pistes · {configSummary.timerSeconds}s
                </span>
              </div>
            )}

            <div className="border-t border-white/[0.08] pt-4 text-left">
              <div className="mb-2.5 flex items-center justify-between text-xs text-zinc-400">
                <span>Joueurs dans le salon</span>
                <span className="font-mono tabular-nums">{players.length} / 6</span>
              </div>
              <ul className="flex flex-wrap gap-2">
                {players.map((p) => {
                  const theme = getSalonColor(p.colorId);
                  return (
                    <li
                      key={p.playerId}
                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${theme.borderClass} ${theme.badgeBgClass} text-white`}
                    >
                      <SalonAvatar
                        colorId={p.colorId}
                        avatarId={p.avatarId}
                        size="sm"
                      />
                      <span>{p.name}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}

        {/* PHASE: HOST LOADING TRACKS */}
        {phase === 'loading' && (
          <section className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-[#14161B] p-8 text-center">
            <Loader2
              className="h-9 w-9 animate-spin text-emerald-400"
              aria-hidden="true"
            />
            <h1 className="text-lg font-bold text-white">
              Préparation de la partie…
            </h1>
            <p className="text-sm text-zinc-400">{loadingMessage}</p>
          </section>
        )}

        {/* PHASE: ACTIVE GUESSING CONTROLLER */}
        {phase === 'guessing' && activeRound && (
          <section
            data-testid="phone-controller"
            className="flex flex-col gap-4"
          >
            {/* Round Number & Synced Timer */}
            <div className="rounded-2xl border border-white/10 bg-[#14161B] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-zinc-300">
                    Manche {activeRound.roundIndex + 1} / {activeRound.totalRounds}
                  </span>
                  <DifficultyBadge
                    difficulty={activeRound.difficulty}
                    showMultiplier
                  />
                  {activeRound.timeLeft <= 5 && (
                    <span className="text-[11px] font-semibold text-rose-400">
                      · Temps presque écoulé
                    </span>
                  )}
                </div>
                <span
                  data-testid="phone-timer"
                  className={`font-mono text-lg font-bold tabular-nums ${
                    activeRound.timeLeft <= 5
                      ? 'text-rose-400'
                      : activeRound.timeLeft <= 10
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {Math.ceil(activeRound.timeLeft)} s
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-colors ${
                    activeRound.timeLeft <= 5
                      ? 'bg-rose-500'
                      : activeRound.timeLeft <= 10
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                  }`}
                  style={{
                    width: '100%',
                    transform: `scaleX(${Math.max(
                      0,
                      Math.min(1, activeRound.timeLeft / activeRound.timerSeconds)
                    )})`,
                    transformOrigin: 'left',
                  }}
                />
              </div>
            </div>

            {/* Feat Banner (hidden in Legend mode) */}
            {activeRound.featCount > 0 && activeRound.difficulty !== 'legend' && (
              <div
                data-testid="feat-detected-banner"
                className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs"
              >
                <span className="inline-flex items-center gap-1.5 font-bold tracking-wider text-amber-300">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  FEAT DÉTECTÉ
                </span>
                <span className="font-medium text-amber-200/90">
                  1 principal + {activeRound.featCount} feat
                  {activeRound.featCount > 1 ? 's' : ''}
                </span>
              </div>
            )}

            {/* FREE-TEXT CONTROLLER */}
            {activeRound.answerMode === 'free' && (
              <div className="flex flex-col gap-4">
                {/* Personal Discovery Slots */}
                <div className="grid grid-cols-1 gap-2 rounded-2xl border border-white/[0.08] bg-[#14161B] p-4">
                  <div
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                      activeRound.playerState.foundMainArtist
                        ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-100'
                        : 'border-white/[0.07] bg-[#0D0F13] text-zinc-400'
                    }`}
                  >
                    <span className="font-medium">
                      {activeRound.playerState.foundMainArtist
                        ? activeRound.playerState.foundMainArtistName || 'Artiste trouvé'
                        : 'Artiste principal'}
                    </span>
                    <span className="font-mono text-xs font-semibold">
                      {activeRound.playerState.foundMainArtist ? '+100' : '100 pts'}
                    </span>
                  </div>

                  {activeRound.featCount > 0 &&
                    (activeRound.difficulty !== 'legend' ||
                      activeRound.playerState.foundFeaturedArtists.length > 0) && (
                      <div
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                          activeRound.playerState.foundFeaturedArtists.length >=
                          activeRound.featCount
                            ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-100'
                            : activeRound.playerState.foundFeaturedArtists.length > 0
                              ? 'border-amber-400/45 bg-amber-500/10 text-amber-100'
                              : 'border-amber-400/20 bg-[#0D0F13] text-zinc-400'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {activeRound.playerState.foundFeaturedArtists.length > 0
                            ? activeRound.playerState.foundFeaturedArtists.join(', ')
                            : `Featuring (${activeRound.featCount})`}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-semibold">
                          {activeRound.playerState.foundFeaturedArtists.length}/
                          {activeRound.featCount}
                        </span>
                      </div>
                    )}

                  <div
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                      activeRound.playerState.foundTitle
                        ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-100'
                        : 'border-white/[0.07] bg-[#0D0F13] text-zinc-400'
                    }`}
                  >
                    <span className="font-medium">
                      {activeRound.playerState.foundTitle
                        ? activeRound.playerState.foundTitleName || 'Titre trouvé'
                        : 'Titre du son'}
                    </span>
                    <span className="font-mono text-xs font-semibold">
                      {activeRound.playerState.foundTitle ? '+100' : '100 pts'}
                    </span>
                  </div>
                </div>

                {activeRound.playerState.gaveUp ? (
                  <div
                    data-testid="phone-gave-up-status"
                    className="rounded-2xl border border-rose-500/25 bg-[#14161B] p-6 text-center"
                  >
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
                      <Flag className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-bold text-white">
                      Manche abandonnée — en attente des autres joueurs...
                    </h2>
                    <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-amber-300">
                      {activeRound.playerState.roundPoints > 0
                        ? `+${activeRound.playerState.roundPoints} pts conservés sur cette manche`
                        : '0 pt sur cette manche'}
                    </p>
                    <p
                      data-testid="phone-ready-count"
                      className="mt-2.5 font-mono text-xs font-medium text-zinc-400 tabular-nums"
                    >
                      {activeRound.readyCount} / {activeRound.connectedCount}{' '}
                      {activeRound.connectedCount > 1
                        ? 'joueurs prêts'
                        : 'joueur prêt'}
                    </p>
                  </div>
                ) : activeRound.playerState.isComplete ? (
                  <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center">
                    <Check
                      className="mx-auto mb-2 h-8 w-8 text-emerald-400"
                      aria-hidden="true"
                    />
                    <h2 className="text-lg font-bold text-white">
                      Combo parfait !
                    </h2>
                    <p className="mt-1 font-mono text-sm font-semibold text-emerald-300">
                      +{activeRound.playerState.roundPoints} pts enregistrés
                    </p>
                    <p className="mt-2 text-xs text-zinc-400">
                      En attente des autres joueurs…
                    </p>
                    <p
                      data-testid="phone-ready-count"
                      className="mt-1.5 font-mono text-xs font-medium text-zinc-400 tabular-nums"
                    >
                      {activeRound.readyCount} / {activeRound.connectedCount}{' '}
                      {activeRound.connectedCount > 1
                        ? 'joueurs prêts'
                        : 'joueur prêt'}
                    </p>
                  </div>
                ) : (
                  <>
                    <form
                      onSubmit={handleFreeGuessSubmit}
                      className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#14161B] p-4"
                    >
                      <label
                        htmlFor="phone-free-input"
                        className="text-xs font-medium text-zinc-300"
                      >
                        {activeRound.difficulty === 'legend'
                          ? 'Tape l’artiste, le feat ou le titre (1 faute max, alias acceptés)'
                          : 'Tape l’artiste, le feat ou le titre'}
                      </label>
                      <input
                        ref={inputRef}
                        id="phone-free-input"
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        value={guessText}
                        onChange={(e) => setGuessText(e.target.value)}
                        placeholder="Ex : Ninho, B2O, Madrina..."
                        className="min-h-[50px] w-full rounded-xl border border-white/15 bg-[#090A0D] px-4 text-base text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-base font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>Valider</span>
                      </button>

                      {freeFeedback && (
                        <p
                          role="status"
                          className={`text-center text-xs font-medium ${
                            freeFeedback.tone === 'success'
                              ? 'text-emerald-400'
                              : freeFeedback.tone === 'error'
                                ? 'text-rose-400'
                                : 'text-zinc-400'
                          }`}
                        >
                          {freeFeedback.message}
                        </p>
                      )}
                    </form>

                    {/* Clearly separated discreet Give Up button */}
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        data-testid="phone-give-up-btn"
                        onClick={handleGiveUp}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#14161B] px-5 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Abandonner</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* QCM CONTROLLER */}
            {activeRound.answerMode === 'qcm' && activeRound.qcmQuestions && (
              <div className="flex flex-col gap-4">
                <div className="rounded-2xl border border-white/10 bg-[#14161B] p-4">
                  {activeRound.playerState.gaveUp ? (
                    <div
                      data-testid="phone-gave-up-status"
                      className="py-5 text-center"
                    >
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
                        <Flag className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <h2 className="text-base font-bold text-white">
                        Manche abandonnée — en attente des autres joueurs...
                      </h2>
                      <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-amber-300">
                        {activeRound.playerState.roundPoints > 0
                          ? `+${activeRound.playerState.roundPoints} pts conservés sur cette manche`
                          : '0 pt sur cette manche'}
                      </p>
                      <p
                        data-testid="phone-ready-count"
                        className="mt-2.5 font-mono text-xs font-medium text-zinc-400 tabular-nums"
                      >
                        {activeRound.readyCount} / {activeRound.connectedCount}{' '}
                        {activeRound.connectedCount > 1
                          ? 'joueurs prêts'
                          : 'joueur prêt'}
                      </p>
                    </div>
                  ) : activeRound.playerState.qcmDone ? (
                    <div className="py-6 text-center">
                      <Check
                        className="mx-auto mb-2 h-8 w-8 text-emerald-400"
                        aria-hidden="true"
                      />
                      <h2 className="text-lg font-bold text-white">
                        Réponses envoyées !
                      </h2>
                      <p className="mt-1 font-mono text-sm font-semibold text-amber-300">
                        +{activeRound.playerState.roundPoints} pts sur cette manche
                      </p>
                      <p className="mt-2 text-xs text-zinc-400">
                        Regarde l’écran principal pour la révélation…
                      </p>
                      <p
                        data-testid="phone-ready-count"
                        className="mt-1.5 font-mono text-xs font-medium text-zinc-400 tabular-nums"
                      >
                        {activeRound.readyCount} / {activeRound.connectedCount}{' '}
                        {activeRound.connectedCount > 1
                          ? 'joueurs prêts'
                          : 'joueur prêt'}
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const step = activeRound.playerState.qcmStep;
                      const totalSteps = activeRound.featCount > 0 ? 3 : 2;
                      const stepNum =
                        step === 'artist' ? 1 : step === 'feat' ? 2 : totalSteps;
                      const choices =
                        step === 'artist'
                          ? activeRound.qcmQuestions.artistChoices
                          : step === 'feat'
                            ? activeRound.qcmQuestions.featChoices
                            : activeRound.qcmQuestions.titleChoices;

                      return (
                        <div className="flex flex-col gap-3">
                          <div className="flex items-center justify-between text-xs text-zinc-400">
                            <span>
                              Étape {stepNum} / {totalSteps}
                            </span>
                            <span className="font-mono text-emerald-400">
                              +{activeRound.playerState.roundPoints} pts
                            </span>
                          </div>
                          <h2 className="text-base font-bold text-white">
                            {step === 'artist'
                              ? "1. Qui est l'artiste principal ?"
                              : step === 'feat'
                                ? '2. Qui est en featuring ?'
                                : `${stepNum}. Quel est le titre du son ?`}
                          </h2>

                          <div className="grid grid-cols-1 gap-2.5">
                            {choices.map((choice) => {
                              let btnClass =
                                'border-white/12 bg-[#0D0F13] text-white active:scale-[0.98] hover:border-emerald-500/60';
                              if (qcmFeedback && qcmFeedback.step === step) {
                                if (choice === qcmFeedback.correctAnswer) {
                                  btnClass =
                                    'border-emerald-500 bg-emerald-500/20 text-emerald-100';
                                } else if (choice === qcmFeedback.picked) {
                                  btnClass =
                                    'border-rose-500 bg-rose-500/20 text-rose-100';
                                } else {
                                  btnClass =
                                    'border-white/[0.05] bg-[#0D0F13]/50 text-zinc-500';
                                }
                              }
                              return (
                                <button
                                  key={choice}
                                  type="button"
                                  disabled={qcmWaiting || qcmFeedback !== null}
                                  onClick={() => handleQcmChoiceClick(choice)}
                                  className={`flex min-h-[58px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-base font-semibold transition-all ${btnClass}`}
                                >
                                  <span className="truncate">{choice}</span>
                                  {qcmFeedback &&
                                    choice === qcmFeedback.correctAnswer && (
                                      <Check className="h-5 w-5 shrink-0 text-emerald-400" />
                                    )}
                                  {qcmFeedback &&
                                    choice === qcmFeedback.picked &&
                                    !qcmFeedback.isCorrect && (
                                      <X className="h-5 w-5 shrink-0 text-rose-400" />
                                    )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>

                {/* Clearly separated discreet Give Up button for QCM */}
                {!activeRound.playerState.gaveUp && !activeRound.playerState.qcmDone && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      data-testid="phone-give-up-btn"
                      onClick={handleGiveUp}
                      className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#14161B] px-5 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Abandonner</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* PHASE: BETWEEN-ROUND RESULT */}
        {phase === 'revealed' && revealData && (
          <section
            data-testid="phone-round-result"
            className="flex flex-col gap-4 rounded-2xl border border-emerald-500/35 bg-[#14161B] p-6 text-center"
          >
            <div className="space-y-1">
              <div className="text-xs font-medium text-zinc-400">
                Fin de la manche {revealData.roundIndex + 1} /{' '}
                {revealData.totalRounds}
              </div>
              <div className="font-mono text-3xl font-bold tabular-nums text-emerald-400">
                +{revealData.yourPoints} pts —{' '}
                {formatOrdinalFr(revealData.yourPosition)} !
              </div>
              {revealData.isFullCombo && (
                <div className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-amber-300">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Combo parfait !</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0D0F13] p-4 text-left">
              <div className="text-base font-bold text-white">
                {revealData.track.rawTrackName}
              </div>
              <div className="mt-0.5 text-sm text-zinc-300">
                {revealData.track.mainArtist}
                {revealData.track.featuredArtists.length > 0 && (
                  <span className="text-amber-300">
                    {' '}
                    feat. {revealData.track.featuredArtists.join(', ')}
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-zinc-500">
                {revealData.track.albumName}
              </div>
            </div>

            <p className="text-xs text-zinc-400">
              En attente que l’hôte passe à la piste suivante…
            </p>
          </section>
        )}

        {/* PHASE: FINAL PODIUM ON PHONE */}
        {phase === 'gameover' && gameOverData && (
          <section
            data-testid="phone-game-over"
            className="flex flex-col gap-5 rounded-2xl border border-amber-400/35 bg-[#14161B] p-6 text-center"
          >
            {gameOverData.isJamalUnlocked ? (
              <JamalEasterEggBanner compact />
            ) : (
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/35">
                <Trophy className="h-7 w-7" aria-hidden="true" />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-amber-300">
                <span>Classement final</span>
                <DifficultyBadge
                  difficulty={gameOverData.difficulty}
                  showMultiplier
                />
              </div>
              <h1 className="text-3xl font-bold text-white">
                {formatOrdinalFr(gameOverData.yourPosition)} place !
              </h1>
              <div className="font-mono text-xl font-bold tabular-nums text-emerald-400">
                {gameOverData.yourTotalScore} pts
              </div>
              <div className="pt-1 text-xs text-zinc-400">
                {gameOverData.isJamalUnlocked ? (
                  <div className="flex justify-center">
                    <JamalBadge size="md" />
                  </div>
                ) : (
                  <>Certification : {gameOverData.yourRankTitle}</>
                )}
              </div>
            </div>

            {/* Compact Leaderboard */}
            <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0D0F13] text-left">
              {gameOverData.leaderboard.map((entry) => (
                <li
                  key={entry.playerId}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm ${
                    entry.playerId === client.playerId
                      ? 'bg-emerald-500/10 font-semibold text-white'
                      : 'text-zinc-300'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-6 shrink-0 font-mono text-xs text-amber-300">
                      {formatOrdinalFr(entry.position)}
                    </span>
                    <SalonAvatar
                      colorId={entry.colorId}
                      avatarId={entry.avatarId}
                      size="sm"
                    />
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="truncate">{entry.name}</span>
                      {entry.isJamalUnlocked && <JamalBadge size="sm" />}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-emerald-400">
                    {entry.totalScore} pts
                  </span>
                </li>
              ))}
            </ul>

            <p className="text-xs text-zinc-400">
              L’hôte peut lancer une revanche depuis l’écran principal.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
