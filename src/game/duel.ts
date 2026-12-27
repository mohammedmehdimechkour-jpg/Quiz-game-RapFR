import { calculateRank, calculateRoundScore } from './scoring';
import {
  DifficultyLevel,
  DuelPlayerRoundResult,
  DuelRoundOutcome,
  NormalizedTrack,
  PlayerId,
  RankInfo,
  RoundOutcome,
} from './types';

export interface DuelPlayerSummary {
  totalScore: number;
  artistsFound: number;
  featsFound: number;
  titlesFound: number;
  combos: number;
  roundsWon: number;
  rank: RankInfo;
}

export interface DuelMatchSummary {
  p1: DuelPlayerSummary;
  p2: DuelPlayerSummary;
  totalTracks: number;
  totalFeats: number;
  winner: PlayerId | 'draw';
  scoreDelta: number;
}

export function buildDuelRoundOutcome(params: {
  track: NormalizedTrack;
  totalTime: number;
  skipped: boolean;
  difficulty?: DifficultyLevel;
  p1: {
    foundMainArtist: boolean;
    foundFeaturedArtists: string[];
    foundTitle: boolean;
    timeRemaining: number;
  };
  p2: {
    foundMainArtist: boolean;
    foundFeaturedArtists: string[];
    foundTitle: boolean;
    timeRemaining: number;
  };
}): DuelRoundOutcome {
  const { track, totalTime, skipped, difficulty = 'normal', p1, p2 } = params;

  const p1Breakdown = calculateRoundScore({
    track,
    foundMainArtist: p1.foundMainArtist,
    foundFeaturedCount: p1.foundFeaturedArtists.length,
    foundTitle: p1.foundTitle,
    timeRemaining: p1.timeRemaining,
    totalTime,
    difficulty,
  });

  const p2Breakdown = calculateRoundScore({
    track,
    foundMainArtist: p2.foundMainArtist,
    foundFeaturedCount: p2.foundFeaturedArtists.length,
    foundTitle: p2.foundTitle,
    timeRemaining: p2.timeRemaining,
    totalTime,
    difficulty,
  });

  const p1Result: DuelPlayerRoundResult = {
    ...p1,
    breakdown: p1Breakdown,
  };

  const p2Result: DuelPlayerRoundResult = {
    ...p2,
    breakdown: p2Breakdown,
  };

  const roundWinner: PlayerId | 'draw' =
    p1Breakdown.total > p2Breakdown.total
      ? 'p1'
      : p2Breakdown.total > p1Breakdown.total
        ? 'p2'
        : 'draw';

  return {
    track,
    totalTime,
    skipped,
    p1: p1Result,
    p2: p2Result,
    roundWinner,
  };
}

function toSoloOutcomes(
  duelOutcomes: DuelRoundOutcome[],
  player: PlayerId
): RoundOutcome[] {
  return duelOutcomes.map((d) => ({
    track: d.track,
    foundMainArtist: d[player].foundMainArtist,
    foundFeaturedArtists: d[player].foundFeaturedArtists,
    foundTitle: d[player].foundTitle,
    timeRemaining: d[player].timeRemaining,
    totalTime: d.totalTime,
    skipped: d.skipped,
    breakdown: d[player].breakdown,
  }));
}

export function summarizeDuelMatch(
  outcomes: DuelRoundOutcome[]
): DuelMatchSummary {
  const totalTracks = outcomes.length;
  const totalFeats = outcomes.reduce(
    (sum, o) => sum + o.track.featuredArtists.length,
    0
  );

  const summarizePlayer = (player: PlayerId): DuelPlayerSummary => {
    const totalScore = outcomes.reduce(
      (sum, o) => sum + o[player].breakdown.total,
      0
    );
    const artistsFound = outcomes.filter((o) => o[player].foundMainArtist).length;
    const featsFound = outcomes.reduce(
      (sum, o) => sum + o[player].foundFeaturedArtists.length,
      0
    );
    const titlesFound = outcomes.filter((o) => o[player].foundTitle).length;
    const combos = outcomes.filter((o) => o[player].breakdown.isFullCombo).length;
    const roundsWon = outcomes.filter((o) => o.roundWinner === player).length;
    const rank = calculateRank(totalScore, toSoloOutcomes(outcomes, player));

    return {
      totalScore,
      artistsFound,
      featsFound,
      titlesFound,
      combos,
      roundsWon,
      rank,
    };
  };

  const p1 = summarizePlayer('p1');
  const p2 = summarizePlayer('p2');

  const winner: PlayerId | 'draw' =
    p1.totalScore > p2.totalScore
      ? 'p1'
      : p2.totalScore > p1.totalScore
        ? 'p2'
        : 'draw';

  return {
    p1,
    p2,
    totalTracks,
    totalFeats,
    winner,
    scoreDelta: Math.abs(p1.totalScore - p2.totalScore),
  };
}

export function sanitizePlayerName(raw: string, fallback: string): string {
  const cleaned = raw.trim().slice(0, 18);
  return cleaned || fallback;
}
