import { PartStats } from './types';

const STORAGE_KEY = 'quiz_game_part_stats_v1';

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
