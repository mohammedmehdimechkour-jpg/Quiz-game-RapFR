import { shouldUnlockJamalEasterEgg } from './easterEgg';
import { evaluateFreeGuess } from './matcher';
import { calculateRank, calculateRoundScore } from './scoring';
import {
  MAX_SALON_PLAYERS,
  SalonAvatarIconId,
  SalonLeaderboardEntry,
  SalonPlayerActivity,
  SalonPlayerPublic,
  SalonPlayerRoundState,
} from './salonProtocol';
import {
  DifficultyLevel,
  GameConfig,
  NormalizedTrack,
  QcmRoundQuestions,
  QcmStep,
  RoundOutcome,
} from './types';

export interface SalonPlayerRecord {
  playerId: string;
  name: string;
  colorId: string;
  avatarId: SalonAvatarIconId;
  connected: boolean;
  totalScore: number;
  lastRoundPoints: number;
  artistsFound: number;
  featsFound: number;
  titlesFound: number;
  combos: number;
  roundOutcomes: RoundOutcome[];
}

export function createInitialSalonRoundState(): SalonPlayerRoundState {
  return {
    foundMainArtist: false,
    foundFeaturedArtists: [],
    foundTitle: false,
    qcmStep: 'artist',
    qcmDone: false,
    isComplete: false,
    gaveUp: false,
    roundPoints: 0,
    finishedTimeRemaining: 0,
  };
}

export function sanitizeSalonPseudo(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 16);
}

export function upsertSalonPlayer(
  players: SalonPlayerRecord[],
  incoming: {
    playerId: string;
    name: string;
    colorId: string;
    avatarId: SalonAvatarIconId;
  }
): { players: SalonPlayerRecord[]; player?: SalonPlayerRecord; error?: 'room_full' | 'invalid_name' } {
  const cleanName = sanitizeSalonPseudo(incoming.name);
  if (!cleanName) {
    return { players, error: 'invalid_name' };
  }

  const existingIdx = players.findIndex((p) => p.playerId === incoming.playerId);
  if (existingIdx !== -1) {
    const updated: SalonPlayerRecord = {
      ...players[existingIdx],
      name: cleanName,
      colorId: incoming.colorId,
      avatarId: incoming.avatarId,
      connected: true,
    };
    const next = [...players];
    next[existingIdx] = updated;
    return { players: next, player: updated };
  }

  if (players.length >= MAX_SALON_PLAYERS) {
    return { players, error: 'room_full' };
  }

  const created: SalonPlayerRecord = {
    playerId: incoming.playerId,
    name: cleanName,
    colorId: incoming.colorId,
    avatarId: incoming.avatarId,
    connected: true,
    totalScore: 0,
    lastRoundPoints: 0,
    artistsFound: 0,
    featsFound: 0,
    titlesFound: 0,
    combos: 0,
    roundOutcomes: [],
  };

  return {
    players: [...players, created],
    player: created,
  };
}

export function markSalonPlayerConnection(
  players: SalonPlayerRecord[],
  playerId: string,
  connected: boolean
): SalonPlayerRecord[] {
  return players.map((p) =>
    p.playerId === playerId ? { ...p, connected } : p
  );
}

export function toPublicPlayers(players: SalonPlayerRecord[]): SalonPlayerPublic[] {
  return players.map((p) => ({
    playerId: p.playerId,
    name: p.name,
    colorId: p.colorId,
    avatarId: p.avatarId,
    connected: p.connected,
    totalScore: p.totalScore,
  }));
}

