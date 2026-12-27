import {
  AnswerMode,
  DifficultyLevel,
  QcmRoundQuestions,
  QcmStep,
  RankTitle,
} from './types';

export const MAX_SALON_PLAYERS = 6;
export const ROOM_CODE_LENGTH = 4;
export const PEER_ID_PREFIX = 'quizgame-rapfr-';

// Unambiguous characters (no 0/O, 1/I/L confusion when reading from TV)
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface SalonAvatarTheme {
  id: string;
  label: string;
  hex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeBgClass: string;
}

export const SALON_COLORS: SalonAvatarTheme[] = [
  {
    id: 'emerald',
    label: 'Émeraude',
    hex: '#10B981',
    bgClass: 'bg-emerald-500',
    textClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/50',
    badgeBgClass: 'bg-emerald-500/15',
  },
  {
    id: 'gold',
    label: 'Or',
    hex: '#F59E0B',
    bgClass: 'bg-amber-400',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/50',
    badgeBgClass: 'bg-amber-400/15',
  },
  {
    id: 'sky',
    label: 'Azur',
    hex: '#38BDF8',
    bgClass: 'bg-sky-400',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/50',
    badgeBgClass: 'bg-sky-400/15',
  },
  {
    id: 'rose',
    label: 'Corail',
    hex: '#FB7185',
    bgClass: 'bg-rose-400',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-400/50',
    badgeBgClass: 'bg-rose-400/15',
  },
  {
    id: 'violet',
    label: 'Améthyste',
    hex: '#A78BFA',
    bgClass: 'bg-violet-400',
    textClass: 'text-violet-300',
    borderClass: 'border-violet-400/50',
    badgeBgClass: 'bg-violet-400/15',
  },
  {
    id: 'teal',
    label: 'Menthe',
    hex: '#2DD4BF',
    bgClass: 'bg-teal-400',
    textClass: 'text-teal-300',
    borderClass: 'border-teal-400/50',
    badgeBgClass: 'bg-teal-400/15',
  },
];

export type SalonAvatarIconId =
  | 'disc'
  | 'mic'
  | 'crown'
  | 'headphones'
  | 'flame'
  | 'zap';

export const SALON_AVATAR_ICONS: Array<{
  id: SalonAvatarIconId;
  label: string;
}> = [
  { id: 'disc', label: 'Vinyle' },
  { id: 'mic', label: 'Micro' },
  { id: 'crown', label: 'Couronne' },
  { id: 'headphones', label: 'Casque' },
  { id: 'flame', label: 'Flamme' },
  { id: 'zap', label: 'Éclair' },
];

export function getSalonColor(colorId: string): SalonAvatarTheme {
  return SALON_COLORS.find((c) => c.id === colorId) ?? SALON_COLORS[0];
}

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(rng() * ROOM_ALPHABET.length);
    code += ROOM_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function buildPeerId(roomCode: string): string {
  return `${PEER_ID_PREFIX}${normalizeRoomCode(roomCode)}`;
}

export function buildRoomShareUrl(roomCode: string): string {
  const normalized = normalizeRoomCode(roomCode);
  if (typeof window === 'undefined') {
    return `?room=${normalized}`;
  }
  return `${window.location.origin}${window.location.pathname}?room=${normalized}`;
}

export function formatOrdinalFr(position: number): string {
  if (position === 1) return '1er';
  return `${position}e`;
}

export interface SalonConfigSummary {
  filterLabel: string;
  answerMode: AnswerMode;
  difficulty: DifficultyLevel;
  trackCount: number;
  timerSeconds: number;
}

export interface SalonPlayerPublic {
  playerId: string;
  name: string;
  colorId: string;
  avatarId: SalonAvatarIconId;
  connected: boolean;
  totalScore: number;
}

export interface SalonPlayerRoundState {
  foundMainArtist: boolean;
  foundMainArtistName?: string;
  foundFeaturedArtists: string[];
  foundTitle: boolean;
  foundTitleName?: string;
  qcmStep: QcmStep;
  qcmDone: boolean;
  isComplete: boolean;
  gaveUp: boolean;
  roundPoints: number;
  finishedTimeRemaining: number;
}

