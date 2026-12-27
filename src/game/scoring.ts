import { getDifficultyMultiplier } from './difficulty';
import {
  DifficultyLevel,
  NormalizedTrack,
  RankInfo,
  RoundOutcome,
  RoundScoreBreakdown,
} from './types';

export const POINTS_MAIN_ARTIST = 100;
export const POINTS_PER_FEAT = 75;
export const POINTS_TITLE = 100;
export const POINTS_COMBO_BONUS = 50;
export const MAX_SPEED_BONUS = 50;

export function calculateRoundScore(params: {
  track: NormalizedTrack;
  foundMainArtist: boolean;
  foundFeaturedCount: number;
  foundTitle: boolean;
  timeRemaining: number;
  totalTime: number;
  difficulty?: DifficultyLevel;
}): RoundScoreBreakdown {
  const {
    track,
    foundMainArtist,
    foundFeaturedCount,
    foundTitle,
    timeRemaining,
    totalTime,
    difficulty = 'normal',
  } = params;

  const totalFeats = track.featuredArtists.length;
  const clampedFeats = Math.min(Math.max(0, foundFeaturedCount), totalFeats);

  const mainArtistPoints = foundMainArtist ? POINTS_MAIN_ARTIST : 0;
  const featuredPoints = clampedFeats * POINTS_PER_FEAT;
  const titlePoints = foundTitle ? POINTS_TITLE : 0;

  const isFullCombo =
    foundMainArtist && foundTitle && clampedFeats === totalFeats;

  const comboBonus = isFullCombo ? POINTS_COMBO_BONUS : 0;

  const totalTargets = 2 + totalFeats;
  const foundTargets =
    (foundMainArtist ? 1 : 0) + (foundTitle ? 1 : 0) + clampedFeats;

  const timeRatio =
    totalTime > 0 ? Math.min(1, Math.max(0, timeRemaining / totalTime)) : 0;

  // Award speed bonus proportional to time remaining and completion ratio
  const speedBonus =
    foundTargets > 0 && timeRatio > 0
      ? Math.round(timeRatio * MAX_SPEED_BONUS * (foundTargets / totalTargets))
      : 0;

  const baseTotal =
    mainArtistPoints + featuredPoints + titlePoints + comboBonus + speedBonus;
  const multiplier = getDifficultyMultiplier(difficulty);
  const total = Math.round(baseTotal * multiplier);

  return {
    mainArtistPoints,
    featuredPoints,
    titlePoints,
    comboBonus,
    speedBonus,
    multiplier,
    total,
    isFullCombo,
  };
}

export function calculateMaxPossibleBaseScore(outcomes: RoundOutcome[]): number {
  return outcomes.reduce((acc, outcome) => {
    const featPts = outcome.track.featuredArtists.length * POINTS_PER_FEAT;
    return acc + POINTS_MAIN_ARTIST + POINTS_TITLE + featPts + POINTS_COMBO_BONUS;
  }, 0);
}

export function calculateRank(totalScore: number, outcomes: RoundOutcome[]): RankInfo {
  const maxBase = calculateMaxPossibleBaseScore(outcomes);
  const percentage =
    maxBase > 0 ? Math.min(100, Math.round((totalScore / maxBase) * 100)) : 0;

  if (percentage >= 90) {
    return {
      title: 'Disque de Diamant',
      tier: 'diamond',
      tagline: 'Maîtrise absolue du Rap FR. Aucune prod ne te résiste.',
      percentage,
    };
  }
  if (percentage >= 70) {
    return {
      title: 'Disque de Platine',
      tier: 'platinum',
      tagline: 'Oreille affûtée et culture solide sur toute la scène.',
      percentage,
    };
  }
  if (percentage >= 50) {
    return {
      title: "Disque d'Or",
      tier: 'gold',
      tagline: 'Très belle session, tu connais tes classiques et la relève.',
      percentage,
    };
  }
  if (percentage >= 25) {
    return {
      title: 'Connaisseur',
      tier: 'silver',
      tagline: 'De bons réflexes, encore quelques refrains à réviser.',
      percentage,
    };
  }
  return {
    title: 'Auditeur',
    tier: 'bronze',
    tagline: 'Échauffement terminé : relance une session pour monter en certification.',
    percentage,
  };
}
