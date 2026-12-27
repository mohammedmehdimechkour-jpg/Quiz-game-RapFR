import { getEligibleArtists, TRENDING_TIKTOK_FR_CATALOG } from './artists';
import {
  dedupeNormalizedTracks,
  filterRecentTracks,
  normalizeCompact,
  parseGenericItunesTracks,
  parseItunesTracksForArtist,
  parseRssTopSongsFeed,
  RawRssTopSongsResponse,
} from './itunesParser';
import {
  ArtistCatalogEntry,
  GameConfig,
  NormalizedTrack,
  RawItunesItem,
} from './types';

interface ItunesApiResponse {
  resultCount?: number;
  results?: RawItunesItem[];
}

const SESSION_CACHE_PREFIX = 'quiz_game_itunes_v1_';
const TRENDING_CACHE_KEY = '__trending_tiktok_fr_v1__';
const TOP_CHARTS_FR_RSS_URL =
  'https://itunes.apple.com/fr/rss/topsongs/limit=100/json';
const memoryCache = new Map<string, NormalizedTrack[]>();

export function buildItunesUrl(artist: ArtistCatalogEntry): string {
  if (artist.group === 'A' && artist.itunesId) {
    return `https://itunes.apple.com/lookup?id=${artist.itunesId}&entity=song&country=FR&limit=30`;
  }
  return `https://itunes.apple.com/search?term=${encodeURIComponent(
    artist.name
  )}&entity=song&attribute=artistTerm&country=FR&limit=30`;
}

function readSessionCache(artistId: string): NormalizedTrack[] | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_PREFIX + artistId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NormalizedTrack[]) : null;
  } catch {
    return null;
  }
}

function writeSessionCache(artistId: string, tracks: NormalizedTrack[]): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(
      SESSION_CACHE_PREFIX + artistId,
      JSON.stringify(tracks)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function fetchJsonp(url: string, timeoutMs = 9000): Promise<ItunesApiResponse> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      reject(new Error('JSONP unavailable outside browser'));
      return;
    }

    const callbackName = `__itunesCb_${Date.now()}_${Math.floor(
      Math.random() * 1_000_000
    )}`;
    const script = document.createElement('script');
    const win = window as unknown as Record<string, unknown>;

    let settled = false;
    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      delete win[callbackName];
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Délai dépassé sur la requête iTunes JSONP'));
    }, timeoutMs);

    win[callbackName] = (data: ItunesApiResponse) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Échec du chargement JSONP iTunes'));
    };

    const separator = url.includes('?') ? '&' : '?';
    script.src = `${url}${separator}callback=${callbackName}`;
    script.async = true;
    document.head.appendChild(script);
  });
}

async function fetchItunesRaw(url: string, timeoutMs = 8000): Promise<RawItunesItem[]> {
  // Attempt standard fetch first with abort timeout
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.ok) {
      const json = (await response.json()) as ItunesApiResponse;
      if (Array.isArray(json.results)) {
        return json.results;
      }
    }
  } catch {
    // Fall through to JSONP fallback
  }

  // Automatic JSONP fallback if fetch was blocked by CORS or transient error
  const jsonpData = await fetchJsonp(url, timeoutMs);
  return Array.isArray(jsonpData.results) ? jsonpData.results : [];
}

export async function fetchArtistTracks(
  artist: ArtistCatalogEntry
): Promise<NormalizedTrack[]> {
  const cachedMem = memoryCache.get(artist.id);
  if (cachedMem) return cachedMem;

  const cachedSession = readSessionCache(artist.id);
  if (cachedSession && cachedSession.length > 0) {
    memoryCache.set(artist.id, cachedSession);
    return cachedSession;
  }

  const url = buildItunesUrl(artist);
  const rawItems = await fetchItunesRaw(url);
  const tracks = parseItunesTracksForArtist(rawItems, artist);

  if (tracks.length > 0) {
    memoryCache.set(artist.id, tracks);
    writeSessionCache(artist.id, tracks);
  }
  return tracks;
}

/**
 * Fetches live Top Charts France tracks from Apple iTunes RSS feed (`limit=100`).
 * Keeps entries with valid `audio/x-m4a` previews and resolves remaining IDs via
 * `itunes.apple.com/lookup?id=...&country=FR` (with JSONP fallback).
 */
