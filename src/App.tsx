import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfigScreen } from './components/ConfigScreen';
import { DuelGamePlayScreen } from './components/DuelGamePlayScreen';
import { DuelResultsScreen } from './components/DuelResultsScreen';
import { GamePlayScreen } from './components/GamePlayScreen';
import { HomeScreen } from './components/HomeScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { ResultsScreen } from './components/ResultsScreen';
import { SalonHostScreen } from './components/SalonHostScreen';
import { SalonPhoneScreen } from './components/SalonPhoneScreen';
import { QUIZ_PARTS } from './game/artists';
import { VALID_DIFFICULTIES } from './game/difficulty';
import {
  LoadedSessionPool,
  LoadProgress,
  loadTracksForSession,
} from './game/itunesClient';
import { normalizeRoomCode } from './game/salonProtocol';
import {
  getPartStats,
  loadSavedDifficulty,
  loadSavedTimerSeconds,
  recordPartResult,
  saveDifficulty,
  saveTimerSeconds,
} from './game/storage';
import {
  DifficultyLevel,
  DuelRoundOutcome,
  GameConfig,
  PartStats,
  QuizPartConfig,
  RoundOutcome,
  ScreenView,
} from './game/types';
import { useSingleAudio } from './hooks/useSingleAudio';

const ACTIVE_PART_ID = QUIZ_PARTS[0].id;

const DEFAULT_CONFIG: GameConfig = {
  playMode: 'solo',
  player1Name: 'Joueur 1',
  player2Name: 'Joueur 2',
  filterMode: 'all',
  selectedArtists: ['Ninho', 'Jul', 'Werenoi', 'Gazo', 'Tiakola'],
  answerMode: 'free',
  difficulty: 'normal',
  trackCount: 10,
  timerSeconds: 20,
};

function loadAllPartStats(): Record<string, PartStats> {
  const map: Record<string, PartStats> = {};
  for (const part of QUIZ_PARTS) {
    map[part.id] = getPartStats(part.id);
  }
  return map;
}