export function applySalonFreeGuess(params: {
  guessText: string;
  track: NormalizedTrack;
  currentState: SalonPlayerRoundState;
  timeLeft: number;
  totalTime: number;
  difficulty?: DifficultyLevel;
}): {
  nextState: SalonPlayerRoundState;
  matchedAny: boolean;
  alreadyFound: boolean;
  matchedLabels: string[];
} {
  const {
    guessText,
    track,
    currentState,
    timeLeft,
    totalTime,
    difficulty = 'normal',
  } = params;

  if (currentState.isComplete || currentState.gaveUp) {
    return {
      nextState: currentState,
      matchedAny: false,
      alreadyFound: !currentState.gaveUp,
      matchedLabels: [],
    };
  }

  const evalRes = evaluateFreeGuess(
    guessText,
    track,
    {
      mainArtist: currentState.foundMainArtist,
      featuredArtists: currentState.foundFeaturedArtists,
      title: currentState.foundTitle,
    },
    difficulty
  );

  if (!evalRes.matchedAny) {
    return {
      nextState: currentState,
      matchedAny: false,
      alreadyFound: evalRes.alreadyFound,
      matchedLabels: [],
    };
  }

  const foundMainArtist =
    currentState.foundMainArtist || evalRes.matchedMainArtist;
  const foundFeaturedArtists = [
    ...currentState.foundFeaturedArtists,
    ...evalRes.matchedFeaturedArtists,
  ];
  const foundTitle = currentState.foundTitle || evalRes.matchedTitle;

  const isComplete =
    foundMainArtist &&
    foundTitle &&
    foundFeaturedArtists.length >= track.featuredArtists.length;

  const finishedTimeRemaining = isComplete
    ? Math.max(0, timeLeft)
    : Math.max(currentState.finishedTimeRemaining, Math.max(0, timeLeft));

  const breakdown = calculateRoundScore({
    track,
    foundMainArtist,
    foundFeaturedCount: foundFeaturedArtists.length,
    foundTitle,
    timeRemaining: finishedTimeRemaining,
    totalTime,
    difficulty,
  });

  const matchedLabels: string[] = [];
  if (evalRes.matchedMainArtist) matchedLabels.push('Artiste (+100)');
  if (evalRes.matchedFeaturedArtists.length > 0) {
    matchedLabels.push(
      `Feat : ${evalRes.matchedFeaturedArtists.join(', ')} (+${
        evalRes.matchedFeaturedArtists.length * 75
      })`
    );
  }
  if (evalRes.matchedTitle) matchedLabels.push('Titre (+100)');
  if (isComplete) matchedLabels.push('Combo +50');

  return {
    nextState: {
      ...currentState,
      foundMainArtist,
      foundMainArtistName: foundMainArtist ? track.mainArtist : undefined,
      foundFeaturedArtists,
      foundTitle,
      foundTitleName: foundTitle ? track.cleanTitle : undefined,
      isComplete,
      finishedTimeRemaining,
      roundPoints: breakdown.total,
    },
    matchedAny: true,
    alreadyFound: false,
    matchedLabels,
  };
}

