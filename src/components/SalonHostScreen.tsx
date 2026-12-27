import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Copy,
  Disc3,
  Flag,
  Flame,
  Home,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Trophy,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import vinylFallbackImg from '../assets/images/vinyl_sleeve_fallback_1798327203727.jpg';
import {
  AudioPlaybackProfile,
  getDifficultyMeta,
  pickAudioPlaybackProfile,
} from '../game/difficulty';
import {
  LoadedSessionPool,
  LoadProgress,
  loadTracksForSession,
} from '../game/itunesClient';
import { buildQcmQuestions } from '../game/qcm';
import {
  ClientToHostMessage,
  formatOrdinalFr,
  getSalonColor,
  HostToClientMessage,
  MAX_SALON_PLAYERS,
  SalonConfigSummary,
  SalonLeaderboardEntry,
  SalonPhase,
  SalonPlayerRoundState,
  SalonRevealedTrack,
} from '../game/salonProtocol';
import {
  applySalonFreeGuess,
  applySalonGiveUp,
  applySalonQcmAnswer,
  areAllConnectedPlayersComplete,
  buildRoundActivities,
  buildSalonLeaderboard,
  commitSalonRound,
  createInitialSalonRoundState,
  getSalonReadyCounts,
  markSalonPlayerConnection,
  resetPlayersForReplay,
  SalonPlayerRecord,
  toPublicPlayers,
  upsertSalonPlayer,
} from '../game/salonState';
import { calculateRank } from '../game/scoring';
import { playComboChime, playHitChime } from '../game/soundFx';
import { DifficultyBadge } from './DifficultyBadge';
import { JamalBadge, JamalEasterEggBanner } from './JamalEasterEggBanner';
import { GameConfig, NormalizedTrack, QcmRoundQuestions } from '../game/types';
import { SalonPeerConnection, useSalonHostPeer } from '../hooks/useSalonPeer';
import { SingleAudioController } from '../hooks/useSingleAudio';
import { Equalizer } from './Equalizer';
import { SalonAvatar } from './SalonAvatar';

interface SalonHostScreenProps {
  config: GameConfig;
  audio: SingleAudioController;
  onRecordScore?: (topScore: number) => void;
  onBackToConfig: () => void;
  onExitHome: () => void;
}

function getFilterLabel(config: GameConfig): string {
  switch (config.filterMode) {
    case 'all':
      return 'Tous les 34 artistes';
    case 'trending':
      return 'Tendances & TikTok FR';
    case 'feats':
      return 'Mode Feats uniquement';
    case 'new_wave':
      return 'Nouvelle Vague & Rue';
    case 'classics':
      return "Classiques & Têtes d'affiche";
    case 'manual':
      return `${config.selectedArtists.length} artiste${
        config.selectedArtists.length > 1 ? 's' : ''
      } choisi${config.selectedArtists.length > 1 ? 's' : ''}`;
  }
}

function toRevealedTrack(track: NormalizedTrack): SalonRevealedTrack {
  return {
    rawTrackName: track.rawTrackName,
    cleanTitle: track.cleanTitle,
    mainArtist: track.mainArtist,
    featuredArtists: track.featuredArtists,
    albumName: track.albumName,
    artworkUrl: track.artworkUrl,
    releaseYear: track.releaseYear,
  };
}

function formatAudioSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function SalonHostScreen({
  config,
  audio,
  onRecordScore,
  onBackToConfig,
  onExitHome,
}: SalonHostScreenProps) {
  const [phase, setPhase] = useState<SalonPhase>('lobby');
  const [players, setPlayers] = useState<SalonPlayerRecord[]>([]);
  const [sessionPool, setSessionPool] = useState<LoadedSessionPool | null>(null);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [roundIndex, setRoundIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number>(config.timerSeconds);
  const [roundStates, setRoundStates] = useState<
    Record<string, SalonPlayerRoundState>
  >({});
  const [qcmQuestions, setQcmQuestions] = useState<QcmRoundQuestions | null>(
    null
  );
  const [leaderboard, setLeaderboard] = useState<SalonLeaderboardEntry[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [coverBroken, setCoverBroken] = useState(false);

  // Destructure stable audio methods so effects/callbacks never re-run on timeupdate ticks
  const {
    playTrack,
    setLoop,
    clearClipLimit,
    stopAudio,
    unlockAudio,
    togglePlayPause,
  } = audio;

  const configSummary = useMemo<SalonConfigSummary>(
    () => ({
      filterLabel: getFilterLabel(config),
      answerMode: config.answerMode,
      difficulty: config.difficulty,
      trackCount: config.trackCount,
      timerSeconds: config.timerSeconds,
    }),
    [config]
  );

  const currentPlaybackProfileRef = useRef<AudioPlaybackProfile>({
    startOffsetSec: 0,
    maxListenDurationSec: null,
    shouldLoopWhileGuessing: true,
  });

  // Authoritative refs to avoid stale closures in WebRTC listeners & timer
  const phaseRef = useRef<SalonPhase>(phase);
  phaseRef.current = phase;
  const playersRef = useRef<SalonPlayerRecord[]>(players);
  playersRef.current = players;
  const sessionPoolRef = useRef<LoadedSessionPool | null>(sessionPool);
  sessionPoolRef.current = sessionPool;
  const roundIndexRef = useRef<number>(roundIndex);
  roundIndexRef.current = roundIndex;
  const timeLeftRef = useRef<number>(timeLeft);
  timeLeftRef.current = timeLeft;
  const roundStatesRef = useRef<Record<string, SalonPlayerRoundState>>(
    roundStates
  );
  roundStatesRef.current = roundStates;
  const qcmQuestionsRef = useRef<QcmRoundQuestions | null>(qcmQuestions);
  qcmQuestionsRef.current = qcmQuestions;
  const leaderboardRef = useRef<SalonLeaderboardEntry[]>(leaderboard);
  leaderboardRef.current = leaderboard;
  const configSummaryRef = useRef<SalonConfigSummary>(configSummary);
  configSummaryRef.current = configSummary;
  const configRef = useRef<GameConfig>(config);
  configRef.current = config;
  const roomCodeRef = useRef<string>('');
  const revealedCommittedRef = useRef<boolean>(false);
  const recentlyPlayedRef = useRef<Set<number>>(new Set());
  const loadRequestIdRef = useRef<number>(0);

  // Forward declarations via refs so callbacks stay stable
  const sendToConnectionRef = useRef<
    (conn: SalonPeerConnection, msg: HostToClientMessage) => void
  >(() => {});
  const sendToPlayerRef = useRef<
    (playerId: string, msg: HostToClientMessage) => void
  >(() => {});
  const broadcastRef = useRef<(msg: HostToClientMessage) => void>(() => {});
  const revealCurrentRoundRef = useRef<(skipped: boolean) => void>(() => {});

  const currentTrack: NormalizedTrack | null =
    sessionPool?.selectedTracks[roundIndex] ?? null;

  const revealCurrentRound = useCallback(
    (skipped: boolean) => {
      if (revealedCommittedRef.current) return;
      const pool = sessionPoolRef.current;
      if (!pool) return;
      const track = pool.selectedTracks[roundIndexRef.current];
      if (!track) return;

      revealedCommittedRef.current = true;
      phaseRef.current = 'revealed';
      setPhase('revealed');

      const { updatedPlayers, leaderboard: nextBoard } = commitSalonRound({
        players: playersRef.current,
        roundStates: roundStatesRef.current,
        track,
        totalTime: configRef.current.timerSeconds,
        skipped,
        difficulty: configRef.current.difficulty,
      });

      playersRef.current = updatedPlayers;
      setPlayers(updatedPlayers);
      leaderboardRef.current = nextBoard;
      setLeaderboard(nextBoard);

      playHitChime(0.5);

      const revealedTrack = toRevealedTrack(track);
      const totalRounds = pool.selectedTracks.length;

      for (const entry of nextBoard) {
        const playerRecord = updatedPlayers.find(
          (p) => p.playerId === entry.playerId
        );
        const lastOutcome =
          playerRecord?.roundOutcomes[playerRecord.roundOutcomes.length - 1];
        sendToPlayerRef.current(entry.playerId, {
          type: 'host:round_reveal',
          roundIndex: roundIndexRef.current,
          totalRounds,
          track: revealedTrack,
          leaderboard: nextBoard,
          yourPoints: entry.lastRoundPoints,
          yourTotalScore: entry.totalScore,
          yourPosition: entry.position,
          isFullCombo: lastOutcome?.breakdown.isFullCombo ?? false,
        });
      }
    },
    []
  );
  revealCurrentRoundRef.current = revealCurrentRound;

  const handleClientMessage = useCallback(
    (
      conn: SalonPeerConnection,
      msg: ClientToHostMessage,
      bindPlayer: (playerId: string) => void
    ) => {
      if (msg.type === 'player:join') {
        const result = upsertSalonPlayer(playersRef.current, {
          playerId: msg.playerId,
          name: msg.name,
          colorId: msg.colorId,
          avatarId: msg.avatarId,
        });

        if (result.error || !result.player) {
          sendToConnectionRef.current(conn, {
            type: 'host:error',
            reason: result.error ?? 'invalid_name',
            message:
              result.error === 'room_full'
                ? `Ce salon est complet (${MAX_SALON_PLAYERS} joueurs maximum).`
                : 'Pseudo invalide. Entre au moins 1 caractère.',
          });
          return;
        }

        bindPlayer(result.player.playerId);
        playersRef.current = result.players;
        setPlayers(result.players);

        const publicPlayers = toPublicPlayers(result.players);
        const currentPhase = phaseRef.current;

        sendToConnectionRef.current(conn, {
          type: 'host:welcome',
          roomCode: roomCodeRef.current,
          phase: currentPhase,
          configSummary: configSummaryRef.current,
          player: {
            playerId: result.player.playerId,
            name: result.player.name,
            colorId: result.player.colorId,
            avatarId: result.player.avatarId,
            connected: true,
            totalScore: result.player.totalScore,
          },
          players: publicPlayers,
        });

        if (currentPhase === 'lobby') {
          broadcastRef.current({
            type: 'host:lobby_update',
            players: publicPlayers,
            configSummary: configSummaryRef.current,
          });
        } else if (currentPhase === 'loading') {
          sendToConnectionRef.current(conn, {
            type: 'host:loading',
            message: 'Chargement des extraits audio Rap FR…',
          });
        } else if (currentPhase === 'guessing' && sessionPoolRef.current) {
          const track =
            sessionPoolRef.current.selectedTracks[roundIndexRef.current];
          if (track) {
            const existingState =
              roundStatesRef.current[result.player.playerId] ??
              createInitialSalonRoundState();
            const nextRoundStates = {
              ...roundStatesRef.current,
              [result.player.playerId]: existingState,
            };
            roundStatesRef.current = nextRoundStates;
            setRoundStates(nextRoundStates);

            const { readyCount, connectedCount } = getSalonReadyCounts(
              result.players,
              nextRoundStates
            );

            sendToConnectionRef.current(conn, {
              type: 'host:round_start',
              roundIndex: roundIndexRef.current,
              totalRounds: sessionPoolRef.current.selectedTracks.length,
              timerSeconds: configRef.current.timerSeconds,
              timeLeft: timeLeftRef.current,
              answerMode: configRef.current.answerMode,
              difficulty: configRef.current.difficulty,
              featCount: track.featuredArtists.length,
              qcmQuestions: qcmQuestionsRef.current,
              playerState: existingState,
              totalScore: result.player.totalScore,
              readyCount,
              connectedCount,
            });

            broadcastRef.current({
              type: 'host:ready_sync',
              roundIndex: roundIndexRef.current,
              readyCount,
              connectedCount,
            });
          }
        } else if (currentPhase === 'revealed' && sessionPoolRef.current) {
          const track =
            sessionPoolRef.current.selectedTracks[roundIndexRef.current];
          const entry = leaderboardRef.current.find(
            (e) => e.playerId === result.player!.playerId
          );
          if (track) {
            sendToConnectionRef.current(conn, {
              type: 'host:round_reveal',
              roundIndex: roundIndexRef.current,
              totalRounds: sessionPoolRef.current.selectedTracks.length,
              track: toRevealedTrack(track),
              leaderboard: leaderboardRef.current,
              yourPoints: entry?.lastRoundPoints ?? 0,
              yourTotalScore: result.player.totalScore,
              yourPosition: entry?.position ?? 1,
              isFullCombo: false,
            });
          }
        } else if (currentPhase === 'gameover' && sessionPoolRef.current) {
          const entry = leaderboardRef.current.find(
            (e) => e.playerId === result.player!.playerId
          );
          sendToConnectionRef.current(conn, {
            type: 'host:game_over',
            leaderboard: leaderboardRef.current,
            yourPosition: entry?.position ?? 1,
            yourTotalScore: result.player.totalScore,
            yourRankTitle:
              entry?.rankTitle ??
              calculateRank(result.player.totalScore, result.player.roundOutcomes)
                .title,
            isJamalUnlocked: Boolean(entry?.isJamalUnlocked),
            difficulty: configRef.current.difficulty,
            totalTracks: sessionPoolRef.current.selectedTracks.length,
          });
        }
      }
    },
    []
  );

  // Keep a direct conn -> playerId map inside component for fast sender lookup
  const connToPlayerIdRef = useRef<Map<SalonPeerConnection, string>>(new Map());

  const handleMessageWithLookup = useCallback(
    (
      conn: SalonPeerConnection,
      msg: ClientToHostMessage,
      bindPlayer: (playerId: string) => void
    ) => {
      if (msg.type === 'player:join') {
        const wrappedBind = (playerId: string) => {
          connToPlayerIdRef.current.set(conn, playerId);
          bindPlayer(playerId);
        };
        handleClientMessage(conn, msg, wrappedBind);
        return;
      }

      if (msg.type === 'player:ping') return;

      const playerId = connToPlayerIdRef.current.get(conn);
      if (!playerId) return;
      if (phaseRef.current !== 'guessing' || !sessionPoolRef.current) return;
      if (msg.roundIndex !== roundIndexRef.current) return;

      const track =
        sessionPoolRef.current.selectedTracks[roundIndexRef.current];
      if (!track) return;

      const currentState =
        roundStatesRef.current[playerId] ?? createInitialSalonRoundState();

      if (msg.type === 'player:guess_free' && configRef.current.answerMode === 'free') {
        const res = applySalonFreeGuess({
          guessText: msg.text,
          track,
          currentState,
          timeLeft: timeLeftRef.current,
          totalTime: configRef.current.timerSeconds,
          difficulty: configRef.current.difficulty,
        });

        const nextRoundStates = {
          ...roundStatesRef.current,
          [playerId]: res.nextState,
        };
        roundStatesRef.current = nextRoundStates;
        setRoundStates(nextRoundStates);

        if (res.matchedAny) {
          if (res.nextState.isComplete) {
            playComboChime(0.7);
          } else {
            playHitChime(0.65);
          }
        }

        sendToPlayerRef.current(playerId, {
          type: 'host:guess_feedback',
          roundIndex: roundIndexRef.current,
          matchedAny: res.matchedAny,
          alreadyFound: res.alreadyFound,
          matchedLabels: res.matchedLabels,
          playerState: res.nextState,
        });

        if (res.nextState.isComplete) {
          const { readyCount, connectedCount } = getSalonReadyCounts(
            playersRef.current,
            nextRoundStates
          );
          broadcastRef.current({
            type: 'host:ready_sync',
            roundIndex: roundIndexRef.current,
            readyCount,
            connectedCount,
          });
        }

        if (
          areAllConnectedPlayersComplete(playersRef.current, nextRoundStates)
        ) {
          revealCurrentRoundRef.current(false);
        }
        return;
      }

      if (
        msg.type === 'player:answer_qcm' &&
        configRef.current.answerMode === 'qcm' &&
        qcmQuestionsRef.current
      ) {
        const res = applySalonQcmAnswer({
          step: msg.step,
          choice: msg.choice,
          track,
          qcmQuestions: qcmQuestionsRef.current,
          currentState,
          timeLeft: timeLeftRef.current,
          totalTime: configRef.current.timerSeconds,
          difficulty: configRef.current.difficulty,
        });

        const nextRoundStates = {
          ...roundStatesRef.current,
          [playerId]: res.nextState,
        };
        roundStatesRef.current = nextRoundStates;
        setRoundStates(nextRoundStates);

        if (res.isCorrect) {
          if (res.nextState.isComplete) {
            playComboChime(0.7);
          } else {
            playHitChime(0.65);
          }
        }

        sendToPlayerRef.current(playerId, {
          type: 'host:qcm_feedback',
          roundIndex: roundIndexRef.current,
          step: msg.step,
          picked: msg.choice,
          isCorrect: res.isCorrect,
          correctAnswer: res.correctAnswer,
          playerState: res.nextState,
        });

        if (res.nextState.isComplete) {
          const { readyCount, connectedCount } = getSalonReadyCounts(
            playersRef.current,
            nextRoundStates
          );
          broadcastRef.current({
            type: 'host:ready_sync',
            roundIndex: roundIndexRef.current,
            readyCount,
            connectedCount,
          });
        }

        if (
          areAllConnectedPlayersComplete(playersRef.current, nextRoundStates)
        ) {
          // Small delay so the last player sees their QCM flash before reveal
          window.setTimeout(() => {
            if (phaseRef.current === 'guessing') {
              revealCurrentRoundRef.current(false);
            }
          }, 480);
        }
        return;
      }

      if (msg.type === 'player:give_up') {
        const res = applySalonGiveUp({
          track,
          currentState,
          totalTime: configRef.current.timerSeconds,
          difficulty: configRef.current.difficulty,
        });

        const nextRoundStates = res.changed
          ? {
              ...roundStatesRef.current,
              [playerId]: res.nextState,
            }
          : roundStatesRef.current;

        if (res.changed) {
          roundStatesRef.current = nextRoundStates;
          setRoundStates(nextRoundStates);
        }

        const { readyCount, connectedCount } = getSalonReadyCounts(
          playersRef.current,
          nextRoundStates
        );

        sendToPlayerRef.current(playerId, {
          type: 'host:give_up_ack',
          roundIndex: roundIndexRef.current,
          playerState: res.nextState,
          readyCount,
          connectedCount,
        });

        broadcastRef.current({
          type: 'host:ready_sync',
          roundIndex: roundIndexRef.current,
          readyCount,
          connectedCount,
        });

        if (
          areAllConnectedPlayersComplete(playersRef.current, nextRoundStates)
        ) {
          revealCurrentRoundRef.current(false);
        }
      }
    },
    [handleClientMessage]
  );

  const handlePlayerDisconnected = useCallback((playerId: string) => {
    const nextPlayers = markSalonPlayerConnection(
      playersRef.current,
      playerId,
      false
    );
    playersRef.current = nextPlayers;
    setPlayers(nextPlayers);

    if (phaseRef.current === 'lobby') {
      broadcastRef.current({
        type: 'host:lobby_update',
        players: toPublicPlayers(nextPlayers),
        configSummary: configSummaryRef.current,
      });
    } else if (phaseRef.current === 'guessing') {
      const { readyCount, connectedCount } = getSalonReadyCounts(
        nextPlayers,
        roundStatesRef.current
      );
      if (areAllConnectedPlayersComplete(nextPlayers, roundStatesRef.current)) {
        revealCurrentRoundRef.current(false);
      } else {
        broadcastRef.current({
          type: 'host:ready_sync',
          roundIndex: roundIndexRef.current,
          readyCount,
          connectedCount,
        });
      }
    }
  }, []);

  const peer = useSalonHostPeer({
    onMessage: handleMessageWithLookup,
    onPlayerDisconnected: handlePlayerDisconnected,
  });

  roomCodeRef.current = peer.roomCode;
  sendToConnectionRef.current = peer.sendToConnection;
  sendToPlayerRef.current = peer.sendToPlayer;
  broadcastRef.current = peer.broadcast;

  // Ensure Host audio stops ONLY when SalonHostScreen actually unmounts
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const startRound = useCallback(
    (
      index: number,
      pool: LoadedSessionPool,
      currentPlayers: SalonPlayerRecord[]
    ) => {
      const track = pool.selectedTracks[index];
      if (!track) return;

      revealedCommittedRef.current = false;
      setCoverBroken(false);

      const initialStates: Record<string, SalonPlayerRoundState> = {};
      for (const p of currentPlayers) {
        initialStates[p.playerId] = createInitialSalonRoundState();
      }

      const qcm =
        configRef.current.answerMode === 'qcm'
          ? buildQcmQuestions(
              track,
              pool.artistTracksMap,
              pool.allPoolTracks,
              Math.random,
              configRef.current.difficulty
            )
          : null;

      roundIndexRef.current = index;
      setRoundIndex(index);
      timeLeftRef.current = configRef.current.timerSeconds;
      setTimeLeft(configRef.current.timerSeconds);
      roundStatesRef.current = initialStates;
      setRoundStates(initialStates);
      qcmQuestionsRef.current = qcm;
      setQcmQuestions(qcm);
      phaseRef.current = 'guessing';
      setPhase('guessing');

      // Strictly Host-only single audio playback using the exact same previewUrl pipeline as Solo
      const profile = pickAudioPlaybackProfile(configRef.current.difficulty);
      currentPlaybackProfileRef.current = profile;
      if (track.previewUrl) {
        playTrack(track.previewUrl, true, profile.shouldLoopWhileGuessing, {
          startOffsetSec: profile.startOffsetSec,
          maxListenDurationSec: profile.maxListenDurationSec,
        });
      }

      const { readyCount, connectedCount } = getSalonReadyCounts(
        currentPlayers,
        initialStates
      );

      for (const p of currentPlayers) {
        if (!p.connected) continue;
        peer.sendToPlayer(p.playerId, {
          type: 'host:round_start',
          roundIndex: index,
          totalRounds: pool.selectedTracks.length,
          timerSeconds: configRef.current.timerSeconds,
          timeLeft: configRef.current.timerSeconds,
          answerMode: configRef.current.answerMode,
          difficulty: configRef.current.difficulty,
          featCount: track.featuredArtists.length,
          qcmQuestions: qcm,
          playerState: initialStates[p.playerId],
          totalScore: p.totalScore,
          readyCount,
          connectedCount,
        });
      }
    },
    [peer, playTrack]
  );

  // Launch or replay a game session
  const launchSalonGame = useCallback(
    async (isReplay: boolean) => {
      stopAudio();
      // Unlock HTML5 audio immediately inside the user click gesture before async iTunes fetch
      unlockAudio();
      setLoadError(null);
      setLoadProgress(null);

      const basePlayers = isReplay
        ? resetPlayersForReplay(playersRef.current)
        : playersRef.current;

      playersRef.current = basePlayers;
      setPlayers(basePlayers);
      phaseRef.current = 'loading';
      setPhase('loading');

      peer.broadcast({
        type: 'host:loading',
        message: isReplay
          ? 'Chargement d’une nouvelle playlist Rap FR…'
          : 'Chargement des extraits audio Rap FR…',
      });

      const requestId = ++loadRequestIdRef.current;

      try {
        const pool = await loadTracksForSession(
          configRef.current,
          (progress) => {
            if (loadRequestIdRef.current === requestId) {
              setLoadProgress(progress);
            }
          },
          recentlyPlayedRef.current
        );

        if (loadRequestIdRef.current !== requestId) return;

        for (const t of pool.selectedTracks) {
          recentlyPlayedRef.current.add(t.trackId);
        }
        if (recentlyPlayedRef.current.size > 120) {
          recentlyPlayedRef.current.clear();
        }

        sessionPoolRef.current = pool;
        setSessionPool(pool);
        startRound(0, pool, basePlayers);
      } catch (err: unknown) {
        if (loadRequestIdRef.current !== requestId) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement des extraits audio.';
        setLoadError(message);
        phaseRef.current = 'lobby';
        setPhase('lobby');
        peer.broadcast({
          type: 'host:lobby_update',
          players: toPublicPlayers(basePlayers),
          configSummary: configSummaryRef.current,
        });
      }
    },
    [peer, startRound, stopAudio, unlockAudio]
  );

  const handleNextRound = useCallback(() => {
    const pool = sessionPoolRef.current;
    if (!pool) return;

    if (roundIndexRef.current + 1 < pool.selectedTracks.length) {
      // Load and play the next previewUrl synchronously inside the user click gesture
      startRound(roundIndexRef.current + 1, pool, playersRef.current);
      return;
    }

    stopAudio();

    // Transition to Final Podium
    const finalBoard = buildSalonLeaderboard(
      playersRef.current,
      true,
      configRef.current
    );
    leaderboardRef.current = finalBoard;
    setLeaderboard(finalBoard);
    phaseRef.current = 'gameover';
    setPhase('gameover');

    if (onRecordScore && finalBoard.length > 0) {
      onRecordScore(finalBoard[0].totalScore);
    }

    for (const entry of finalBoard) {
      peer.sendToPlayer(entry.playerId, {
        type: 'host:game_over',
        leaderboard: finalBoard,
        yourPosition: entry.position,
        yourTotalScore: entry.totalScore,
        yourRankTitle: entry.rankTitle ?? 'Auditeur',
        isJamalUnlocked: Boolean(entry.isJamalUnlocked),
        difficulty: configRef.current.difficulty,
        totalTracks: pool.selectedTracks.length,
      });
    }
  }, [onRecordScore, peer, startRound, stopAudio]);

  const handleReturnToLobby = useCallback(() => {
    stopAudio();
    const reset = resetPlayersForReplay(playersRef.current);
    playersRef.current = reset;
    setPlayers(reset);
    phaseRef.current = 'lobby';
    setPhase('lobby');
    peer.broadcast({
      type: 'host:lobby_update',
      players: toPublicPlayers(reset),
      configSummary: configSummaryRef.current,
    });
  }, [peer, stopAudio]);

  const handleCloseRoom = useCallback(
    (goToConfig: boolean) => {
      loadRequestIdRef.current += 1;
      stopAudio();
      peer.broadcast({
        type: 'host:room_closed',
        reason: 'L’hôte a fermé le salon.',
      });
      if (goToConfig) {
        onBackToConfig();
      } else {
        onExitHome();
      }
    },
    [onBackToConfig, onExitHome, peer, stopAudio]
  );

  const handleHostPlayPause = useCallback(() => {
    if (!currentTrack?.previewUrl) return;
    const isGuessing = phaseRef.current === 'guessing';
    if (isGuessing && audio.clipEnded && audio.clipMaxDuration !== null) {
      return;
    }
    if (audio.autoplayBlocked || !audio.currentUrl) {
      const profile = currentPlaybackProfileRef.current;
      playTrack(
        currentTrack.previewUrl,
        true,
        isGuessing ? profile.shouldLoopWhileGuessing : false,
        isGuessing
          ? {
              startOffsetSec: profile.startOffsetSec,
              maxListenDurationSec: profile.maxListenDurationSec,
            }
          : undefined
      );
      return;
    }
    togglePlayPause();
  }, [
    audio.autoplayBlocked,
    audio.clipEnded,
    audio.clipMaxDuration,
    audio.currentUrl,
    currentTrack?.previewUrl,
    playTrack,
    togglePlayPause,
  ]);

  // Keep audio looping active only while players are guessing (and clear Legend 12s clip cap on reveal)
  useEffect(() => {
    if (phase === 'revealed') {
      clearClipLimit();
      setLoop(false);
    } else if (phase === 'guessing') {
      setLoop(currentPlaybackProfileRef.current.shouldLoopWhileGuessing);
    }
  }, [phase, setLoop, clearClipLimit]);

  // Authoritative Host countdown timer (decoupled from audio/player state!)
  useEffect(() => {
    if (phase !== 'guessing') return;
    const totalMs = config.timerSeconds * 1000;
    const startedAt = performance.now();
    let lastSyncedWholeSec: number = config.timerSeconds;

    const interval = window.setInterval(() => {
      if (phaseRef.current !== 'guessing') return;
      const elapsedMs = performance.now() - startedAt;
      const remainingSec = Math.max(0, (totalMs - elapsedMs) / 1000);
      timeLeftRef.current = remainingSec;
      setTimeLeft(remainingSec);

      const wholeSec = Math.ceil(remainingSec);
      if (wholeSec !== lastSyncedWholeSec && wholeSec > 0) {
        lastSyncedWholeSec = wholeSec;
        broadcastRef.current({
          type: 'host:timer_sync',
          roundIndex: roundIndexRef.current,
          timeLeft: remainingSec,
        });
      }

      if (remainingSec <= 0) {
        window.clearInterval(interval);
        revealCurrentRoundRef.current(false);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [phase, roundIndex, config.timerSeconds]);

  // Keyboard shortcut: Enter advances to next track on Reveal screen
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

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(peer.shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback: select via temporary input
      const el = document.createElement('input');
      el.value = peer.shareUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  const connectedPlayers = players.filter((p) => p.connected);
  const canLaunch = connectedPlayers.length >= 1 && peer.status === 'open';

  const activities = useMemo(() => {
    if (!currentTrack) return [];
    return buildRoundActivities(
      players,
      roundStates,
      currentTrack.featuredArtists.length
    );
  }, [players, roundStates, currentTrack]);

  // ============================================================================
  // 1. LOBBY VIEW (QR Code + Room Code + Connected Players Roster)
  // ============================================================================
  if (phase === 'lobby') {
    return (
      <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
        <div className="mx-auto flex w-full max-w-6xl flex-col px-5 py-7 sm:px-8 sm:py-10">
          {/* Top Bar */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => handleCloseRoom(true)}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Réglages</span>
            </button>

            <div className="flex items-center gap-3">
              <div
                data-testid="host-peer-status"
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  peer.status === 'open'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : peer.status === 'initializing'
                      ? 'border-amber-400/35 bg-amber-400/10 text-amber-300'
                      : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {peer.status === 'open' ? (
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                ) : peer.status === 'initializing' ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {peer.status === 'open'
                    ? 'Salon ouvert'
                    : peer.status === 'initializing'
                      ? 'Ouverture du salon…'
                      : 'Connexion interrompue'}
                </span>
              </div>

              {(peer.status === 'error' || peer.status === 'disconnected') && (
                <button
                  type="button"
                  onClick={peer.reconnectHost}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reconnecter</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleCloseRoom(false)}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:border-white/25 hover:text-white"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Accueil</span>
              </button>
            </div>
          </div>

          {/* Heading */}
          <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-300">
                <Tv className="h-4 w-4" aria-hidden="true" />
                <span>MODE SALON · ÉCRAN PRINCIPAL (AUDIO ICI)</span>
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Scanne le QR code pour rejoindre
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <DifficultyBadge difficulty={config.difficulty} showMultiplier />
              <span>
                {configSummary.filterLabel} ·{' '}
                {configSummary.answerMode === 'free' ? 'Saisie libre' : 'QCM'} ·{' '}
                {configSummary.trackCount} pistes · {configSummary.timerSeconds}s
              </span>
            </div>
          </header>

          {/* Errors */}
          {(peer.errorMessage || loadError) && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3.5 text-sm text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{loadError || peer.errorMessage}</span>
            </div>
          )}

          {/* Main 2-Column Lobby Grid */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left: QR Code & 4-Char Code Card (5 cols) */}
            <section className="flex flex-col items-center justify-between gap-6 rounded-2xl border border-white/10 bg-[#14161B] p-6 text-center sm:p-8 lg:col-span-5">
              <div className="rounded-2xl bg-white p-4 shadow-lg">
                <QRCodeSVG
                  value={peer.shareUrl}
                  size={212}
                  level="M"
                  includeMargin={false}
                  bgColor="#FFFFFF"
                  fgColor="#090A0D"
                />
              </div>

              <div className="w-full space-y-2">
                <div className="text-xs font-medium tracking-wider text-zinc-400 uppercase">
                  Code de salle
                </div>
                <div
                  data-testid="host-room-code"
                  className="rounded-xl border border-emerald-500/35 bg-[#090A0D] py-3 font-mono text-4xl font-bold tracking-[0.3em] text-white tabular-nums sm:text-5xl"
                >
                  {peer.roomCode}
                </div>
              </div>

              <div className="flex w-full flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0D0F13] px-4 py-3 text-sm font-semibold text-white transition-colors hover:border-emerald-500/50 hover:bg-[#171A21]"
                >
                  {copiedLink ? (
                    <>
                      <Check
                        className="h-4 w-4 text-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="text-emerald-300">Lien copié !</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                      <span>Copier le lien d’invitation</span>
                    </>
                  )}
                </button>
                <p className="truncate font-mono text-[11px] text-zinc-500">
                  {peer.shareUrl}
                </p>
              </div>
            </section>

            {/* Right: Live Connected Players & Launch Button (7 cols) */}
            <section className="flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-8 lg:col-span-7">
              <div>
                <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-2.5">
                    <Users
                      className="h-5 w-5 text-emerald-400"
                      aria-hidden="true"
                    />
                    <h2 className="text-lg font-bold text-white">
                      Joueurs connectés
                    </h2>
                  </div>
                  <span
                    data-testid="host-player-count"
                    className="font-mono text-base font-bold tabular-nums text-emerald-400"
                  >
                    {connectedPlayers.length} / {MAX_SALON_PLAYERS}
                  </span>
                </div>

                {/* 6-slot visual grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {players.map((p) => {
                    const theme = getSalonColor(p.colorId);
                    return (
                      <div
                        key={p.playerId}
                        data-testid="host-lobby-player"
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 transition-all ${
                          p.connected
                            ? `${theme.borderClass} ${theme.badgeBgClass}`
                            : 'border-white/[0.06] bg-[#0D0F13] opacity-55'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <SalonAvatar
                            colorId={p.colorId}
                            avatarId={p.avatarId}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-white">
                              {p.name}
                            </div>
                            <div
                              className={`text-xs ${
                                p.connected
                                  ? 'text-emerald-300'
                                  : 'text-rose-400'
                              }`}
                            >
                              {p.connected ? 'Prêt sur téléphone' : 'Déconnecté'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            p.connected ? 'bg-emerald-400' : 'bg-rose-500'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    );
                  })}

                  {Array.from({
                    length: Math.max(0, MAX_SALON_PLAYERS - players.length),
                  }).map((_, idx) => (
                    <div
                      key={`empty-slot-${idx}`}
                      className="flex min-h-[68px] items-center gap-3 rounded-xl border border-dashed border-white/[0.08] bg-[#0D0F13]/50 px-4 py-3.5 text-xs text-zinc-600"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.02] font-mono text-zinc-600">
                        {players.length + idx + 1}
                      </div>
                      <span>En attente d’un joueur…</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 border-t border-white/[0.08] pt-5">
                <button
                  type="button"
                  data-testid="host-start-game"
                  disabled={!canLaunch}
                  onClick={() => launchSalonGame(false)}
                  className="inline-flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-bold text-zinc-950 transition-all hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                >
                  <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                  <span>
                    {connectedPlayers.length === 0
                      ? 'En attente d’au moins 1 joueur…'
                      : `Lancer la partie (${connectedPlayers.length} joueur${
                          connectedPlayers.length > 1 ? 's' : ''
                        })`}
                  </span>
                </button>
                <p className="text-center text-xs text-zinc-400">
                  2 à 6 joueurs recommandés · L’audio 30s sera joué uniquement
                  sur cet écran.
                </p>
              </div>
            </section>
          </div>
        </div>
      </main>
    );
  }

  // ============================================================================
  // 2. LOADING TRACKS VIEW
  // ============================================================================
  if (phase === 'loading') {
    const pct =
      loadProgress && loadProgress.totalArtists > 0
        ? Math.round(
            (loadProgress.loadedArtists / loadProgress.totalArtists) * 100
          )
        : 12;
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-[#090A0D] px-5 text-[#F4F5F7]">
        <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-white/10 bg-[#14161B] p-8 text-center">
          <Loader2
            className="h-10 w-10 animate-spin text-emerald-400"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-white">
              Préparation de la playlist du salon…
            </h1>
            <p className="text-sm text-zinc-400">
              {loadProgress?.currentArtistName
                ? `Récupération iTunes : ${loadProgress.currentArtistName}`
                : 'Connexion au catalogue Rap FR…'}
            </p>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.max(8, pct)}%` }}
            />
          </div>
          <p className="font-mono text-xs text-zinc-500 tabular-nums">
            Salon {peer.roomCode} · {connectedPlayers.length} joueur
            {connectedPlayers.length > 1 ? 's' : ''} prêt
            {connectedPlayers.length > 1 ? 's' : ''}
          </p>
        </div>
      </main>
    );
  }

  // ============================================================================
  // 3. FINAL PODIUM VIEW (GAME OVER)
  // ============================================================================
  if (phase === 'gameover') {
    const totalTracks = sessionPool?.selectedTracks.length ?? config.trackCount;
    const topThree = leaderboard.slice(0, 3);
    // Display order on desktop podium: 2nd - 1st - 3rd
    const podiumOrdered =
      topThree.length >= 3
        ? [topThree[1], topThree[0], topThree[2]]
        : topThree;
    const jamalWinners = leaderboard
      .filter((entry) => entry.isJamalUnlocked)
      .map((entry) => entry.name);

    return (
      <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
        <div className="mx-auto flex w-full max-w-5xl flex-col px-5 py-8 sm:px-8 sm:py-12">
          <header className="mb-8 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/35">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs font-semibold tracking-wider text-amber-300 uppercase">
              <span>
                Salon {peer.roomCode} · {totalTracks} pistes
              </span>
              <DifficultyBadge difficulty={config.difficulty} showMultiplier />
            </div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Podium final
            </h1>
          </header>

          {jamalWinners.length > 0 && (
            <JamalEasterEggBanner unlockedBy={jamalWinners} />
          )}

          {/* Podium Cards */}
          {podiumOrdered.length > 0 && (
            <section
              aria-label="Podium"
              className="mb-8 grid grid-cols-1 items-end gap-4 sm:grid-cols-3"
            >
              {podiumOrdered.map((entry) => {
                const isFirst = entry.position === 1;
                return (
                  <article
                    key={entry.playerId}
                    className={`flex flex-col items-center gap-3 rounded-2xl border p-6 text-center ${
                      isFirst
                        ? 'border-amber-400/50 bg-gradient-to-b from-amber-500/15 to-[#14161B] sm:min-h-[250px] sm:justify-center'
                        : 'border-white/10 bg-[#14161B]'
                    }`}
                  >
                    <span
                      className={`font-mono text-sm font-bold ${
                        isFirst ? 'text-amber-300' : 'text-zinc-400'
                      }`}
                    >
                      {formatOrdinalFr(entry.position)}
                    </span>
                    <SalonAvatar
                      colorId={entry.colorId}
                      avatarId={entry.avatarId}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold text-white">
                        {entry.name}
                      </h2>
                      <div className="mt-1 text-xs text-zinc-400">
                        {entry.isJamalUnlocked ? (
                          <JamalBadge size="sm" />
                        ) : (
                          (entry.rankTitle ?? 'Disque de Bronze')
                        )}
                      </div>
                    </div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-emerald-400">
                      {entry.totalScore} pts
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Full Detailed Table */}
          <section className="mb-8 overflow-hidden rounded-2xl border border-white/10 bg-[#14161B]">
            <div className="border-b border-white/[0.08] px-5 py-3.5 text-sm font-semibold text-white">
              Classement complet
            </div>
            <ul className="divide-y divide-white/[0.06]">
              {leaderboard.map((entry) => (
                <li
                  key={entry.playerId}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-8 font-mono text-sm font-bold text-amber-300">
                      {formatOrdinalFr(entry.position)}
                    </span>
                    <SalonAvatar
                      colorId={entry.colorId}
                      avatarId={entry.avatarId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-white">
                          {entry.name}
                        </span>
                        {entry.isJamalUnlocked && <JamalBadge size="sm" />}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {entry.artistsFound} artistes · {entry.featsFound} feats ·{' '}
                        {entry.titlesFound} titres · {entry.combos} combos
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-emerald-400">
                    {entry.totalScore} pts
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Host Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => launchSalonGame(true)}
              className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-base font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Rejouer (nouvelles pistes)</span>
            </button>
            <button
              type="button"
              onClick={handleReturnToLobby}
              className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#14161B] px-5 py-3 text-sm font-semibold text-white hover:border-white/30"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Retour au lobby</span>
            </button>
            <button
              type="button"
              onClick={() => handleCloseRoom(false)}
              className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 px-5 py-3 text-sm font-medium text-zinc-400 hover:border-white/25 hover:text-white"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Fermer le salon</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  // ============================================================================
  // 4. ACTIVE GAMEPLAY & REVEAL TV SCREEN
  // ============================================================================
  const totalRounds = sessionPool?.selectedTracks.length ?? config.trackCount;
  const isRevealed = phase === 'revealed';
  const hasFeats = (currentTrack?.featuredArtists.length ?? 0) > 0;
  const diffMeta = getDifficultyMeta(config.difficulty);
  const hideFeatBanner = diffMeta.hideFeatBanner && !isRevealed;
  const audioRatio =
    audio.duration > 0 ? Math.min(1, audio.currentTime / audio.duration) : 0;
  const timerRatio = Math.max(
    0,
    Math.min(1, timeLeft / Math.max(1, config.timerSeconds))
  );

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
        {/* Top TV Status Bar */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-sm font-bold text-white">
              Manche {roundIndex + 1} / {totalRounds}
            </span>
            <DifficultyBadge difficulty={config.difficulty} showMultiplier />
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs text-zinc-400">
              Salon <strong className="text-emerald-400">{peer.roomCode}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            {hasFeats && !hideFeatBanner && (
              <div
                data-testid="feat-detected-banner"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1 text-xs font-bold tracking-wider text-amber-300"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>FEAT DÉTECTÉ</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleCloseRoom(false)}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:border-white/25 hover:text-white"
            >
              <span>Quitter</span>
            </button>
          </div>
        </header>

        {/* Main TV Stage: Cover + Audio Left (5 cols), Players / Leaderboard Right (7 cols) */}
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
          {/* Left Column: Audio Stage & Cover */}
          <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-[#14161B] p-6 lg:col-span-5">
            {/* Album Cover (Blurred during guessing, Crisp on reveal) */}
            <div className="relative mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl border border-white/10 bg-[#0D0F13]">
              <img
                src={
                  coverBroken || !currentTrack?.artworkUrl
                    ? vinylFallbackImg
                    : currentTrack.artworkUrl
                }
                alt={
                  isRevealed && currentTrack
                    ? `Pochette de ${currentTrack.rawTrackName}`
                    : 'Pochette masquée'
                }
                referrerPolicy="no-referrer"
                onError={() => setCoverBroken(true)}
                className={`h-full w-full object-cover transition-all duration-700 ${
                  isRevealed
                    ? 'scale-100 blur-0 brightness-100'
                    : 'scale-110 blur-2xl brightness-50'
                }`}
              />

              {!isRevealed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/25">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/15 backdrop-blur-sm">
                    <Disc3
                      className={`h-8 w-8 text-emerald-400 ${
                        audio.isPlaying ? 'animate-spin' : ''
                      }`}
                      style={{ animationDuration: '5s' }}
                      aria-hidden="true"
                    />
                  </div>
                  <Equalizer active={audio.isPlaying} size="lg" />
                </div>
              )}
            </div>

            {/* Revealed Track Info OR Giant Countdown */}
            {isRevealed && currentTrack ? (
              <div
                data-testid="host-reveal-info"
                className="space-y-1.5 text-center"
              >
                <div className="text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                  Réponse révélée
                </div>
                <h2 className="text-2xl font-bold text-white">
                  {currentTrack.rawTrackName}
                </h2>
                <p className="text-base font-medium text-zinc-200">
                  {currentTrack.mainArtist}
                  {currentTrack.featuredArtists.length > 0 && (
                    <span className="text-amber-300">
                      {' '}
                      feat. {currentTrack.featuredArtists.join(', ')}
                    </span>
                  )}
                </p>
                <p className="text-xs text-zinc-400">
                  {currentTrack.albumName}
                  {currentTrack.releaseYear ? ` · ${currentTrack.releaseYear}` : ''}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span
                    className={`text-xs font-medium ${
                      timeLeft <= 5 ? 'font-semibold text-rose-400' : 'text-zinc-400'
                    }`}
                  >
                    {timeLeft <= 5 ? 'Temps presque écoulé' : 'Temps restant'}
                  </span>
                  <span
                    data-testid="host-timer"
                    className={`font-mono text-3xl font-bold tabular-nums ${
                      timeLeft <= 5
                        ? 'text-rose-400'
                        : timeLeft <= 10
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {Math.ceil(timeLeft)} s
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-colors ${
                      timeLeft <= 5
                        ? 'bg-rose-500'
                        : timeLeft <= 10
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                    style={{
                      width: '100%',
                      transform: `scaleX(${timerRatio})`,
                      transformOrigin: 'left',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Host Audio Player Bar */}
            <div
              data-looping={audio.isLooping ? 'true' : 'false'}
              className="rounded-xl border border-white/[0.08] bg-[#0D0F13] p-3.5"
            >
              {!isRevealed && audio.clipMaxDuration !== null && (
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

              {audio.autoplayBlocked && (
                <button
                  type="button"
                  data-testid="host-activate-audio"
                  onClick={() => {
                    if (currentTrack?.previewUrl) {
                      const isGuessing = phaseRef.current === 'guessing';
                      const profile = currentPlaybackProfileRef.current;
                      playTrack(
                        currentTrack.previewUrl,
                        true,
                        isGuessing ? profile.shouldLoopWhileGuessing : false,
                        isGuessing
                          ? {
                              startOffsetSec: profile.startOffsetSec,
                              maxListenDurationSec: profile.maxListenDurationSec,
                            }
                          : undefined
                      );
                    } else {
                      handleHostPlayPause();
                    }
                  }}
                  className="mb-3 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-amber-300"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  <span>Activer le son</span>
                </button>
              )}

              {audio.audioError && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                  <span>{audio.audioError}</span>
                  {currentTrack?.previewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const isGuessing = phaseRef.current === 'guessing';
                        const profile = currentPlaybackProfileRef.current;
                        playTrack(
                          currentTrack.previewUrl,
                          true,
                          isGuessing ? profile.shouldLoopWhileGuessing : false,
                          isGuessing
                            ? {
                                startOffsetSec: profile.startOffsetSec,
                                maxListenDurationSec:
                                  profile.maxListenDurationSec,
                              }
                            : undefined
                        );
                      }}
                      className="shrink-0 cursor-pointer font-semibold text-amber-300 hover:text-amber-200"
                    >
                      Réessayer
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  data-testid="host-play-pause"
                  disabled={
                    !isRevealed &&
                    audio.clipEnded &&
                    audio.clipMaxDuration !== null
                  }
                  onClick={handleHostPlayPause}
                  aria-label={
                    audio.isPlaying ? 'Mettre en pause' : 'Lire l’extrait'
                  }
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
                >
                  {audio.isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                </button>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    disabled={!isRevealed && audio.clipMaxDuration !== null}
                    value={Math.round(audioRatio * 1000)}
                    onChange={(e) => {
                      if (!isRevealed && audio.clipMaxDuration !== null) return;
                      audio.seekTo(Number(e.target.value) / 1000);
                    }}
                    aria-label="Position de l'extrait"
                    className="h-1.5 w-full cursor-pointer accent-emerald-500 disabled:cursor-default"
                  />
                  <div className="flex justify-between font-mono text-[11px] text-zinc-500 tabular-nums">
                    <span data-testid="host-audio-time">
                      {formatAudioSeconds(audio.currentTime)}
                    </span>
                    <span>{formatAudioSeconds(audio.duration)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={audio.toggleMute}
                  aria-label={audio.isMuted ? 'Activer le son' : 'Couper le son'}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                >
                  {audio.isMuted || audio.volume === 0 ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Right Column: Live Non-Spoiler Player Pills (Guessing) OR Intermediate Leaderboard (Reveal) */}
          <section className="flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-[#14161B] p-6 lg:col-span-7">
            {!isRevealed ? (
              <>
                <div>
                  <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                    <div>
                      <h2 className="text-lg font-bold text-white">
                        Réponses en direct
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Les joueurs répondent sur leur téléphone — aucun spoiler
                        affiché ici.
                      </p>
                    </div>
                    {(() => {
                      const { readyCount, connectedCount } =
                        getSalonReadyCounts(players, roundStates);
                      return (
                        <span
                          data-testid="host-ready-count"
                          className="font-mono text-xs text-zinc-400"
                        >
                          {readyCount} / {connectedCount} terminé
                          {readyCount > 1 ? 's' : ''}
                        </span>
                      );
                    })()}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {players.map((p) => {
                      const act = activities.find(
                        (a) => a.playerId === p.playerId
                      );
                      const theme = getSalonColor(p.colorId);
                      return (
                        <div
                          key={p.playerId}
                          data-testid="host-player-activity"
                          className={`flex flex-col gap-3 rounded-xl border p-4 transition-all ${
                            act?.isComplete
                              ? 'border-emerald-500/55 bg-emerald-500/12'
                              : act?.gaveUp
                                ? 'border-zinc-700/70 bg-zinc-900/60'
                                : p.connected
                                  ? `${theme.borderClass} bg-[#0D0F13]`
                                  : 'border-white/[0.06] bg-[#0D0F13]/50 opacity-55'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <SalonAvatar
                                colorId={p.colorId}
                                avatarId={p.avatarId}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-bold text-white">
                                  {p.name}
                                </div>
                                <div className="font-mono text-xs text-zinc-400 tabular-nums">
                                  {p.totalScore} pts
                                </div>
                              </div>
                            </div>

                            {act?.isComplete ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-300">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>Terminé</span>
                              </span>
                            ) : act?.gaveUp ? (
                              <span
                                data-testid="host-player-gave-up-badge"
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-600/50 bg-zinc-800/80 px-2 py-1 text-[11px] font-semibold text-zinc-300"
                              >
                                <Flag
                                  className="h-3 w-3 text-rose-400/80"
                                  aria-hidden="true"
                                />
                                <span>Abandonné</span>
                              </span>
                            ) : !p.connected ? (
                              <span className="text-[11px] text-rose-400">
                                Hors ligne
                              </span>
                            ) : (
                              <span className="text-[11px] text-zinc-500">
                                En jeu…
                              </span>
                            )}
                          </div>

                          {/* Non-spoiler slot indicators */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
                                act?.foundMainArtist
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                  : 'border-white/[0.07] bg-white/[0.02] text-zinc-500'
                              }`}
                            >
                              {act?.foundMainArtist && (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Artiste</span>
                            </span>

                            {hasFeats &&
                              (!hideFeatBanner ||
                                (act?.foundFeatsCount ?? 0) > 0) && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
                                    (act?.foundFeatsCount ?? 0) >=
                                    (act?.totalFeatsCount ?? 1)
                                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                      : (act?.foundFeatsCount ?? 0) > 0
                                        ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                                        : 'border-white/[0.07] bg-white/[0.02] text-zinc-500'
                                  }`}
                                >
                                  {(act?.foundFeatsCount ?? 0) > 0 && (
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>
                                    Feat ({act?.foundFeatsCount ?? 0}/
                                    {act?.totalFeatsCount ?? 1})
                                  </span>
                                </span>
                              )}

                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
                                act?.foundTitle
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                  : 'border-white/[0.07] bg-white/[0.02] text-zinc-500'
                              }`}
                            >
                              {act?.foundTitle && (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Titre</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end border-t border-white/[0.08] pt-4">
                  <button
                    type="button"
                    data-testid="host-skip-reveal"
                    onClick={() => revealCurrentRound(true)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-[#0D0F13] px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-amber-400/50 hover:text-white"
                  >
                    <SkipForward className="h-4 w-4" aria-hidden="true" />
                    <span>Révéler maintenant</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                    <div className="flex items-center gap-2">
                      <Award
                        className="h-5 w-5 text-amber-400"
                        aria-hidden="true"
                      />
                      <h2 className="text-lg font-bold text-white">
                        Classement intermédiaire
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-zinc-400">
                      Après manche {roundIndex + 1}/{totalRounds}
                    </span>
                  </div>

                  <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0D0F13]">
                    {leaderboard.map((entry) => (
                      <li
                        key={entry.playerId}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`w-7 font-mono text-sm font-bold ${
                              entry.position === 1
                                ? 'text-amber-300'
                                : 'text-zinc-400'
                            }`}
                          >
                            {formatOrdinalFr(entry.position)}
                          </span>
                          <SalonAvatar
                            colorId={entry.colorId}
                            avatarId={entry.avatarId}
                            size="sm"
                          />
                          <span className="truncate font-semibold text-white">
                            {entry.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 font-mono tabular-nums">
                          <span
                            className={`text-xs font-semibold ${
                              entry.lastRoundPoints > 0
                                ? 'text-emerald-400'
                                : 'text-zinc-500'
                            }`}
                          >
                            +{entry.lastRoundPoints}
                          </span>
                          <span className="text-base font-bold text-white">
                            {entry.totalScore} pts
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-white/[0.08] pt-4">
                  <button
                    type="button"
                    data-testid="host-next-track"
                    onClick={handleNextRound}
                    className="inline-flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
                  >
                    <span>
                      {roundIndex + 1 < totalRounds
                        ? 'Piste suivante'
                        : 'Voir le podium final'}
                    </span>
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