async function fetchTopChartsFrTracks(timeoutMs = 7000): Promise<NormalizedTrack[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(TOP_CHARTS_FR_RSS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) return [];
    const feedJson = (await response.json()) as RawRssTopSongsResponse;
    const { tracks: directTracks, lookupIds } = parseRssTopSongsFeed(feedJson);

    const resolvedTracks: NormalizedTrack[] = [...directTracks];

    // If some chart entries lacked direct m4a enclosures, resolve up to 40 IDs via lookup (with JSONP fallback)
    if (lookupIds.length > 0 && resolvedTracks.length < 40) {
      const idsToLookup = lookupIds.slice(0, 40);
      const lookupUrl = `https://itunes.apple.com/lookup?id=${idsToLookup.join(
        ','
      )}&country=FR`;
      try {
        const rawItems = await fetchItunesRaw(lookupUrl, 8000);
        resolvedTracks.push(...parseGenericItunesTracks(rawItems));
      } catch {
        // Keep whatever directTracks succeeded
      }
    }

    return dedupeNormalizedTracks(resolvedTracks);
  } catch {
    // Graceful fallback if RSS fails or is blocked by CORS
    return [];
  }
}

/**
 * Fetches popular & recent (2024+) songs for a single Trending TikTok FR artist
 * via `itunes.apple.com/search?country=FR` (with automatic JSONP fallback).
 */
