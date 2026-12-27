import { ARTISTS_CATALOG } from './artists';
import { normalizeCompact } from './itunesParser';
import { DifficultyLevel, NormalizedTrack, QcmRoundQuestions } from './types';

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const FALLBACK_FR_RAP_TITLES = [
  'Bande Organisée',
  'Jefe',
  'Au DD',
  'Réseaux',
  'Mélodie',
  'Bolide Allemand',
  'Petit Génie',
  'Casanova',
  'DkR',
  'Macarena',
  'Tchikita',
  'Sapés comme jamais',
];

export function formatFeatLabel(featuredArtists: string[]): string {
  if (featuredArtists.length === 0) return '';
  if (featuredArtists.length === 1) return featuredArtists[0];
  return featuredArtists.join(' & ');
}

function getArtistCategory(artistName: string): 'new_wave' | 'classics' | null {
  const target = normalizeCompact(artistName);
  const entry = ARTISTS_CATALOG.find((a) => normalizeCompact(a.name) === target);
  return entry ? entry.category : null;
}

/**
 * Scores how close a candidate distractor track is to the target track (lower = closer/harder).
 * Used in Hard & Legend QCM modes to pick ultra-plausible distractors from the same artist/album.
 */
function computeTitleDistractorDistance(
  target: NormalizedTrack,
  candidate: NormalizedTrack,
  difficulty: DifficultyLevel
): number {
  let dist = 0;

  // Strongly prefer same album (especially in Hard & Legend)
  const sameAlbum =
    normalizeCompact(target.albumName) === normalizeCompact(candidate.albumName);
  dist += sameAlbum ? 0 : difficulty === 'legend' ? 2.5 : 1.5;

  // Prefer similar popularity percentile (e.g. deep cuts paired with deep cuts)
  const pctA = target.popularityPercentile ?? 0.5;
  const pctB = candidate.popularityPercentile ?? 0.5;
  dist += Math.abs(pctA - pctB) * (difficulty === 'legend' ? 5 : 2.5);

  // In Legend mode, also prefer titles of similar character length
  if (difficulty === 'legend') {
    const lenDiff = Math.abs(target.cleanTitle.length - candidate.cleanTitle.length);
    dist += Math.min(lenDiff, 15) * 0.15;
  }

  return dist;
}

/**
 * Builds deterministic 4-choice QCM options for a track:
 * 1. Main artist among 4 French rap artists (same style/era prioritized in Hard/Legend)
 * 2. Featuring artist(s) among 4 choices (if track has feats)
 * 3. Track title among 4 real songs by this artist (ultra-close album/deep-cut choices in Hard/Legend)
 */
