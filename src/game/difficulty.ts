import { DifficultyLevel, NormalizedTrack, RawItunesItem } from './types';

export interface DifficultyConfigMeta {
  id: DifficultyLevel;
  label: string;
  shortLabel: string;
  subtitle: string;
  multiplier: number;
  multiplierLabel: string;
  hideLetterHints: boolean;
  hideFeatBanner: boolean;
  typoMode: 'wide' | 'normal' | 'strict';
  audioOffsetRange: readonly [number, number] | null;
  maxListenDurationSec: number | null;
}

export const DIFFICULTY_OPTIONS: readonly DifficultyConfigMeta[] = [
  {
    id: 'easy',
    label: 'Facile',
    shortLabel: 'Facile',
    subtitle: 'Gros hits uniquement · Indices complets · Tolérance large',
    multiplier: 1,
    multiplierLabel: 'x1',
    hideLetterHints: false,
    hideFeatBanner: false,
    typoMode: 'wide',
    audioOffsetRange: null,
    maxListenDurationSec: null,
  },
  {
    id: 'normal',
    label: 'Normal (Tout)',
    shortLabel: 'Normal',
    subtitle: "De tout : connus, sons d'albums et peu connus",
    multiplier: 1,
    multiplierLabel: 'x1',
    hideLetterHints: false,
    hideFeatBanner: false,
    typoMode: 'normal',
    audioOffsetRange: null,
    maxListenDurationSec: null,
  },
  {
    id: 'hard',
    label: 'Hard',
    shortLabel: 'Hard',
    subtitle: "Sons d'albums & pépites (sans les gros hits) · Intro coupée · Pts x1.25",
    multiplier: 1.25,
    multiplierLabel: 'x1.25',
    hideLetterHints: true,
    hideFeatBanner: false,
    typoMode: 'normal',
    audioOffsetRange: [6, 13],
    maxListenDurationSec: null,
  },
  {
    id: 'legend',
    label: 'Légende',
    shortLabel: 'Légende',
    subtitle: 'Deep cuts & sons obscurs · Extrait court 12s sans indices · Pts x1.5',
    multiplier: 1.5,
    multiplierLabel: 'x1.5',
    hideLetterHints: true,
    hideFeatBanner: true,
    typoMode: 'strict',
    audioOffsetRange: [8, 15],
    maxListenDurationSec: 12,
  },
] as const;

export const VALID_DIFFICULTIES: readonly DifficultyLevel[] = [
  'easy',
  'normal',
  'hard',
  'legend',
];

export function getDifficultyMeta(
  difficulty: DifficultyLevel = 'normal'
): DifficultyConfigMeta {
  return (
    DIFFICULTY_OPTIONS.find((opt) => opt.id === difficulty) ??
    DIFFICULTY_OPTIONS[1]
  );
}

export function getDifficultyMultiplier(
  difficulty: DifficultyLevel = 'normal'
): number {
  return getDifficultyMeta(difficulty).multiplier;
}

export interface AudioPlaybackProfile {
  startOffsetSec: number;
  maxListenDurationSec: number | null;
  shouldLoopWhileGuessing: boolean;
}

/**
 * Computes the audio playback profile for a guessing round based on difficulty.
 * - easy / normal: 0s start, full 30s preview (loops during 40s rounds)
 * - hard: random offset between 6s and 13s, loops during long rounds
 * - legend: random offset between 8s and 15s, stops automatically after 12s of listening
 */
export function pickAudioPlaybackProfile(
  difficulty: DifficultyLevel = 'normal',
  rng: () => number = Math.random
): AudioPlaybackProfile {
  const meta = getDifficultyMeta(difficulty);
  if (!meta.audioOffsetRange) {
    return {
      startOffsetSec: 0,
      maxListenDurationSec: null,
      shouldLoopWhileGuessing: true,
    };
  }

  const [minSec, maxSec] = meta.audioOffsetRange;
  const rawOffset = minSec + rng() * (maxSec - minSec);
  const startOffsetSec = Math.round(rawOffset * 10) / 10;

  return {
    startOffsetSec,
    maxListenDurationSec: meta.maxListenDurationSec,
    // In Legend mode the clip stops after 12s (8..15 + 12 = 20..27s <= 30s), never looping while guessing
    shouldLoopWhileGuessing: meta.maxListenDurationSec === null,
  };
}

