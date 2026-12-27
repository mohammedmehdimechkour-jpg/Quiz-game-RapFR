import {
  computeTrackPopularityScore,
  SearchRankLookup,
  sortAndRankByPopularity,
} from './difficulty';
import { ArtistCatalogEntry, NormalizedTrack, RawItunesItem } from './types';

const PROTECTED_GROUPS: Array<{ pattern: RegExp; token: string; canonical: string }> = [
  {
    pattern: /\bbello(?:\s*(?:&|et|,|x|\+)?\s*|et)dallas\b/gi,
    token: '__BELLO_DALLAS__',
    canonical: 'Bello & Dallas',
  },
  {
    pattern: /\btriangle\s+des\s+bermudes\b/gi,
    token: '__TRIANGLE_BERMUDES__',
    canonical: 'Triangle des Bermudes',
  },
];

/**
 * Returns true if the given artist name (lowercased, accent-stripped)
 * contains both "bello" and "dallas" regardless of separator (&, et, ,, x, space, or joined).
 */
export function isBelloDallasArtistName(input: string): boolean {
  if (!input) return false;
  const asciiLower = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return asciiLower.includes('bello') && asciiLower.includes('dallas');
}

function isExactBelloDallasCanonical(input: string): boolean {
  const compact = normalizeCompact(input);
  return compact === 'bellodallas' || compact === 'belloetdallas';
}

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9.\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCompact(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function protectGroupNames(text: string): string {
  let out = text;
  for (const group of PROTECTED_GROUPS) {
    out = out.replace(group.pattern, group.token);
  }
  return out;
}

function restoreGroupName(text: string): string {
  let out = text;
  for (const group of PROTECTED_GROUPS) {
    out = out.replaceAll(group.token, group.canonical);
  }
  return out.trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether an iTunes `artistName` strictly matches a Group B artist
 * (normalized, accent-insensitive, case-insensitive, word-bounded to prevent homonyms).
 */
export function matchesGroupBArtist(rawArtistName: string, requestedName: string): boolean {
  const normArtist = normalizeText(rawArtistName);
  const normReq = normalizeText(requestedName);
  if (!normArtist || !normReq) return false;

  // Special case: Bello & Dallas duo — accept any artistName containing both "bello" and "dallas"
  if (isBelloDallasArtistName(requestedName)) {
    return isBelloDallasArtistName(rawArtistName);
  }

  // Word-boundary check so short names like "SCH", "PNL", "SDM", "PLK", "MHD", "Zola"
  // do not match unrelated longer names like "Schoolboy Q" or "Schatz".
  const boundaryRegex = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(normReq)}(?:$|[^a-z0-9])`);
  if (boundaryRegex.test(normArtist)) {
    return true;
  }

  // Also check compact equality for artists like "La Mano 1.9" vs "La Mano 19"
  const compactArtist = normalizeCompact(rawArtistName);
  const compactReq = normalizeCompact(requestedName);
  return compactArtist === compactReq;
}

export function splitArtistList(raw: string): string[] {
  if (!raw.trim()) return [];
  const protectedStr = protectGroupNames(raw);
  const parts = protectedStr
    .split(/\s*(?:,|&|\/|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bavec\b|\bwith\b|\bx\b|\bet\b)\s*/i)
    .map((part) => restoreGroupName(part.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '')))
    .filter((part) => part.length > 0);
  return parts;
}

export function extractTitleFeatures(rawTrackName: string): string[] {
  const feats: string[] = [];
  const regex = /[\(\[]\s*(?:feat\.?|ft\.?|featuring|avec|with)\s+([^\)\]]+)[\)\]]/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawTrackName)) !== null) {
    if (match[1]) {
      feats.push(...splitArtistList(match[1]));
    }
  }
  return feats;
}

export function cleanTrackTitle(rawTrackName: string): string {
  let cleaned = rawTrackName;

  // Remove parenthetical / bracketed feat, remix, live, version, bonus, clip mentions
  cleaned = cleaned.replace(
    /\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|avec|with)\s+[^\)\]]+[\)\]]/gi,
    ''
  );
  cleaned = cleaned.replace(
    /\s*[\(\[]\s*(?:remix|official|clip|bonus|version|radio edit|edit|live|acoustic|acoustique|instrumental|sped up|slowed|explicit|clean|deluxe|freestyle|colors show|booska|single|ep)[^\)\]]*[\)\]]/gi,
    ''
  );

  // Remove trailing "- Single", "- EP", "- Remix", "- Radio Edit", "- Bonus Track"
  cleaned = cleaned.replace(
    /\s*[-–—]\s*(?:single|ep|remix|radio edit|bonus track|live|acoustic|instrumental|freestyle).*$/i,
    ''
  );

  // Clean up leftover trailing punctuation or excess spaces
  cleaned = cleaned.replace(/\s+/g, ' ').replace(/\s*[-–—]\s*$/, '').trim();

  return cleaned || rawTrackName.trim();
}

export function upgradeArtworkUrl(url?: string): string {
  if (!url) return '';
  return url.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
}

function dedupeArtistNames(names: string[], excludeName: string): string[] {
  const excludeCompact = normalizeCompact(excludeName);
  const seen = new Set<string>([excludeCompact]);
  // Also prevent "Maitre Gims" duplicating "Gims"
  if (excludeCompact === 'gims') seen.add('maitregims');
  if (excludeCompact === 'maitregims') seen.add('gims');

  const result: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed) continue;
    const compact = normalizeCompact(trimmed);
    if (!compact || seen.has(compact)) continue;
    if (compact === 'maitregims' && seen.has('gims')) continue;
    if (compact === 'gims' && seen.has('maitregims')) continue;
    seen.add(compact);
    result.push(trimmed);
  }
  return result;
}

/**
 * Builds a popularity rank lookup (0 = highest relevance/popularity) from raw iTunes Search results.
 * Used for Group A artists (fetched via lookup?id=...) to align track popularity with real iTunes Search order.
 */
export function buildSearchRankLookup(
  searchItems: RawItunesItem[],
  artistName?: string
): SearchRankLookup {
  const byTrackId = new Map<number, number>();
  const byTitleKey = new Map<string, number>();
  let rank = 0;

  for (const item of searchItems) {
    if (item.wrapperType !== 'track' || item.kind !== 'song') continue;
    if (!item.trackId || !item.trackName || !item.artistName) continue;
    if (artistName && !matchesGroupBArtist(item.artistName, artistName)) {
      continue;
    }

    if (!byTrackId.has(item.trackId)) {
      byTrackId.set(item.trackId, rank);
    }
    const titleKey = normalizeCompact(cleanTrackTitle(item.trackName));
    if (titleKey && !byTitleKey.has(titleKey)) {
      byTitleKey.set(titleKey, rank);
    }
    rank += 1;
  }

  return {
    byTrackId,
    byTitleKey,
    totalResults: rank,
  };
}

/**
 * Parses and strictly filters raw iTunes results for a given catalog artist,
 * computing a deterministic popularity score and ranking tracks BEFORE any shuffle.
 */
export function parseItunesTracksForArtist(
  items: RawItunesItem[],
  artistEntry: ArtistCatalogEntry,
  searchRankLookup?: SearchRankLookup
): NormalizedTrack[] {
  const seenTitles = new Set<string>();
  const leadTracks: NormalizedTrack[] = [];
  const guestTracks: NormalizedTrack[] = [];

  const songItems = items.filter(
    (item) => item.wrapperType === 'track' && item.kind === 'song'
  );
  const totalSongs = Math.max(songItems.length, 1);

  for (let originalIndex = 0; originalIndex < songItems.length; originalIndex++) {
    const item = songItems[originalIndex];
    if (!item.previewUrl || !/^https?:\/\//i.test(item.previewUrl)) continue;
    if (!item.trackName || !item.artistName || !item.trackId) continue;

    // Group B strict verification to eliminate homonyms
    if (
      artistEntry.group === 'B' &&
      !matchesGroupBArtist(item.artistName, artistEntry.name)
    ) {
      continue;
    }

    const cleanTitle = cleanTrackTitle(item.trackName);
    const titleKey = normalizeCompact(cleanTitle);
    if (!titleKey || seenTitles.has(titleKey)) continue;
    seenTitles.add(titleKey);

    const artistNameParts = splitArtistList(item.artistName);
    const titleFeats = extractTitleFeatures(item.trackName);

    let mainArtist = artistEntry.name;
    let secondaryFromArtistField: string[] = [];
    let isLeadArtist = true;

    if (artistNameParts.length > 0) {
      const firstCompact = normalizeCompact(artistNameParts[0]);
      const entryCompact = normalizeCompact(artistEntry.name);
      const isSameAsEntry =
        firstCompact === entryCompact ||
        (entryCompact === 'gims' && firstCompact === 'maitregims') ||
        (isExactBelloDallasCanonical(artistEntry.name) &&
          isExactBelloDallasCanonical(artistNameParts[0]));

      if (isSameAsEntry) {
        mainArtist = artistEntry.name;
        secondaryFromArtistField = artistNameParts.slice(1);
        isLeadArtist = true;
      } else {
        mainArtist = artistNameParts[0];
        secondaryFromArtistField = artistNameParts.slice(1);
        isLeadArtist = false;
      }
    }

    const featuredArtists = dedupeArtistNames(
      [...secondaryFromArtistField, ...titleFeats],
      mainArtist
    );

    const releaseYear = item.releaseDate ? item.releaseDate.slice(0, 4) : undefined;

    const searchRank =
      searchRankLookup?.byTrackId.get(item.trackId) ??
      searchRankLookup?.byTitleKey.get(titleKey);
    const popularityScore = computeTrackPopularityScore({
      item,
      originalIndex,
      totalItems: totalSongs,
      isLeadArtist,
      searchRank,
      searchTotal: searchRankLookup?.totalResults,
    });

    const track: NormalizedTrack = {
      trackId: item.trackId,
      sourceArtistName: artistEntry.name,
      rawArtistName: item.artistName,
      rawTrackName: item.trackName,
      mainArtist,
      featuredArtists,
      cleanTitle,
      albumName: item.collectionName || 'Single',
      previewUrl: item.previewUrl,
      artworkUrl: upgradeArtworkUrl(item.artworkUrl100 || item.artworkUrl60),
      releaseYear,
      trackNumber: item.trackNumber,
      popularityScore,
    };

    if (isLeadArtist) {
      leadTracks.push(track);
    } else {
      guestTracks.push(track);
    }
  }

  // For Group B searches, prefer songs where the requested artist is the lead artist
  // so guest features on unrelated albums don't pollute single-artist pools or QCM titles.
  const selected =
    artistEntry.group === 'B' && leadTracks.length >= 3
      ? leadTracks
      : [...leadTracks, ...guestTracks];

  return sortAndRankByPopularity(selected);
}

const TRENDING_MIN_RELEASE_TIMESTAMP = Date.UTC(2024, 0, 1, 0, 0, 0);

/**
 * Strictly checks that an iTunes `releaseDate` (ISO timestamp or YYYY string)
 * is on or after January 1, 2024 (`minYear-01-01`). Missing/unparseable dates return false.
 */
export function isReleasedSince(
  releaseDateOrYear: string | undefined,
  minYear = 2024
): boolean {
  if (!releaseDateOrYear || !releaseDateOrYear.trim()) return false;
  const trimmed = releaseDateOrYear.trim();

  if (/^\d{4}$/.test(trimmed)) {
    const year = Number.parseInt(trimmed, 10);
    return Number.isFinite(year) && year >= minYear;
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isFinite(parsedMs)) {
    const minMs =
      minYear === 2024
        ? TRENDING_MIN_RELEASE_TIMESTAMP
        : Date.UTC(minYear, 0, 1, 0, 0, 0);
    return parsedMs >= minMs;
  }

  const yearPrefix = trimmed.slice(0, 4);
  if (/^\d{4}$/.test(yearPrefix)) {
    const year = Number.parseInt(yearPrefix, 10);
    return Number.isFinite(year) && year >= minYear;
  }

  return false;
}

/**
 * Strictly filters normalized tracks to keep ONLY:
 * 1. Songs released from `minYear`-01-01 onward (no fallback to older classics)
 * 2. Songs whose `mainArtist` exactly matches (normalized) an artist in `allowedArtistNames`
 * 3. Deduplicated songs with valid previewUrl & cleanTitle
 */
export function filterStrictTrendingRapFrTracks(
  tracks: NormalizedTrack[],
  allowedArtistNames: readonly string[],
  minYear = 2024
): NormalizedTrack[] {
  const allowedCompactSet = new Set(
    allowedArtistNames.map((name) => normalizeCompact(name)).filter(Boolean)
  );
  const allowsBelloDallas = allowedArtistNames.some((name) =>
    isBelloDallasArtistName(name)
  );

  const filtered = tracks.filter((track) => {
    if (!track.previewUrl || !/^https?:\/\//i.test(track.previewUrl)) {
      return false;
    }
    if (!isReleasedSince(track.releaseYear, minYear)) {
      return false;
    }
    const mainCompact = normalizeCompact(track.mainArtist);
    const matchesAllowed =
      (mainCompact && allowedCompactSet.has(mainCompact)) ||
      (allowsBelloDallas && isExactBelloDallasCanonical(track.mainArtist));
    if (!matchesAllowed) {
      return false;
    }
    return true;
  });

  return dedupeNormalizedTracks(filtered);
}

/**
 * Parses raw iTunes items for a Trending 100% Rap FR artist:
 * - Pre-filters raw items to `releaseDate >= 2024-01-01` so older songs cannot shadow newer titles
 * - Applies standard Group A/B parsing (strict homonym rejection, feat detection,
 *   protected group names "Bello & Dallas" and "Triangle des Bermudes", cleanTitle)
 * - Strictly rejects any track whose `mainArtist` is not in the closed Rap FR list
 */
export function parseTrendingRapFrTracksForArtist(
  items: RawItunesItem[],
  artistEntry: ArtistCatalogEntry,
  allowedArtistNames: readonly string[],
  minYear = 2024,
  searchRankLookup?: SearchRankLookup
): NormalizedTrack[] {
  const recentRawItems = items.filter(
    (item) =>
      item.wrapperType === 'track' &&
      item.kind === 'song' &&
      isReleasedSince(item.releaseDate, minYear)
  );

  const parsed = parseItunesTracksForArtist(
    recentRawItems,
    artistEntry,
    searchRankLookup
  );
  const strictlyFiltered = filterStrictTrendingRapFrTracks(
    parsed,
    allowedArtistNames,
    minYear
  );
  return sortAndRankByPopularity(strictlyFiltered);
}

/**
 * Deduplicates normalized tracks by trackId and by normalized (mainArtist + cleanTitle) / cleanTitle.
 */
export function dedupeNormalizedTracks(
  tracks: NormalizedTrack[]
): NormalizedTrack[] {
  const seenIds = new Set<number>();
  const seenTitleKeys = new Set<string>();
  const out: NormalizedTrack[] = [];

  for (const t of tracks) {
    if (seenIds.has(t.trackId)) continue;
    const titleKey = normalizeCompact(t.cleanTitle);
    const pairKey = `${normalizeCompact(t.mainArtist)}::${titleKey}`;
    if (!titleKey || seenTitleKeys.has(pairKey) || seenTitleKeys.has(titleKey)) {
      continue;
    }
    seenIds.add(t.trackId);
    seenTitleKeys.add(pairKey);
    seenTitleKeys.add(titleKey);
    out.push(t);
  }
  return out;
}