export function buildQcmQuestions(
  track: NormalizedTrack,
  artistTracksMap: Map<string, NormalizedTrack[]>,
  allPoolTracks: NormalizedTrack[],
  rng: () => number = Math.random,
  difficulty: DifficultyLevel = 'normal'
): QcmRoundQuestions {
  const catalogNames = ARTISTS_CATALOG.map((a) => a.name);
  const mainCompact = normalizeCompact(track.mainArtist);
  const featCompacts = new Set(track.featuredArtists.map(normalizeCompact));
  const targetCategory = getArtistCategory(track.mainArtist);
  const tightenDistractors = difficulty === 'hard' || difficulty === 'legend';

  // Prefer lead artists from the active loaded pool (e.g. Tendances 100 % Rap FR) so
  // distractors always come from the active Rap FR artist pool rather than obscure guest credits.
  const poolArtistMap = new Map<string, string>();
  for (const t of allPoolTracks) {
    const compact = normalizeCompact(t.mainArtist);
    if (!compact || compact === mainCompact || featCompacts.has(compact)) continue;
    if (!poolArtistMap.has(compact)) {
      poolArtistMap.set(compact, t.mainArtist);
    }
  }

  const poolArtistNames = Array.from(poolArtistMap.values());
  const catalogFallbackNames = catalogNames.filter((name) => {
    const c = normalizeCompact(name);
    return c !== mainCompact && !featCompacts.has(c) && !poolArtistMap.has(c);
  });

  const prioritizeSameStyle = (names: string[]): string[] => {
    if (!tightenDistractors || !targetCategory) {
      return shuffleArray(names, rng);
    }
    const sameStyle = names.filter((n) => getArtistCategory(n) === targetCategory);
    const otherStyle = names.filter((n) => getArtistCategory(n) !== targetCategory);
    return [...shuffleArray(sameStyle, rng), ...shuffleArray(otherStyle, rng)];
  };

  const orderedDistractorPool =
    poolArtistNames.length >= 3
      ? [
          ...prioritizeSameStyle(poolArtistNames),
          ...prioritizeSameStyle(catalogFallbackNames),
        ]
      : prioritizeSameStyle([...poolArtistNames, ...catalogFallbackNames]);

  // 1. Artist choices (4 choices)
  const artistDistractors = orderedDistractorPool.slice(0, 3);
  const artistChoices = shuffleArray([track.mainArtist, ...artistDistractors], rng);

  // 2. Feat choices (4 choices if track has feats)
  const featAnswerLabel = formatFeatLabel(track.featuredArtists);
  let featChoices: string[] = [];

  if (track.featuredArtists.length > 0) {
    const shuffledPool =
      poolArtistNames.length >= 3
        ? [
            ...prioritizeSameStyle(poolArtistNames),
            ...prioritizeSameStyle(catalogFallbackNames),
          ]
        : prioritizeSameStyle([...poolArtistNames, ...catalogFallbackNames]);
    const distractors: string[] = [];

    if (track.featuredArtists.length === 1) {
      distractors.push(...shuffledPool.slice(0, 3));
    } else {
      // Multi-feat: craft plausible duo distractors of matching count
      const count = track.featuredArtists.length;
      for (let i = 0; i < 3; i++) {
        const slice = shuffledPool.slice(i * count, i * count + count);
        if (slice.length === count) {
          distractors.push(slice.join(' & '));
        } else if (shuffledPool[i]) {
          distractors.push(shuffledPool[i]);
        }
      }
    }

    featChoices = shuffleArray([featAnswerLabel, ...distractors.slice(0, 3)], rng);
  }

  // 3. Title choices (4 real songs of this artist first)
  const targetTitleCompact = normalizeCompact(track.cleanTitle);
  const mapTracks =
    artistTracksMap.get(track.mainArtist) ||
    artistTracksMap.get(track.sourceArtistName) ||
    [];
  const directMainTracks = allPoolTracks.filter(
    (t) => normalizeCompact(t.mainArtist) === mainCompact
  );

  // Combine same-artist tracks from both map and pool so Hard/Legend have full discography to draw tight distractors from
  const sameArtistCandidates: NormalizedTrack[] = [];
  const seenSameId = new Set<number>();
  for (const t of [...mapTracks, ...directMainTracks]) {
    if (seenSameId.has(t.trackId)) continue;
    seenSameId.add(t.trackId);
    sameArtistCandidates.push(t);
  }

  let orderedSameArtist: NormalizedTrack[];
  if (tightenDistractors) {
    // Shuffle first to break ties randomly, then sort by closeness (same album, similar popularity, similar length)
    orderedSameArtist = shuffleArray(sameArtistCandidates, rng).sort(
      (a, b) =>
        computeTitleDistractorDistance(track, a, difficulty) -
        computeTitleDistractorDistance(track, b, difficulty)
    );
  } else {
    orderedSameArtist = shuffleArray(sameArtistCandidates, rng);
  }

  const uniqueSameArtistTitles: string[] = [];
  const seenTitles = new Set<string>([targetTitleCompact]);

  for (const t of orderedSameArtist) {
    const key = normalizeCompact(t.cleanTitle);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    uniqueSameArtistTitles.push(t.cleanTitle);
    if (uniqueSameArtistTitles.length >= 3) break;
  }

  // Fallback if artist has fewer than 4 songs on iTunes
  if (uniqueSameArtistTitles.length < 3) {
    const fallbackPool = tightenDistractors
      ? shuffleArray(allPoolTracks, rng).sort(
          (a, b) =>
            computeTitleDistractorDistance(track, a, difficulty) -
            computeTitleDistractorDistance(track, b, difficulty)
        )
      : shuffleArray(allPoolTracks, rng);

    for (const t of fallbackPool) {
      const key = normalizeCompact(t.cleanTitle);
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      uniqueSameArtistTitles.push(t.cleanTitle);
      if (uniqueSameArtistTitles.length >= 3) break;
    }
  }

  if (uniqueSameArtistTitles.length < 3) {
    for (const fallbackTitle of shuffleArray(FALLBACK_FR_RAP_TITLES, rng)) {
      const key = normalizeCompact(fallbackTitle);
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      uniqueSameArtistTitles.push(fallbackTitle);
      if (uniqueSameArtistTitles.length >= 3) break;
    }
  }

  const titleChoices = shuffleArray(
    [track.cleanTitle, ...uniqueSameArtistTitles.slice(0, 3)],
    rng
  );

  return {
    artistChoices,
    featChoices,
    featAnswerLabel,
    titleChoices,
  };
}
