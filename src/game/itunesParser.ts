import { ArtistCatalogEntry, NormalizedTrack, RawItunesItem } from './types';

const PROTECTED_GROUPS: Array<{ pattern: RegExp; token: string; canonical: string }> = [
  {
    pattern: /\bbello\s*(?:&|et)\s*dallas\b/gi,
    token: '__BELLO_DALLAS__',
    canonical: 'Bello & Dallas',
  },
  {
    pattern: /\btriangle\s+des\s+bermudes\b/gi,
    token: '__TRIANGLE_BERMUDES__',
    canonical: 'Triangle des Bermudes',
  },
];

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

  // Special case: "Bello & Dallas" might appear as "Bello et Dallas" or "Bello & Dallas"
  if (normReq === 'bello & dallas') {
    return /\bbello\s*(?:&|et)\s*dallas\b/.test(normArtist);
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
 * Parses and strictly filters raw iTunes results for a given catalog artist.
 */
export function parseItunesTracksForArtist(
  items: RawItunesItem[],
  artistEntry: ArtistCatalogEntry
): NormalizedTrack[] {
  const seenTitles = new Set<string>();
  const leadTracks: NormalizedTrack[] = [];
  const guestTracks: NormalizedTrack[] = [];

  for (const item of items) {
    if (item.wrapperType !== 'track' || item.kind !== 'song') continue;
    if (!item.previewUrl || !/^https?:\/\//i.test(item.previewUrl)) continue;
    if (!item.trackName || !item.artistName || !item.trackId) continue;

    // Group B strict verification to eliminate homonyms
    if (artistEntry.group === 'B' && !matchesGroupBArtist(item.artistName, artistEntry.name)) {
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
        (entryCompact === 'gims' && firstCompact === 'maitregims');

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
    };

    if (isLeadArtist) {
      leadTracks.push(track);
    } else {
      guestTracks.push(track);
    }
  }

  // For Group B searches, prefer songs where the requested artist is the lead artist
  // so guest features on unrelated albums don't pollute single-artist pools or QCM titles.
  if (artistEntry.group === 'B' && leadTracks.length >= 3) {
    return leadTracks;
  }

  return [...leadTracks, ...guestTracks];
}

export interface RawRssLink {
  attributes?: {
    rel?: string;
    type?: string;
    href?: string;
  };
}

export interface RawRssEntry {
  id?: {
    label?: string;
    attributes?: {
      'im:id'?: string;
    };
  };
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:collection'?: {
    'im:name'?: { label?: string };
  };
  'im:image'?: Array<{
    label?: string;
    attributes?: { height?: string };
  }>;
  'im:releaseDate'?: {
    label?: string;
  };
  category?: {
    attributes?: {
      term?: string;
      label?: string;
    };
  };
  link?: RawRssLink | RawRssLink[];
}

export interface RawRssTopSongsResponse {
  feed?: {
    entry?: RawRssEntry[];
  };
}

const PREFERRED_TRENDING_GENRE_PATTERNS: RegExp[] = [
  /hip[\s-]?hop/i,
  /\brap\b/i,
  /\bpop\b/i,
  /r&b|rnb|\bsoul\b/i,
  /\bafro/i,
  /french\s*pop/i,
  /musique\s*fran/i,
  /vari[eé]t[eé]/i,
  /\burbain|\burban\b/i,
  /dancehall|reggaeton|latino|world|musiques?\s+du\s+monde/i,
];

export function isPreferredTrendingGenre(genre?: string): boolean {
  if (!genre || !genre.trim()) return true;
  return PREFERRED_TRENDING_GENRE_PATTERNS.some((re) => re.test(genre));
}

function buildNormalizedTrackFromFields(params: {
  trackId: number;
  rawArtistName: string;
  rawTrackName: string;
  albumName?: string;
  previewUrl: string;
  artworkUrl?: string;
  releaseDate?: string;
}): NormalizedTrack | null {
  const {
    trackId,
    rawArtistName,
    rawTrackName,
    albumName,
    previewUrl,
    artworkUrl,
    releaseDate,
  } = params;

  if (!trackId || !rawArtistName.trim() || !rawTrackName.trim()) return null;
  if (!previewUrl || !/^https?:\/\//i.test(previewUrl)) return null;

  const cleanTitle = cleanTrackTitle(rawTrackName);
  if (!normalizeCompact(cleanTitle)) return null;

  const artistNameParts = splitArtistList(rawArtistName);
  const titleFeats = extractTitleFeatures(rawTrackName);

  const mainArtist =
    artistNameParts.length > 0 ? artistNameParts[0] : rawArtistName.trim();
  const secondaryFromArtistField =
    artistNameParts.length > 1 ? artistNameParts.slice(1) : [];

  const featuredArtists = dedupeArtistNames(
    [...secondaryFromArtistField, ...titleFeats],
    mainArtist
  );

  const releaseYear = releaseDate ? releaseDate.slice(0, 4) : undefined;

  return {
    trackId,
    sourceArtistName: mainArtist,
    rawArtistName: rawArtistName.trim(),
    rawTrackName: rawTrackName.trim(),
    mainArtist,
    featuredArtists,
    cleanTitle,
    albumName: albumName?.trim() || 'Single',
    previewUrl,
    artworkUrl: upgradeArtworkUrl(artworkUrl),
    releaseYear,
  };
}

export interface ParsedRssTopSongs {
  tracks: NormalizedTrack[];
  lookupIds: number[];
}

/**
 * Parses Apple iTunes FR Top Songs RSS JSON (`topsongs/limit=100/json`).
 * Prioritizes Hip-Hop/Rap, Pop, R&B, Afrobeats & Musique française and recent releases.
 * Returns normalized tracks that already carry a valid `audio/x-m4a` enclosure preview,
 * plus track IDs that can be resolved via `itunes.apple.com/lookup?id=...&country=FR`.
 */
export function parseRssTopSongsFeed(
  feedJson: RawRssTopSongsResponse
): ParsedRssTopSongs {
  const entries = feedJson?.feed?.entry;
  if (!Array.isArray(entries) || entries.length === 0) {
    return { tracks: [], lookupIds: [] };
  }

  const preferredTracks: NormalizedTrack[] = [];
  const otherTracks: NormalizedTrack[] = [];
  const preferredLookupIds: number[] = [];
  const otherLookupIds: number[] = [];

  for (const entry of entries) {
    const rawId = entry.id?.attributes?.['im:id'];
    const trackId = rawId ? Number.parseInt(rawId, 10) : NaN;
    if (!Number.isFinite(trackId) || trackId <= 0) continue;

    const genre =
      entry.category?.attributes?.term || entry.category?.attributes?.label || '';
    const isPreferredGenre = isPreferredTrendingGenre(genre);

    const releaseDate = entry['im:releaseDate']?.label;
    const yearNum = releaseDate ? Number.parseInt(releaseDate.slice(0, 4), 10) : NaN;
    const isRecent = !Number.isFinite(yearNum) || yearNum >= 2023;
    const prioritized = isPreferredGenre && isRecent;

    // Extract `audio/x-m4a` preview link if present in RSS entry
    const links = Array.isArray(entry.link)
      ? entry.link
      : entry.link
        ? [entry.link]
        : [];
    const previewLink = links.find(
      (l) =>
        l?.attributes?.href &&
        /^https?:\/\//i.test(l.attributes.href) &&
        (l.attributes.type === 'audio/x-m4a' ||
          l.attributes.rel === 'enclosure' ||
          /\.m4a(?:\?|$)/i.test(l.attributes.href))
    );

    if (previewLink?.attributes?.href) {
      const images = entry['im:image'] ?? [];
      const largestImg =
        images.length > 0 ? images[images.length - 1]?.label : undefined;

      const normalized = buildNormalizedTrackFromFields({
        trackId,
        rawArtistName: entry['im:artist']?.label ?? '',
        rawTrackName: entry['im:name']?.label ?? '',
        albumName: entry['im:collection']?.['im:name']?.label,
        previewUrl: previewLink.attributes.href,
        artworkUrl: largestImg,
        releaseDate,
      });

      if (normalized) {
        if (prioritized) {
          preferredTracks.push(normalized);
        } else if (isPreferredGenre) {
          otherTracks.push(normalized);
        }
        continue;
      }
    }

    if (prioritized) {
      preferredLookupIds.push(trackId);
    } else if (isPreferredGenre) {
      otherLookupIds.push(trackId);
    }
  }

  const selectedTracks =
    preferredTracks.length >= 25
      ? preferredTracks
      : [...preferredTracks, ...otherTracks];
  const selectedLookupIds =
    preferredLookupIds.length >= 25
      ? preferredLookupIds
      : [...preferredLookupIds, ...otherLookupIds];

  return {
    tracks: dedupeNormalizedTracks(selectedTracks),
    lookupIds: selectedLookupIds,
  };
}

/**
 * Parses raw iTunes Lookup / Search song items without restricting to a single catalog artist
 * (used for resolving RSS Top Charts IDs).
 */
export function parseGenericItunesTracks(
  items: RawItunesItem[]
): NormalizedTrack[] {
  const tracks: NormalizedTrack[] = [];
  for (const item of items) {
    if (item.wrapperType !== 'track' || item.kind !== 'song') continue;
    if (!item.trackId || !item.trackName || !item.artistName || !item.previewUrl) {
      continue;
    }
    const normalized = buildNormalizedTrackFromFields({
      trackId: item.trackId,
      rawArtistName: item.artistName,
      rawTrackName: item.trackName,
      albumName: item.collectionName,
      previewUrl: item.previewUrl,
      artworkUrl: item.artworkUrl100 || item.artworkUrl60,
      releaseDate: item.releaseDate,
    });
    if (normalized) {
      tracks.push(normalized);
    }
  }
  return dedupeNormalizedTracks(tracks);
}

/**
 * Keeps tracks released from `minYear` onward (defaults to 2024 for Trending FR).
 * Falls back to the full list when an artist has fewer than 2 qualifying recent tracks.
 */
export function filterRecentTracks(
  tracks: NormalizedTrack[],
  minYear = 2024
): NormalizedTrack[] {
  const recent = tracks.filter((t) => {
    if (!t.releaseYear) return false;
    const year = Number.parseInt(t.releaseYear, 10);
    return Number.isFinite(year) && year >= minYear;
  });
  return recent.length >= 2 ? recent : recent.length > 0 ? recent : tracks;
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