export interface SalonPlayerActivity {
  playerId: string;
  foundMainArtist: boolean;
  foundFeatsCount: number;
  totalFeatsCount: number;
  foundTitle: boolean;
  isComplete: boolean;
  gaveUp: boolean;
  hasAnsweredAny: boolean;
  roundPoints: number;
}

export interface SalonLeaderboardEntry {
  playerId: string;
  name: string;
  colorId: string;
  avatarId: SalonAvatarIconId;
  connected: boolean;
  totalScore: number;
  lastRoundPoints: number;
  position: number;
  artistsFound: number;
  featsFound: number;
  titlesFound: number;
  combos: number;
  rankTitle?: RankTitle;
  isJamalUnlocked?: boolean;
}

export interface SalonRevealedTrack {
  rawTrackName: string;
  cleanTitle: string;
  mainArtist: string;
  featuredArtists: string[];
  albumName: string;
  artworkUrl: string;
  releaseYear?: string;
}

export type SalonPhase = 'lobby' | 'loading' | 'guessing' | 'revealed' | 'gameover';

export type ClientToHostMessage =
  | {
      type: 'player:join';
      playerId: string;
      name: string;
      colorId: string;
      avatarId: SalonAvatarIconId;
    }
  | {
      type: 'player:guess_free';
      roundIndex: number;
      text: string;
    }
  | {
      type: 'player:answer_qcm';
      roundIndex: number;
      step: QcmStep;
      choice: string;
    }
  | {
      type: 'player:give_up';
      roundIndex: number;
    }
  | {
      type: 'player:ping';
    };

export type HostToClientMessage =
  | {
      type: 'host:welcome';
      roomCode: string;
      phase: SalonPhase;
      configSummary: SalonConfigSummary;
      player: SalonPlayerPublic;
      players: SalonPlayerPublic[];
    }
  | {
      type: 'host:error';
      reason: 'room_full' | 'invalid_name' | 'closed';
      message: string;
    }
  | {
      type: 'host:lobby_update';
      players: SalonPlayerPublic[];
      configSummary: SalonConfigSummary;
    }
  | {
      type: 'host:loading';
      message: string;
    }
  | {
      type: 'host:round_start';
      roundIndex: number;
      totalRounds: number;
      timerSeconds: number;
      timeLeft: number;
      answerMode: AnswerMode;
      difficulty: DifficultyLevel;
      featCount: number;
      qcmQuestions: QcmRoundQuestions | null;
      playerState: SalonPlayerRoundState;
      totalScore: number;
      readyCount: number;
      connectedCount: number;
    }
  | {
      type: 'host:timer_sync';
      roundIndex: number;
      timeLeft: number;
    }
  | {
      type: 'host:ready_sync';
      roundIndex: number;
      readyCount: number;
      connectedCount: number;
    }
  | {
      type: 'host:guess_feedback';
      roundIndex: number;
      matchedAny: boolean;
      alreadyFound: boolean;
      matchedLabels: string[];
      playerState: SalonPlayerRoundState;
    }
  | {
      type: 'host:qcm_feedback';
      roundIndex: number;
      step: QcmStep;
      picked: string;
      isCorrect: boolean;
      correctAnswer: string;
      playerState: SalonPlayerRoundState;
    }
  | {
      type: 'host:give_up_ack';
      roundIndex: number;
      playerState: SalonPlayerRoundState;
      readyCount: number;
      connectedCount: number;
    }
  | {
      type: 'host:round_reveal';
      roundIndex: number;
      totalRounds: number;
      track: SalonRevealedTrack;
      leaderboard: SalonLeaderboardEntry[];
      yourPoints: number;
      yourTotalScore: number;
      yourPosition: number;
      isFullCombo: boolean;
    }
  | {
      type: 'host:game_over';
      leaderboard: SalonLeaderboardEntry[];
      yourPosition: number;
      yourTotalScore: number;
      yourRankTitle: RankTitle;
      isJamalUnlocked?: boolean;
      difficulty: DifficultyLevel;
      totalTracks: number;
    }
  | {
      type: 'host:room_closed';
      reason: string;
    };