export function applySalonQcmAnswer(params: {
  step: QcmStep;
  choice: string;
  track: NormalizedTrack;
  qcmQuestions: QcmRoundQuestions;
  currentState: SalonPlayerRoundState;
  timeLeft: number;
  totalTime: number;
  difficulty?: DifficultyLevel;
}): {
  nextState: SalonPlayerRoundState;
  isCorrect: boolean;
  correctAnswer: string;
} {
  const {
    step,
    choice,
    track,
    qcmQuestions,
    currentState,
    timeLeft,
    totalTime,
    difficulty = 'normal',
  } = params;

  const hasFeats = track.featuredArtists.length > 0;

  if (currentState.qcmDone || currentState.gaveUp || currentState.qcmStep !== step) {
    return {
      nextState: currentState,
      isCorrect: false,
      correctAnswer:
        step === 'artist'
          ? track.mainArtist
          : step === 'feat'
            ? qcmQuestions.featAnswerLabel
            : track.cleanTitle,
    };
  }

  let foundMainArtist = currentState.foundMainArtist;
  let foundFeaturedArtists = [...currentState.foundFeaturedArtists];
  let foundTitle = currentState.foundTitle;
  let isCorrect = false;
  let correctAnswer = '';

  if (step === 'artist') {
    correctAnswer = track.mainArtist;
    isCorrect = choice === track.mainArtist;
    if (isCorrect) foundMainArtist = true;
  } else if (step === 'feat') {
    correctAnswer = qcmQuestions.featAnswerLabel;
    isCorrect = choice === qcmQuestions.featAnswerLabel;
    if (isCorrect) foundFeaturedArtists = [...track.featuredArtists];
  } else {
    correctAnswer = track.cleanTitle;
    isCorrect = choice === track.cleanTitle;
    if (isCorrect) foundTitle = true;
  }

  const isLastStep = step === 'title';
  const nextStep: QcmStep =
    step === 'artist' ? (hasFeats ? 'feat' : 'title') : 'title';

  const finishedTimeRemaining = isLastStep
    ? Math.max(0, timeLeft)
    : currentState.finishedTimeRemaining;

  const breakdown = calculateRoundScore({
    track,
    foundMainArtist,
    foundFeaturedCount: foundFeaturedArtists.length,
    foundTitle,
    timeRemaining: isLastStep ? finishedTimeRemaining : 0,
    totalTime,
    difficulty,
  });

  return {
    nextState: {
      foundMainArtist,
      foundMainArtistName: foundMainArtist ? track.mainArtist : undefined,
      foundFeaturedArtists,
      foundTitle,
      foundTitleName: foundTitle ? track.cleanTitle : undefined,
      qcmStep: isLastStep ? 'title' : nextStep,
      qcmDone: isLastStep,
      isComplete: isLastStep,
      gaveUp: false,
      finishedTimeRemaining,
      roundPoints: breakdown.total,
    },
    isCorrect,
    correctAnswer,
  };
}

export function applySalonGiveUp(params: {
  track: NormalizedTrack;
  currentState: SalonPlayerRoundState;
  totalTime: number;
  difficulty?: DifficultyLevel;
}): {
  nextState: SalonPlayerRoundState;
  changed: boolean;
} {
  const { track, currentState, totalTime, difficulty = 'normal' } = params;

  if (currentState.isComplete || currentState.qcmDone || currentState.gaveUp) {
    return { nextState: currentState, changed: false };
  }

  // Keep any partial points already earned on this round (artist / feats / title)
  const breakdown = calculateRoundScore({
    track,
    foundMainArtist: currentState.foundMainArtist,
    foundFeaturedCount: currentState.foundFeaturedArtists.length,
    foundTitle: currentState.foundTitle,
    timeRemaining: 0,
    totalTime,
    difficulty,
  });

  return {
    nextState: {
      ...currentState,
      gaveUp: true,
      finishedTimeRemaining: 0,
      roundPoints: breakdown.total,
    },
    changed: true,
  };
}

export function commitSalonRound(params: {
  players: SalonPlayerRecord[];
  roundStates: Record<string, SalonPlayerRoundState>;
  track: NormalizedTrack;
  totalTime: number;
  skipped: boolean;
  difficulty?: DifficultyLevel;
}): {
  updatedPlayers: SalonPlayerRecord[];
  leaderboard: SalonLeaderboardEntry[];
} {
  const {
    players,
    roundStates,
    track,
    totalTime,
    skipped,
    difficulty = 'normal',
  } = params;

  const updatedPlayers = players.map((p) => {
    const st = roundStates[p.playerId] ?? createInitialSalonRoundState();
    const effectiveTimeRemaining =
      st.isComplete && !st.gaveUp ? st.finishedTimeRemaining : 0;
    const breakdown = calculateRoundScore({
      track,
      foundMainArtist: st.foundMainArtist,
      foundFeaturedCount: st.foundFeaturedArtists.length,
      foundTitle: st.foundTitle,
      timeRemaining: effectiveTimeRemaining,
      totalTime,
      difficulty,
    });

    const outcome: RoundOutcome = {
      track,
      foundMainArtist: st.foundMainArtist,
      foundFeaturedArtists: st.foundFeaturedArtists,
      foundTitle: st.foundTitle,
      timeRemaining: effectiveTimeRemaining,
      totalTime,
      skipped,
      breakdown,
    };

    return {
      ...p,
      totalScore: p.totalScore + breakdown.total,
      lastRoundPoints: breakdown.total,
      artistsFound: p.artistsFound + (st.foundMainArtist ? 1 : 0),
      featsFound: p.featsFound + st.foundFeaturedArtists.length,
      titlesFound: p.titlesFound + (st.foundTitle ? 1 : 0),
      combos: p.combos + (breakdown.isFullCombo ? 1 : 0),
      roundOutcomes: [...p.roundOutcomes, outcome],
    };
  });

  const leaderboard = buildSalonLeaderboard(updatedPlayers, false);
  return { updatedPlayers, leaderboard };
}

