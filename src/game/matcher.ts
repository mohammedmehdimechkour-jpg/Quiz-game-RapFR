import { normalizeCompact, normalizeText } from './itunesParser';
import { NormalizedTrack } from './types';

/**
 * Known aliases mapping (normalized compact key -> canonical compact target).
 */
export const ARTIST_ALIASES: Record<string, string[]> = {
  'La Mano 1.9': ['lamano', 'la mano', 'lamano19', 'la mano 19', 'la mano 1.9'],
  'Le Crime': ['lecrime', 'le crime'],
  'Bello & Dallas': ['bello et dallas', 'bello dallas', 'bello&dallas', 'bellodallas'],
  Gims: ['maitre gims', 'maitregims', 'gims', 'm gims'],
  Ven1: ['ven 1', 'ven1', 'ven un'],
  Saïf: ['saif', 'saïf'],
  'Mous-K': ['mous k', 'mousk', 'mous-k'],
  'Koba LaD': ['koba', 'koba lad', 'kobalad', 'koba la d'],
  Guy2Bezbar: ['g2b', 'guy2bezbar', 'guy 2 bezbar', 'guy2b'],
  Booba: ['b2o', 'b2oba', 'duc', 'le duc', 'booba'],
  Damso: ['dems', 'damso'],
  'Triangle des Bermudes': ['triangle des bermudes', 'triangle', 'tdb'],
  Werenoi: ['werenoi', 'were noi'],
  Tiakola: ['tiakola', 'tiako'],
  Ninho: ['ninho', 'ni'],
  Jul: ['jul', 'j u l'],
  'Nono La Grinta': ['nono la grinta', 'nono'],
  Jolagreen23: ['jolagreen23', 'jolagreen', 'jola green 23', 'jola green', 'jola'],
  Genezio: ['genezio', 'génézio'],
  Timar: ['timar'],
  'Aya Nakamura': ['aya nakamura', 'aya'],
  Keblack: ['keblack', 'ke black'],
  Theodora: ['theodora', 'théodora'],
};

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function maxAllowedDistance(targetCompactLength: number): number {
  if (targetCompactLength <= 3) return 0;
  if (targetCompactLength <= 7) return 1;
  return 2;
}

function getCanonicalAliasVariants(target: string): string[] {
  const variants = new Set<string>([target]);
  const targetCompact = normalizeCompact(target);

  for (const [canonical, aliases] of Object.entries(ARTIST_ALIASES)) {
    const canonicalCompact = normalizeCompact(canonical);
    if (
      canonicalCompact === targetCompact ||
      aliases.some((alias) => normalizeCompact(alias) === targetCompact)
    ) {
      variants.add(canonical);
      for (const alias of aliases) {
        variants.add(alias);
      }
    }
  }

  return Array.from(variants);
}

/**
 * Checks if a user's guess matches a specific target string (artist name or track title),
 * supporting case/accent/hyphen insensitivity, aliases, and Levenshtein typo tolerance.
 */
export function isFuzzyMatch(
  guess: string,
  target: string,
  isArtist = false
): boolean {
  const guessCompact = normalizeCompact(guess);
  const targetCompact = normalizeCompact(target);
  if (!guessCompact || !targetCompact) return false;

  const candidates = isArtist ? getCanonicalAliasVariants(target) : [target];

  for (const candidate of candidates) {
    const candCompact = normalizeCompact(candidate);
    if (!candCompact) continue;

    if (guessCompact === candCompact) return true;

    const maxDist = maxAllowedDistance(candCompact.length);
    if (maxDist > 0 && Math.abs(guessCompact.length - candCompact.length) <= maxDist) {
      if (levenshteinDistance(guessCompact, candCompact) <= maxDist) {
        return true;
      }
    }
  }

  // For multi-word titles, also check normalized text without leading French articles
  // if the title is long enough (>= 5 chars after article)
  if (!isArtist) {
    const strippedTarget = normalizeText(target).replace(/^(?:le |la |les |l'|un |une |des )/, '');
    const strippedGuess = normalizeText(guess).replace(/^(?:le |la |les |l'|un |une |des )/, '');
    const scTarget = normalizeCompact(strippedTarget);
    const scGuess = normalizeCompact(strippedGuess);
    if (scTarget.length >= 5 && scGuess.length >= 5) {
      if (scGuess === scTarget) return true;
      const dist = maxAllowedDistance(scTarget.length);
      if (Math.abs(scGuess.length - scTarget.length) <= dist) {
        if (levenshteinDistance(scGuess, scTarget) <= dist) return true;
      }
    }
  }

  return false;
}

export interface GuessEvaluationResult {
  matchedMainArtist: boolean;
  matchedFeaturedArtists: string[];
  matchedTitle: boolean;
  matchedAny: boolean;
  alreadyFound: boolean;
}

/**
 * Evaluates a free-text player guess against all targets on the current track.
 * Supports entering a single target OR combined answers like "Ninho - Jefe".
 */
export function evaluateFreeGuess(
  rawGuess: string,
  track: NormalizedTrack,
  currentFound: {
    mainArtist: boolean;
    featuredArtists: string[];
    title: boolean;
  }
): GuessEvaluationResult {
  const trimmed = rawGuess.trim();
  if (!trimmed) {
    return {
      matchedMainArtist: false,
      matchedFeaturedArtists: [],
      matchedTitle: false,
      matchedAny: false,
      alreadyFound: false,
    };
  }

  // Candidate segments: always test the full input first, plus split chunks if separated by " - " or " / "
  const segments = [trimmed];
  if (/\s+[-–—/]\s+/.test(trimmed)) {
    segments.push(...trimmed.split(/\s+[-–—/]\s+/).map((s) => s.trim()).filter(Boolean));
  }

  let matchedMainArtist = false;
  const matchedFeaturedArtists: string[] = [];
  let matchedTitle = false;
  let alreadyFound = false;

  const foundFeatSet = new Set(currentFound.featuredArtists.map(normalizeCompact));

  for (const segment of segments) {
    if (isFuzzyMatch(segment, track.mainArtist, true)) {
      if (!currentFound.mainArtist) {
        matchedMainArtist = true;
      } else {
        alreadyFound = true;
      }
    }

    for (const feat of track.featuredArtists) {
      if (isFuzzyMatch(segment, feat, true)) {
        const key = normalizeCompact(feat);
        if (!foundFeatSet.has(key) && !matchedFeaturedArtists.includes(feat)) {
          matchedFeaturedArtists.push(feat);
        } else {
          alreadyFound = true;
        }
      }
    }

    if (isFuzzyMatch(segment, track.cleanTitle, false)) {
      if (!currentFound.title) {
        matchedTitle = true;
      } else {
        alreadyFound = true;
      }
    }
  }

  const matchedAny =
    matchedMainArtist || matchedFeaturedArtists.length > 0 || matchedTitle;

  return {
    matchedMainArtist,
    matchedFeaturedArtists,
    matchedTitle,
    matchedAny,
    alreadyFound: !matchedAny && alreadyFound,
  };
}
