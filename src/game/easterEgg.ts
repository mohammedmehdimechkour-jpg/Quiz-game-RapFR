import { normalizeCompact } from './itunesParser';
import {
  DuelRoundOutcome,
  GameConfig,
  PlayerId,
  RoundOutcome,
} from './types';

export const JAMAL_RANK_LABEL = 'Niveau Jamal';
export const JAMAL_ACCURACY_THRESHOLD = 0.9;

/**
 * Checks whether the session uses Manual Selection with ONLY "Werenoi" selected.
 */
export function isWerenoiOnlyManualConfig(
  config: Pick<GameConfig, 'filterMode' | 'selectedArtists'>
): boolean {
  if (config.filterMode !== 'manual') return false;
  if (config.selectedArtists.length !== 1) return false;
  return normalizeCompact(config.selectedArtists[0]) === 'werenoi';
}

export interface AccuracyRatioResult {
  foundElements: number;
  totalElements: number;
  ratio: number;
}

/**
 * Computes exact accuracy ratio across all targets (main artist + feats + title)
 * for both Free-Text and QCM rounds.
 */
export function calculateAccuracyRatio(
  outcomes: RoundOutcome[]
): AccuracyRatioResult {
  let foundElements = 0;
  let totalElements = 0;

  for (const outcome of outcomes) {
    const featCount = outcome.track.featuredArtists.length;
    totalElements += 2 + featCount;

    if (outcome.foundMainArtist) foundElements += 1;
    if (outcome.foundTitle) foundElements += 1;
    foundElements += Math.min(outcome.foundFeaturedArtists.length, featCount);
  }

  return {
    foundElements,
    totalElements,
    ratio: totalElements > 0 ? foundElements / totalElements : 0,
  };
}

/**
 * Computes exact accuracy ratio for one player in Duel local mode.
 */
export function calculateDuelPlayerAccuracyRatio(
  outcomes: DuelRoundOutcome[],
  player: PlayerId
): AccuracyRatioResult {
  let foundElements = 0;
  let totalElements = 0;

  for (const outcome of outcomes) {
    const featCount = outcome.track.featuredArtists.length;
    totalElements += 2 + featCount;

    const p = outcome[player];
    if (p.foundMainArtist) foundElements += 1;
    if (p.foundTitle) foundElements += 1;
    foundElements += Math.min(p.foundFeaturedArtists.length, featCount);
  }

  return {
    foundElements,
    totalElements,
    ratio: totalElements > 0 ? foundElements / totalElements : 0,
  };
}

/**
 * Returns true if the hidden Werenoi-only >= 90% accuracy Easter Egg is unlocked.
 */
export function shouldUnlockJamalEasterEgg(
  config: Pick<GameConfig, 'filterMode' | 'selectedArtists'>,
  outcomes: RoundOutcome[]
): boolean {
  if (!isWerenoiOnlyManualConfig(config)) return false;
  const { totalElements, ratio } = calculateAccuracyRatio(outcomes);
  return totalElements > 0 && ratio >= JAMAL_ACCURACY_THRESHOLD;
}

/**
 * Returns true if a specific Duel player unlocked the hidden Easter Egg.
 */
export function shouldUnlockJamalForDuelPlayer(
  config: Pick<GameConfig, 'filterMode' | 'selectedArtists'>,
  outcomes: DuelRoundOutcome[],
  player: PlayerId
): boolean {
  if (!isWerenoiOnlyManualConfig(config)) return false;
  const { totalElements, ratio } = calculateDuelPlayerAccuracyRatio(
    outcomes,
    player
  );
  return totalElements > 0 && ratio >= JAMAL_ACCURACY_THRESHOLD;
}

/**
 * Computes average time spent per round (in seconds, 1 decimal) from outcomes.
 */
export function calculateAverageSolveTimeSeconds(
  outcomes: Pick<RoundOutcome, 'timeRemaining' | 'totalTime'>[]
): number {
  if (outcomes.length === 0) return 0;
  let totalElapsed = 0;
  for (const outcome of outcomes) {
    const elapsed = Math.max(0.1, outcome.totalTime - outcome.timeRemaining);
    totalElapsed += elapsed;
  }
  return Math.round((totalElapsed / outcomes.length) * 10) / 10;
}