export default function App() {
  const [initialRoomCode, setInitialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return normalizeRoomCode(params.get('room') ?? '');
  });
  const [screen, setScreen] = useState<ScreenView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (normalizeRoomCode(params.get('room') ?? '').length > 0) {
      return 'salon_join';
    }
    return 'home';
  });
  const [config, setConfig] = useState<GameConfig>(() => ({
    ...DEFAULT_CONFIG,
    difficulty: loadSavedDifficulty(DEFAULT_CONFIG.difficulty),
    timerSeconds: loadSavedTimerSeconds(DEFAULT_CONFIG.timerSeconds),
  }));

  useEffect(() => {
    saveTimerSeconds(config.timerSeconds);
  }, [config.timerSeconds]);

  useEffect(() => {
    saveDifficulty(config.difficulty);
  }, [config.difficulty]);
  const [statsByPart, setStatsByPart] = useState<Record<string, PartStats>>(
    () => loadAllPartStats()
  );

  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessionPool, setSessionPool] = useState<LoadedSessionPool | null>(null);
  const [lastOutcomes, setLastOutcomes] = useState<RoundOutcome[]>([]);
  const [lastDuelOutcomes, setLastDuelOutcomes] = useState<DuelRoundOutcome[]>(
    []
  );
  const [isNewRecord, setIsNewRecord] = useState(false);

  const recentlyPlayedRef = useRef<Set<number>>(new Set());
  const loadRequestIdRef = useRef(0);

  const audio = useSingleAudio();

  // Mirror app screen state on document.body for clean testability
  useEffect(() => {
    const stateMap: Record<ScreenView, string> = {
      home: 'title',
      config: 'config',
      loading: 'loading',
      playing: 'playing',
      results: 'gameover',
      salon_host: 'salon_host',
      salon_join: 'salon_join',
    };
    document.body.dataset.state = stateMap[screen];
  }, [screen]);

  const startSession = useCallback(
    async (sessionConfig: GameConfig) => {
      audio.stopAudio();
      setLoadError(null);
      setLoadProgress(null);
      setScreen('loading');

      const requestId = ++loadRequestIdRef.current;

      try {
        const pool = await loadTracksForSession(
          sessionConfig,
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

        setSessionPool(pool);
        setScreen('playing');
      } catch (err: unknown) {
        if (loadRequestIdRef.current !== requestId) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement des extraits audio.';
        setLoadError(message);
        setScreen('config');
      }
    },
    [audio]
  );

  // Support ?autostart=1 (Solo), ?autostart=duel (Duel), ?autostart=salon (Host Lobby)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (normalizeRoomCode(params.get('room') ?? '').length > 0) {
      return;
    }
    const autostart = params.get('autostart');
    const rawDiff = params.get('difficulty') as DifficultyLevel | null;
    const requestedDifficulty: DifficultyLevel =
      rawDiff && VALID_DIFFICULTIES.includes(rawDiff) ? rawDiff : 'normal';
    if (autostart === '1') {
      const quickConfig: GameConfig = {
        ...DEFAULT_CONFIG,
        playMode: 'solo',
        difficulty: requestedDifficulty,
        trackCount: 5,
      };
      setConfig(quickConfig);
      startSession(quickConfig);
    } else if (autostart === 'duel') {
      const duelConfig: GameConfig = {
        ...DEFAULT_CONFIG,
        playMode: 'duel',
        answerMode: params.get('mode') === 'qcm' ? 'qcm' : 'free',
        difficulty: requestedDifficulty,
        trackCount: 5,
      };
      setConfig(duelConfig);
      startSession(duelConfig);
    } else if (autostart === 'salon') {
      const salonConfig: GameConfig = {
        ...DEFAULT_CONFIG,
        playMode: 'salon',
        answerMode: params.get('mode') === 'qcm' ? 'qcm' : 'free',
        difficulty: requestedDifficulty,
        trackCount: 5,
      };
      setConfig(salonConfig);
      setScreen('salon_host');
    } else if (params.get('jamaldemo') === '1') {
      const demoConfig: GameConfig = {
        ...DEFAULT_CONFIG,
        playMode: 'solo',
        filterMode: 'manual',
        selectedArtists: ['Werenoi'],
        difficulty: 'legend',
        trackCount: 5,
        timerSeconds: 20,
      };
      const demoTracks = [
        { id: 9001, title: 'Télescopique', album: 'Pyramide' },
        { id: 9002, title: 'Mauvais Œil', album: 'Carré' },
        { id: 9003, title: 'Pyramide', album: 'Pyramide' },
        { id: 9004, title: "Tout ce qu'il reste", album: 'Carré' },
        { id: 9005, title: 'All Eyes on Me', album: 'Telegram 2' },
      ];
      const demoOutcomes: RoundOutcome[] = demoTracks.map((t) => ({
        track: {
          trackId: t.id,
          sourceArtistName: 'Werenoi',
          rawArtistName: 'Werenoi',
          rawTrackName: t.title,
          cleanTitle: t.title,
          mainArtist: 'Werenoi',
          featuredArtists: [],
          albumName: t.album,
          previewUrl: '',
          artworkUrl: '',
        },
        foundMainArtist: true,
        foundFeaturedArtists: [],
        foundTitle: true,
        skipped: false,
        timeRemaining: 17.2,
        totalTime: 20,
        breakdown: {
          mainArtistPoints: 100,
          featuredPoints: 0,
          titlePoints: 150,
          speedBonus: 40,
          comboBonus: 0,
          multiplier: 1.5,
          total: 290,
          isFullCombo: true,
        },
      }));
      setConfig(demoConfig);
      setLastOutcomes(demoOutcomes);
      setScreen('results');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPart = (part: QuizPartConfig) => {
    if (part.locked) return;
    setLoadError(null);
    setScreen('config');
  };

  const handleCancelLoad = () => {
    loadRequestIdRef.current += 1;
    audio.stopAudio();
    setScreen('config');
  };

  const handleFinishSoloGame = useCallback(
    (outcomes: RoundOutcome[]) => {
      audio.stopAudio();
      const totalScore = outcomes.reduce(
        (sum, o) => sum + o.breakdown.total,
        0
      );
      const previousBest = getPartStats(ACTIVE_PART_ID).bestScore;
      const updated = recordPartResult(ACTIVE_PART_ID, totalScore);

      setIsNewRecord(totalScore > previousBest && totalScore > 0);
      setStatsByPart((prev) => ({
        ...prev,
        [ACTIVE_PART_ID]: updated,
      }));
      setLastOutcomes(outcomes);
      setScreen('results');
    },
    [audio]
  );

  const handleFinishDuelGame = useCallback(
    (outcomes: DuelRoundOutcome[]) => {
      audio.stopAudio();
      const bestDuelPlayerScore = Math.max(
        outcomes.reduce((s, o) => s + o.p1.breakdown.total, 0),
        outcomes.reduce((s, o) => s + o.p2.breakdown.total, 0)
      );
      const updated = recordPartResult(ACTIVE_PART_ID, bestDuelPlayerScore);
      setStatsByPart((prev) => ({
        ...prev,
        [ACTIVE_PART_ID]: updated,
      }));
      setLastDuelOutcomes(outcomes);
      setScreen('results');
    },
    [audio]
  );

  const handleRecordSalonScore = useCallback((topScore: number) => {
    const updated = recordPartResult(ACTIVE_PART_ID, topScore);
    setStatsByPart((prev) => ({
      ...prev,
      [ACTIVE_PART_ID]: updated,
    }));
  }, []);

  const handleOpenJoinSalon = () => {
    audio.stopAudio();
    setInitialRoomCode('');
    setScreen('salon_join');
  };

  const handleQuitToHome = () => {
    audio.stopAudio();
    setStatsByPart(loadAllPartStats());
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setScreen('home');
  };

  const handleBackToConfig = () => {
    audio.stopAudio();
    setScreen('config');
  };

  if (screen === 'home') {
    return (
      <HomeScreen
        statsByPart={statsByPart}
        onSelectPart={handleSelectPart}
        onJoinSalon={handleOpenJoinSalon}
      />
    );
  }

  if (screen === 'salon_join') {
    return (
      <SalonPhoneScreen
        initialRoomCode={initialRoomCode}
        onBackHome={handleQuitToHome}
      />
    );
  }

  if (screen === 'salon_host') {
    return (
      <SalonHostScreen
        config={config}
        audio={audio}
        onRecordScore={handleRecordSalonScore}
        onBackToConfig={handleBackToConfig}
        onExitHome={handleQuitToHome}
      />
    );
  }

  if (screen === 'config') {
    return (
      <ConfigScreen
        config={config}
        errorMessage={loadError}
        onChangeConfig={setConfig}
        onBack={handleQuitToHome}
        onStart={() => {
          if (config.playMode === 'salon') {
            audio.stopAudio();
            setScreen('salon_host');
          } else {
            startSession(config);
          }
        }}
      />
    );
  }

  if (screen === 'loading') {
    return (
      <LoadingScreen progress={loadProgress} onCancel={handleCancelLoad} />
    );
  }

  if (screen === 'playing' && sessionPool) {
    if (config.playMode === 'duel') {
      return (
        <DuelGamePlayScreen
          tracks={sessionPool.selectedTracks}
          artistTracksMap={sessionPool.artistTracksMap}
          allPoolTracks={sessionPool.allPoolTracks}
          config={config}
          audio={audio}
          onFinishDuel={handleFinishDuelGame}
          onQuit={handleQuitToHome}
        />
      );
    }

    return (
      <GamePlayScreen
        tracks={sessionPool.selectedTracks}
        artistTracksMap={sessionPool.artistTracksMap}
        allPoolTracks={sessionPool.allPoolTracks}
        config={config}
        audio={audio}
        onFinishGame={handleFinishSoloGame}
        onQuit={handleQuitToHome}
      />
    );
  }

  if (config.playMode === 'duel') {
    return (
      <DuelResultsScreen
        outcomes={lastDuelOutcomes}
        config={config}
        player1Name={config.player1Name}
        player2Name={config.player2Name}
        audio={audio}
        onReplay={() => startSession(config)}
        onConfigure={handleBackToConfig}
        onHome={handleQuitToHome}
      />
    );
  }

  return (
    <ResultsScreen
      outcomes={lastOutcomes}
      config={config}
      isNewRecord={isNewRecord}
      bestScore={statsByPart[ACTIVE_PART_ID]?.bestScore ?? 0}
      audio={audio}
      onReplay={() => startSession(config)}
      onHome={handleQuitToHome}
    />
  );
}
