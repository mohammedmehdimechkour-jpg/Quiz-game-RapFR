import { ARTISTS_CATALOG } from './artists';
import { normalizeCompact } from './itunesParser';
import { NormalizedTrack, QcmRoundQuestions } from './types';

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

/**
 * Builds deterministic 4-choice QCM options for a track:
 * 1. Main artist among 4 French rap artists
 * 2. Featuring artist(s) among 4 choices (if track has feats)
 * 3. Track title among 4 real songs by this artist (falling back to pool if artist has <4 songs)
 */
export function buildQcmQuestions(
  track: NormalizedTrack,
  artistTracksMap: Map<string, NormalizedTrack[]>,
  allPoolTracks: NormalizedTrack[],
  rng: () => number = Math.random
): QcmRoundQuestions {
  const catalogNames = ARTISTS_CATALOG.map((a) => a.name);
  const mainCompact = normalizeCompact(track.mainArtist);
  const featCompacts = new Set(track.featuredArtists.map(normalizeCompact));

  // Prefer artists from the active loaded pool (e.g. Tendances & TikTok FR) so distractors
  // always feel cohesive with the chosen filter, falling back to ARTISTS_CATALOG if needed.
  const poolArtistMap = new Map<string, string>();
  for (const t of allPoolTracks) {
    const addCandidate = (name: string) => {
      const compact = normalizeCompact(name);
      if (!compact || compact === mainCompact || featCompacts.has(compact)) return;
      if (!poolArtistMap.has(compact)) {
        poolArtistMap.set(compact, name);
      }
    };
    addCandidate(t.mainArtist);
    for (const f of t.featuredArtists) {
      addCandidate(f);
    }
  }

  const poolArtistNames = Array.from(poolArtistMap.values());
  const catalogFallbackNames = catalogNames.filter((name) => {
    const c = normalizeCompact(name);
    return c !== mainCompact && !featCompacts.has(c) && !poolArtistMap.has(c);
  });

  const orderedDistractorPool =
    poolArtistNames.length >= 3
      ? [...shuffleArray(poolArtistNames, rng), ...shuffleArray(catalogFallbackNames, rng)]
      : shuffleArray([...poolArtistNames, ...catalogFallbackNames], rng);

  // 1. Artist choices (4 choices)
  const artistDistractors = orderedDistractorPool.slice(0, 3);
  const artistChoices = shuffleArray([track.mainArtist, ...artistDistractors], rng);

  // 2. Feat choices (4 choices if track has feats)
  const featAnswerLabel = formatFeatLabel(track.featuredArtists);
  let featChoices: string[] = [];

  if (track.featuredArtists.length > 0) {
    const shuffledPool =
      poolArtistNames.length >= 3
        ? [...shuffleArray(poolArtistNames, rng), ...shuffleArray(catalogFallbackNames, rng)]
        : shuffleArray([...poolArtistNames, ...catalogFallbackNames], rng);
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
  const directMainTracks = allPoolTracks.filter(
    (t) => normalizeCompact(t.mainArtist) === mainCompact
  );
  const sameArtistTracks =
    directMainTracks.length >= 4
      ? directMainTracks
      : artistTracksMap.get(track.mainArtist) ||
        artistTracksMap.get(track.sourceArtistName) ||
        directMainTracks;

  const uniqueSameArtistTitles: string[] = [];
  const seenTitles = new Set<string>([targetTitleCompact]);

  for (const t of shuffleArray(sameArtistTracks, rng)) {
    const key = normalizeCompact(t.cleanTitle);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    uniqueSameArtistTitles.push(t.cleanTitle);
    if (uniqueSameArtistTitles.length >= 3) break;
  }

  // Fallback if artist has fewer than 4 songs on iTunes
  if (uniqueSameArtistTitles.length < 3) {
    for (const t of shuffleArray(allPoolTracks, rng)) {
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