export interface SearchRankLookup {
  byTrackId: Map<number, number>;
  byTitleKey: Map<string, number>;
  totalResults: number;
}

const DEEP_CUT_TITLE_PATTERN =
  /\b(?:intro|outro|interlude|skit|freestyle|bonus|acoustique|acoustic|live|instrumental|reprise|prologue|epilogue)\b/i;

const SINGLE_COLLECTION_PATTERN = /-\s*single\b/i;

/**
 * Computes a deterministic popularity score for a single iTunes track BEFORE any shuffling.
 * Higher score = bigger hit; lower score = deeper / more obscure album cut.
 *
 * Combines:
 * 1. iTunes Search relevance/popularity rank (0..199) when available (or list order for Group B)
 * 2. Single release signal ("- Single")
 * 3. Album track position (trackNumber 1-3 vs 7+ deep album tracks)
 * 4. Deep-cut title markers (intro, outro, interlude, skit, freestyle, bonus, etc.)
 * 5. Lead artist vs guest appearance
 */
export function computeTrackPopularityScore(params: {
  item: RawItunesItem;
  originalIndex: number;
  totalItems: number;
  isLeadArtist: boolean;
  searchRank?: number;
  searchTotal?: number;
}): number {
  const {
    item,
    originalIndex,
    totalItems,
    isLeadArtist,
    searchRank,
    searchTotal,
  } = params;

  // 1. Primary relevance/popularity signal (0..100)
  let baseRankScore: number;
  if (typeof searchRank === 'number' && searchRank >= 0) {
    const denom = Math.max(searchTotal ?? totalItems, 20);
    // Exponentially favor the very top hits while preserving smooth ordering down to 200
    const normalizedPos = Math.min(1, searchRank / denom);
    baseRankScore = 100 * Math.pow(1 - normalizedPos, 1.35);
  } else if (typeof searchTotal === 'number' && searchTotal > 0) {
    // Search lookup was available (e.g. Group A) and this track did NOT appear in top 200 search hits
    const fallbackRatio =
      totalItems > 1 ? originalIndex / (totalItems - 1) : 0.5;
    baseRankScore = Math.max(2, 18 - fallbackRatio * 14);
  } else {
    // Fallback when no separate search reference exists: use original API index
    const denom = Math.max(totalItems, 20);
    const normalizedPos = Math.min(1, originalIndex / denom);
    baseRankScore = 90 * Math.pow(1 - normalizedPos, 1.25);
  }

  let bonus = 0;

  // 2. Singles are almost always major releases / pushed tracks
  const collectionName = item.collectionName ?? '';
  if (SINGLE_COLLECTION_PATTERN.test(collectionName)) {
    bonus += 14;
  }

  // 3. Album track position signal (early tracks = singles/focus tracks, 7+ = deep album cuts)
  const trackNum = item.trackNumber;
  if (typeof trackNum === 'number' && trackNum > 0) {
    if (trackNum <= 3) {
      bonus += 8;
    } else if (trackNum <= 6) {
      bonus += 2;
    } else if (trackNum >= 12) {
      bonus -= 16;
    } else if (trackNum >= 7) {
      bonus -= 10;
    }
  }

  // 4. Deep-cut keywords (intros, outros, interludes, freestyles, bonus tracks)
  const rawName = item.trackName ?? '';
  if (DEEP_CUT_TITLE_PATTERN.test(rawName)) {
    bonus -= 14;
  }

  // 5. Lead artist vs guest credit
  bonus += isLeadArtist ? 4 : -4;

  return Math.round((baseRankScore + bonus) * 100) / 100;
}

/**
 * Ensures tracks have deterministic popularityRank (0 = biggest hit, N-1 = deepest cut)
 * and popularityPercentile (0.0 = hit, 1.0 = deepest cut).
 */