async function fetchTrendingArtistRecentTracks(
  artist: ArtistCatalogEntry
): Promise<NormalizedTrack[]> {
  const cacheKey = `tr_artist_${artist.id}`;
  const cachedMem = memoryCache.get(cacheKey);
  if (cachedMem) return cachedMem;

  const cachedSession = readSessionCache(cacheKey);
  if (cachedSession && cachedSession.length > 0) {
    memoryCache.set(cacheKey, cachedSession);
    return cachedSession;
  }

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    artist.name
  )}&entity=song&attribute=artistTerm&country=FR&limit=30`;

  const rawItems = await fetchItunesRaw(url);
  const parsed = parseItunesTracksForArtist(rawItems, { ...artist, group: 'B' });
  const recent = filterRecentTracks(parsed, 2024);

  if (recent.length > 0) {
    memoryCache.set(cacheKey, recent);
    writeSessionCache(cacheKey, recent);
  }
  return recent;
}

function buildArtistTracksMap(
  tracks: NormalizedTrack[]
): Map<string, NormalizedTrack[]> {
  const map = new Map<string, NormalizedTrack[]>();
  for (const track of tracks) {
    const key = track.mainArtist || track.sourceArtistName;
    const list = map.get(key) ?? [];
    list.push(track);
    map.set(key, list);
  }
  return map;
}

async function loadTrendingTikTokSession(
  config: GameConfig,
  onProgress?: (progress: LoadProgress) => void,
  recentlyPlayedIds: Set<number> = new Set()
): Promise<LoadedSessionPool> {
  // 1. Check session cache first so replays & consecutive games load instantly
  let cachedPool =
    memoryCache.get(TRENDING_CACHE_KEY) ?? readSessionCache(TRENDING_CACHE_KEY);

  if (cachedPool && cachedPool.length >= Math.max(15, config.trackCount)) {
    memoryCache.set(TRENDING_CACHE_KEY, cachedPool);
    const artistTracksMap = buildArtistTracksMap(cachedPool);
    onProgress?.({
      loadedArtists: artistTracksMap.size,
      totalArtists: artistTracksMap.size,
      currentArtistName: 'Tendances & TikTok FR (cache)',
      tracksFound: cachedPool.length,
    });
    const selectedTracks = selectBalancedTracks(
      artistTracksMap,
      config.trackCount,
      false,
      recentlyPlayedIds
    );
    return {
      selectedTracks,
      artistTracksMap,
      allPoolTracks: cachedPool,
      artistsLoadedCount: artistTracksMap.size,
    };
  }

  // 2. Fetch live Top Charts France RSS first
  onProgress?.({
    loadedArtists: 0,
    totalArtists: 13,
    currentArtistName: 'Top Charts France (iTunes)',
    tracksFound: 0,
  });

  const rssTracks = await fetchTopChartsFrTracks();

  // 3. Complement (and guarantee fallback if RSS failed/blocked) with recent 2024+ hits
  // from the 28-artist Trending TikTok FR pool via itunes.apple.com/search?country=FR
  const shuffledTrendingArtists = shuffle(TRENDING_TIKTOK_FR_CATALOG);
  const artistsTargetCount = rssTracks.length >= 25 ? 12 : 18;
  const artistsToQuery = shuffledTrendingArtists.slice(
    0,
    Math.min(shuffledTrendingArtists.length, artistsTargetCount)
  );
  const totalSteps = artistsToQuery.length + 1;
  let completedSteps = 1;

  const combined: NormalizedTrack[] = [...rssTracks];

  onProgress?.({
    loadedArtists: completedSteps,
    totalArtists: totalSteps,
    currentArtistName:
      rssTracks.length > 0
        ? `Top Charts FR (${rssTracks.length} sons)`
        : 'Tendances TikTok FR',
    tracksFound: combined.length,
  });

  const BATCH_SIZE = 4;
  for (let i = 0; i < artistsToQuery.length; i += BATCH_SIZE) {
    const batch = artistsToQuery.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (artist) => {
        try {
          const tracks = await fetchTrendingArtistRecentTracks(artist);
          if (tracks.length > 0) {
            combined.push(...tracks);
          }
        } catch {
          // Continue cleanly if a single artist search fails
        } finally {
          completedSteps += 1;
          onProgress?.({
            loadedArtists: completedSteps,
            totalArtists: totalSteps,
            currentArtistName: artist.name,
            tracksFound: combined.length,
          });
        }
      })
    );
  }

  const dedupedPool = shuffle(dedupeNormalizedTracks(combined));

  if (dedupedPool.length === 0) {
    throw new Error(
      'Impossible de charger les pistes Tendances & TikTok FR. Vérifie ta connexion puis réessaie.'
    );
  }

  // Cache the merged, deduplicated pool for the whole session
  memoryCache.set(TRENDING_CACHE_KEY, dedupedPool);
  writeSessionCache(TRENDING_CACHE_KEY, dedupedPool);

  const artistTracksMap = buildArtistTracksMap(dedupedPool);
  const selectedTracks = selectBalancedTracks(
    artistTracksMap,
    config.trackCount,
    false,
    recentlyPlayedIds
  );

  return {
    selectedTracks,
    artistTracksMap,
    allPoolTracks: dedupedPool,
    artistsLoadedCount: artistTracksMap.size,
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface LoadedSessionPool {
  selectedTracks: NormalizedTrack[];
  artistTracksMap: Map<string, NormalizedTrack[]>;
  allPoolTracks: NormalizedTrack[];
  artistsLoadedCount: number;
}

export interface LoadProgress {
  loadedArtists: number;
  totalArtists: number;
  currentArtistName: string;
  tracksFound: number;
}

/**
 * Selects a diverse playlist of tracks across eligible artists, preferring artists
 * not yet picked and avoiding duplicate titles or previously played trackIds.
 */
export function selectBalancedTracks(
  artistTracksMap: Map<string, NormalizedTrack[]>,
  desiredCount: number,
  featsOnly: boolean,
  excludeTrackIds: Set<number> = new Set()
): NormalizedTrack[] {
  const buckets = new Map<string, NormalizedTrack[]>();
  const globalSeenTitles = new Set<string>();

  for (const [artistName, tracks] of artistTracksMap.entries()) {
    const filtered = shuffle(tracks).filter((t) => {
      if (featsOnly && t.featuredArtists.length === 0) return false;
      return true;
    });
    if (filtered.length > 0) {
      buckets.set(artistName, filtered);
    }
  }

  const picked: NormalizedTrack[] = [];

  const pickPass = (respectExclude: boolean) => {
    let madeProgress = true;
    while (picked.length < desiredCount && madeProgress) {
      madeProgress = false;
      const artistOrder = shuffle(Array.from(buckets.keys()));
      for (const artistName of artistOrder) {
        if (picked.length >= desiredCount) break;
        const list = buckets.get(artistName);
        if (!list || list.length === 0) continue;

        const idx = list.findIndex((track) => {
          const titleKey = normalizeCompact(track.cleanTitle);
          if (globalSeenTitles.has(titleKey)) return false;
          if (respectExclude && excludeTrackIds.has(track.trackId)) return false;
          return true;
        });

        if (idx !== -1) {
          const [chosen] = list.splice(idx, 1);
          globalSeenTitles.add(normalizeCompact(chosen.cleanTitle));
          picked.push(chosen);
          madeProgress = true;
        }
      }
    }
  };

  // First prefer fresh tracks not played recently, then allow repeats if pool is tiny
  pickPass(true);
  if (picked.length < desiredCount) {
    pickPass(false);
  }

  return shuffle(picked);
}

/**
 * Fetches real 30s preview tracks from iTunes for the chosen GameConfig.
 * Uses staggered parallel batches to remain fast while avoiding iTunes 429 limits.
 */
export async function loadTracksForSession(
  config: GameConfig,
  onProgress?: (progress: LoadProgress) => void,
  recentlyPlayedIds: Set<number> = new Set()
): Promise<LoadedSessionPool> {
  if (config.filterMode === 'trending') {
    return loadTrendingTikTokSession(config, onProgress, recentlyPlayedIds);
  }

  const eligible = getEligibleArtists(config.filterMode, config.selectedArtists);
  if (eligible.length === 0) {
    throw new Error('Sélectionne au moins un artiste avant de lancer la partie.');
  }

  const shuffledArtists = shuffle(eligible);

  // Determine how many artists to query so we get rich variety without hammering iTunes unnecessarily.
  // For 'feats' mode or manual selection, query more artists to guarantee enough qualifying tracks.
  const targetArtistsToQuery =
    config.filterMode === 'manual'
      ? shuffledArtists
      : config.filterMode === 'feats'
        ? shuffledArtists.slice(0, Math.min(shuffledArtists.length, Math.max(16, config.trackCount + 8)))
        : shuffledArtists.slice(0, Math.min(shuffledArtists.length, Math.max(10, config.trackCount + 5)));

  const artistTracksMap = new Map<string, NormalizedTrack[]>();
  const allPoolTracks: NormalizedTrack[] = [];

  let loadedCount = 0;
  let qualifyingCount = 0;
  const BATCH_SIZE = 4;

  const processBatch = async (batch: ArtistCatalogEntry[]) => {
    await Promise.all(
      batch.map(async (artist) => {
        try {
          const tracks = await fetchArtistTracks(artist);
          if (tracks.length > 0) {
            artistTracksMap.set(artist.name, tracks);
            allPoolTracks.push(...tracks);
            const qual =
              config.filterMode === 'feats'
                ? tracks.filter((t) => t.featuredArtists.length > 0).length
                : tracks.length;
            qualifyingCount += qual;
          }
        } catch {
          // Continue cleanly if a single artist request fails
        } finally {
          loadedCount += 1;
          onProgress?.({
            loadedArtists: loadedCount,
            totalArtists: targetArtistsToQuery.length,
            currentArtistName: artist.name,
            tracksFound: qualifyingCount,
          });
        }
      })
    );
  };

  for (let i = 0; i < targetArtistsToQuery.length; i += BATCH_SIZE) {
    const batch = targetArtistsToQuery.slice(i, i + BATCH_SIZE);
    await processBatch(batch);

    // Stop early if we already fetched plenty of diverse artists and qualifying tracks
    const enoughArtists =
      artistTracksMap.size >= Math.min(targetArtistsToQuery.length, config.trackCount + 2);
    const enoughTracks =
      config.filterMode === 'feats'
        ? qualifyingCount >= config.trackCount * 2
        : qualifyingCount >= config.trackCount * 4;

    if (config.filterMode !== 'manual' && enoughArtists && enoughTracks) {
      break;
    }
  }

  // If still short (e.g., feats mode needed more artists), query remaining artists
  if (
    qualifyingCount < config.trackCount &&
    targetArtistsToQuery.length < shuffledArtists.length
  ) {
    const remaining = shuffledArtists.slice(targetArtistsToQuery.length);
    for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
      await processBatch(remaining.slice(i, i + BATCH_SIZE));
      if (qualifyingCount >= config.trackCount * 2) break;
    }
  }

  const selectedTracks = selectBalancedTracks(
    artistTracksMap,
    config.trackCount,
    config.filterMode === 'feats',
    recentlyPlayedIds
  );

  if (selectedTracks.length === 0) {
    throw new Error(
      config.filterMode === 'feats'
        ? "Aucun extrait avec featuring n'a pu être récupéré pour cette sélection. Essaie un autre filtre."
        : "Impossible de charger les extraits audio iTunes. Vérifie ta connexion puis réessaie."
    );
  }

  return {
    selectedTracks,
    artistTracksMap,
    allPoolTracks,
    artistsLoadedCount: artistTracksMap.size,
  };
}
