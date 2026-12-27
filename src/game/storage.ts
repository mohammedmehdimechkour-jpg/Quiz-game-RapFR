import { DifficultyLevel, PartStats, TimerOption } from './types';

const STORAGE_KEY = 'quiz_game_part_stats_v1';
const TIMER_STORAGE_KEY = 'quiz_game_timer_seconds_v1';
const DIFFICULTY_STORAGE_KEY = 'quiz_game_difficulty_v1';
const VALID_TIMER_OPTIONS: readonly TimerOption[] = [15, 20, 30, 40];
const VALID_DIFFICULTY_OPTIONS: readonly DifficultyLevel[] = [
  'easy',
  'normal',
  'hard',
  'legend',
];

const DEFAULT_STATS: PartStats = {
  bestScore: 0,
  gamesPlayed: 0,
};

function readAllStats(): Record<string, PartStats> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, PartStats>;
  } catch {
    return {};
  }
}

export function getPartStats(partId: string): PartStats {
  const all = readAllStats();
  const entry = all[partId];
  if (!entry) return { ...DEFAULT_STATS };
  return {
    bestScore: typeof entry.bestScore === 'number' ? entry.bestScore : 0,
    gamesPlayed: typeof entry.gamesPlayed === 'number' ? entry.gamesPlayed : 0,
  };
}

export function recordPartResult(partId: string, score: number): PartStats {
  const all = readAllStats();
  const current = all[partId] ?? { ...DEFAULT_STATS };
  const updated: PartStats = {
    bestScore: Math.max(current.bestScore || 0, Math.round(score)),
    gamesPlayed: (current.gamesPlayed || 0) + 1,
  };
  all[partId] = updated;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return updated;
}

export function loadSavedTimerSeconds(fallback: TimerOption = 20): TimerOption {
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10) as TimerOption;
    return VALID_TIMER_OPTIONS.includes(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function saveTimerSeconds(seconds: TimerOption): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!VALID_TIMER_OPTIONS.includes(seconds)) return;
  try {
    window.localStorage.setItem(TIMER_STORAGE_KEY, String(seconds));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadSavedDifficulty(
  fallback: DifficultyLevel = 'normal'
): DifficultyLevel {
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY) as DifficultyLevel | null;
    if (!raw) return fallback;
    return VALID_DIFFICULTY_OPTIONS.includes(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function saveDifficulty(difficulty: DifficultyLevel): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!VALID_DIFFICULTY_OPTIONS.includes(difficulty)) return;
  try {
    window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
  } catch {
    // Ignore storage quota errors cleanly
  }
}