export function sortAndRankByPopularity(
  tracks: NormalizedTrack[]
): NormalizedTrack[] {
  if (tracks.length === 0) return [];

  const withIdx = tracks.map((track, idx) => ({ track, idx }));
  withIdx.sort((a, b) => {
    const scoreA = a.track.popularityScore;
    const scoreB = b.track.popularityScore;
    if (typeof scoreA === 'number' && typeof scoreB === 'number' && scoreA !== scoreB) {
      return scoreB - scoreA;
    }
    const rankA = a.track.popularityRank;
    const rankB = b.track.popularityRank;
    if (typeof rankA === 'number' && typeof rankB === 'number' && rankA !== rankB) {
      return rankA - rankB;
    }
    return a.idx - b.idx;
  });

  const n = withIdx.length;
  return withIdx.map(({ track }, rank) => ({
    ...track,
    popularityRank: rank,
    popularityPercentile: n > 1 ? rank / (n - 1) : 0,
  }));
}

export type PopularityTier = 'hit' | 'mid' | 'deep';

export function getTrackPopularityTier(track: NormalizedTrack): PopularityTier {
  const pct = track.popularityPercentile ?? 0.5;
  if (pct <= 0.2) return 'hit';
  if (pct <= 0.65) return 'mid';
  return 'deep';
}

/**
 * Filters a single artist's popularity-ranked catalog according to the chosen difficulty.
 * Always provides a safe fallback for artists with small catalogs so a session never runs dry.
 *
 * - easy: Top 20% most popular (minimum top 5 biggest hits)
 * - normal: Full discography (stratification is applied during selection)
 * - hard: Excludes Top 20% biggest hits; keeps 20%..85% slice (mid-catalog & album cuts)
 * - legend: Bottom 40% least popular (60%..100% deep cuts & obscure tracks)
 */
export function filterArtistCatalogByDifficulty(
  artistTracks: NormalizedTrack[],
  difficulty: DifficultyLevel = 'normal'
): NormalizedTrack[] {
  const ranked = sortAndRankByPopularity(artistTracks);
  const n = ranked.length;
  if (n === 0) return [];

  if (difficulty === 'easy') {
    const count = Math.min(n, Math.max(5, Math.ceil(n * 0.2)));
    return ranked.slice(0, count);
  }

  if (difficulty === 'normal') {
    return ranked;
  }

  if (difficulty === 'hard') {
    if (n <= 2) return ranked;
    if (n <= 4) {
      // Exclude at least the #1 biggest hit when possible
      return ranked.slice(1);
    }
    const startIdx = Math.max(1, Math.floor(n * 0.2));
    const rawEndIdx = Math.ceil(n * 0.85);
    let slice = ranked.slice(startIdx, Math.max(startIdx + 1, rawEndIdx));
    // If catalog is modest and 20%..85% yields too few tracks, include up to the bottom while still excluding top 20%
    if (slice.length < 3 && startIdx < n) {
      slice = ranked.slice(startIdx);
    }
    return slice.length > 0 ? slice : ranked;
  }

  // legend: bottom 40% least popular (60%..100%), with smart fallback on tiny catalogs
  if (n <= 3) return ranked;
  const startIdx = Math.floor(n * 0.6);
  let slice = ranked.slice(startIdx);
  const minLegendSlice = Math.min(n - 1, 4);
  if (slice.length < minLegendSlice) {
    slice = ranked.slice(Math.max(1, n - minLegendSlice));
  }
  return slice.length > 0 ? slice : ranked;
}

/**
 * Computes target counts for Normal mode's balanced mix:
 * ~35% biggest hits, ~35% mid-catalog / album tracks, ~30% lesser-known / deep cuts.
 */
export function computeNormalTierQuotas(desiredCount: number): {
  hit: number;
  mid: number;
  deep: number;
} {
  if (desiredCount <= 0) return { hit: 0, mid: 0, deep: 0 };
  const hit = Math.round(desiredCount * 0.35);
  const mid = Math.round(desiredCount * 0.35);
  const deep = Math.max(0, desiredCount - hit - mid);
  return { hit, mid, deep };
}