export function buildSalonLeaderboard(
  players: SalonPlayerRecord[],
  includeRankTitles = false,
  config?: Pick<GameConfig, 'filterMode' | 'selectedArtists'>
): SalonLeaderboardEntry[] {
  const sorted = [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.combos !== a.combos) return b.combos - a.combos;
    return a.name.localeCompare(b.name, 'fr');
  });

  let prevScore: number | null = null;
  let prevPosition = 1;

  return sorted.map((p, idx) => {
    const position =
      prevScore !== null && p.totalScore === prevScore ? prevPosition : idx + 1;
    prevScore = p.totalScore;
    prevPosition = position;

    return {
      playerId: p.playerId,
      name: p.name,
      colorId: p.colorId,
      avatarId: p.avatarId,
      connected: p.connected,
      totalScore: p.totalScore,
      lastRoundPoints: p.lastRoundPoints,
      position,
      artistsFound: p.artistsFound,
      featsFound: p.featsFound,
      titlesFound: p.titlesFound,
      combos: p.combos,
      rankTitle: includeRankTitles
        ? calculateRank(p.totalScore, p.roundOutcomes).title
        : undefined,
      isJamalUnlocked:
        includeRankTitles && config
          ? shouldUnlockJamalEasterEgg(config, p.roundOutcomes)
          : undefined,
    };
  });
}

export function buildRoundActivities(
  players: SalonPlayerRecord[],
  roundStates: Record<string, SalonPlayerRoundState>,
  totalFeatsCount: number
): SalonPlayerActivity[] {
  return players.map((p) => {
    const st = roundStates[p.playerId] ?? createInitialSalonRoundState();
    const hasAnsweredAny =
      st.foundMainArtist ||
      st.foundFeaturedArtists.length > 0 ||
      st.foundTitle ||
      st.qcmDone ||
      st.gaveUp;
    return {
      playerId: p.playerId,
      foundMainArtist: st.foundMainArtist,
      foundFeatsCount: st.foundFeaturedArtists.length,
      totalFeatsCount,
      foundTitle: st.foundTitle,
      isComplete: st.isComplete,
      gaveUp: st.gaveUp,
      hasAnsweredAny,
      roundPoints: st.roundPoints,
    };
  });
}

export function getSalonReadyCounts(
  players: SalonPlayerRecord[],
  roundStates: Record<string, SalonPlayerRoundState>
): { readyCount: number; connectedCount: number } {
  const connected = players.filter((p) => p.connected);
  const readyCount = connected.filter((p) => {
    const st = roundStates[p.playerId];
    return Boolean(st && (st.isComplete || st.gaveUp));
  }).length;
  return {
    readyCount,
    connectedCount: connected.length,
  };
}

export function areAllConnectedPlayersComplete(
  players: SalonPlayerRecord[],
  roundStates: Record<string, SalonPlayerRoundState>
): boolean {
  const { readyCount, connectedCount } = getSalonReadyCounts(
    players,
    roundStates
  );
  return connectedCount > 0 && readyCount >= connectedCount;
}

export function resetPlayersForReplay(
  players: SalonPlayerRecord[]
): SalonPlayerRecord[] {
  return players.map((p) => ({
    ...p,
    totalScore: 0,
    lastRoundPoints: 0,
    artistsFound: 0,
    featsFound: 0,
    titlesFound: 0,
    combos: 0,
    roundOutcomes: [],
  }));
}
