import {
  getEligibleArtists,
  TRENDING_TIKTOK_FR_ARTIST_NAMES,
  TRENDING_TIKTOK_FR_CATALOG,
} from './artists';
import {
  computeNormalTierQuotas,
  filterArtistCatalogByDifficulty,
  getTrackPopularityTier,
  PopularityTier,
  SearchRankLookup,
  sortAndRankByPopularity,
} from './difficulty';
import {
  buildSearchRankLookup,
  dedupeNormalizedTracks,
  filterStrictTrendingRapFrTracks,
  isBelloDallasArtistName,
  normalizeCompact,
  parseItunesTracksForArtist,
  parseTrendingRapFrTracksForArtist,
} from './itunesParser';
import {
  ArtistCatalogEntry,
  DifficultyLevel,
  GameConfig,
  NormalizedTrack,
  RawItunesItem,
} from './types';

interface ItunesApiResponse {
  resultCount?: number;
  results?: RawItunesItem[];
}

export const ITUNES_CATALOG_LIMIT = 200;

const SESSION_CACHE_PREFIX = 'quiz_game_itunes_v2_';
const TRENDING_CACHE_KEY = '__trending_rapfr_2024_v3__';
const TRENDING_ARTIST_CACHE_PREFIX = 'tr_rapfr_2024_v3_';
const BELLO_DALLAS_CACHE_PURGE_MARKER = 'quiz_game_bello_dallas_cache_purged_v1';
const LEGACY_CACHE_PREFIXES = ['quiz_game_itunes_v1_'];
const LEGACY_TRENDING_CACHE_KEYS = [
  '__trending_tiktok_fr_v1__',
  '__trending_rapfr_2024_v2__',
];
const memoryCache = new Map<string, NormalizedTrack[]>();
let legacyCachesPurged = false;

export const BELLO_DALLAS_SEARCH_QUERIES: readonly string[] = [
  'Bello & Dallas',
  'Bello et Dallas',
  'Bello Dallas',
  'Belloetdallas',
];

export function buildItunesUrl(
  artist: ArtistCatalogEntry,
  limit = ITUNES_CATALOG_LIMIT
): string {
  if (artist.group === 'A' && artist.itunesId) {
    return `https://itunes.apple.com/lookup?id=${artist.itunesId}&entity=song&country=FR&limit=${limit}`;
  }
  return `https://itunes.apple.com/search?term=${encodeURIComponent(
    artist.name
  )}&entity=song&attribute=artistTerm&country=FR&limit=${limit}`;
}

export function buildItunesPopularitySearchUrl(
  artistName: string,
  limit = ITUNES_CATALOG_LIMIT
): string {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(
    artistName
  )}&entity=song&attribute=artistTerm&country=FR&limit=${limit}`;
}

export function buildItunesArtistSearchUrl(term: string, limit = 10): string {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&entity=musicArtist&country=FR&limit=${limit}`;
}

export function buildItunesArtistLookupUrl(
  artistId: number,
  limit = ITUNES_CATALOG_LIMIT
): string {
  return `https://itunes.apple.com/lookup?id=${encodeURIComponent(
    String(artistId)
  )}&entity=song&country=FR&limit=${limit}`;
}

export function buildItunesSongSearchUrl(
  term: string,
  limit = ITUNES_CATALOG_LIMIT
): string {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&entity=song&country=FR&limit=${limit}`;
}

/**
 * Clears ONLY the Bello & Dallas cache keys (and the Trending aggregate pool that may
 * have cached a missing Bello & Dallas entry) without touching any other artist's cache.
 */
export function clearBelloDallasSessionCache(): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (
      key.toLowerCase().includes('bello') ||
      key === TRENDING_CACHE_KEY
    ) {
      memoryCache.delete(key);
    }
  }
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k) continue;
      const lower = k.toLowerCase();
      if (
        k.startsWith(SESSION_CACHE_PREFIX) &&
        (lower.includes('bello') ||
          k === `${SESSION_CACHE_PREFIX}${TRENDING_CACHE_KEY}`)
      ) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

function purgeLegacySessionCachesOnce(): void {
  if (legacyCachesPurged) return;
  legacyCachesPurged = true;

  for (const legacyKey of LEGACY_TRENDING_CACHE_KEYS) {
    memoryCache.delete(legacyKey);
  }
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (!window.sessionStorage.getItem(BELLO_DALLAS_CACHE_PURGE_MARKER)) {
      clearBelloDallasSessionCache();
      window.sessionStorage.setItem(BELLO_DALLAS_CACHE_PURGE_MARKER, '1');
    }
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k) continue;
      if (
        LEGACY_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix)) ||
        k.includes('__trending_tiktok_fr_v1__') ||
        k.includes('__trending_rapfr_2024_v2__') ||
        k.includes('tr_rapfr_2024_v2_')
      ) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

function readSessionCache(artistId: string): NormalizedTrack[] | null {
  purgeLegacySessionCachesOnce();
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

async function fetchItunesRaw(url: string, timeoutMs = 9000): Promise<RawItunesItem[]> {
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

/**
 * Special resilient fetcher for the "Bello & Dallas" duo whose iTunes artistName
 * ("Bello&Dallas") differs from display spelling and fails standard song search.
 * 1. Tries multiple queries via `entity=musicArtist` -> `lookup?id={artistId}&entity=song&limit=200`
 * 2. Falls back to direct `search?term=...&entity=song&limit=200` across the same queries.
 */
export async function fetchBelloDallasRawItems(
  artist: ArtistCatalogEntry,
  fetcher: (url: string, timeoutMs?: number) => Promise<RawItunesItem[]> = fetchItunesRaw
): Promise<RawItunesItem[]> {
  const triedArtistIds = new Set<number>();

  // Strategy 1: Resolve artistId via entity=musicArtist then lookup?id={artistId}&entity=song&limit=200
  for (const query of BELLO_DALLAS_SEARCH_QUERIES) {
    try {
      const artistSearchUrl = buildItunesArtistSearchUrl(query, 10);
      const artistResults = await fetcher(artistSearchUrl, 8000);
      const matchingArtists = artistResults.filter(
        (item) =>
          typeof item.artistId === 'number' &&
          typeof item.artistName === 'string' &&
          isBelloDallasArtistName(item.artistName)
      );

      for (const candidate of matchingArtists) {
        const artistId = candidate.artistId;
        if (!artistId || triedArtistIds.has(artistId)) continue;
        triedArtistIds.add(artistId);

        try {
          const lookupUrl = buildItunesArtistLookupUrl(
            artistId,
            ITUNES_CATALOG_LIMIT
          );
          const lookupItems = await fetcher(lookupUrl, 9000);
          const validSongs = parseItunesTracksForArtist(lookupItems, artist);
          if (validSongs.length > 0) {
            return lookupItems;
          }
        } catch {
          // Try next matching artist ID
        }
      }
    } catch {
      // Try next query variant
    }
  }

  // Strategy 2: Fallback direct search?entity=song&limit=200 across all query variants
  for (const query of BELLO_DALLAS_SEARCH_QUERIES) {
    try {
      const songSearchUrl = buildItunesSongSearchUrl(
        query,
        ITUNES_CATALOG_LIMIT
      );
      const searchItems = await fetcher(songSearchUrl, 9000);
      const validSongs = parseItunesTracksForArtist(searchItems, artist);
      if (validSongs.length > 0) {
        return searchItems;
      }
    } catch {
      // Try next fallback query
    }
  }

  return [];
}

/**
 * Fetches full artist discography (limit=200) and, for Group A artists, fetches
 * iTunes Search relevance order (limit=200) in parallel to accurately rank hits vs deep cuts.
 */
async function fetchArtistRawWithPopularityRef(
  artist: ArtistCatalogEntry
): Promise<{
  rawItems: RawItunesItem[];
  searchRankLookup?: SearchRankLookup;
}> {
  if (isBelloDallasArtistName(artist.name)) {
    const rawItems = await fetchBelloDallasRawItems(artist);
    return { rawItems };
  }

  const mainUrl = buildItunesUrl(artist, ITUNES_CATALOG_LIMIT);

  if (artist.group === 'A' && artist.itunesId) {
    const searchUrl = buildItunesPopularitySearchUrl(
      artist.name,
      ITUNES_CATALOG_LIMIT
    );
    const [lookupRes, searchRes] = await Promise.allSettled([
      fetchItunesRaw(mainUrl),
      fetchItunesRaw(searchUrl, 7000),
    ]);

    const rawItems =
      lookupRes.status === 'fulfilled' ? lookupRes.value : [];
    const searchItems =
      searchRes.status === 'fulfilled' ? searchRes.value : [];

    // If lookup failed completely but search succeeded, fall back to search items
    if (rawItems.length === 0 && searchItems.length > 0) {
      return {
        rawItems: searchItems,
        searchRankLookup: buildSearchRankLookup(searchItems, artist.name),
      };
    }

    const searchRankLookup =
      searchItems.length > 0
        ? buildSearchRankLookup(searchItems, artist.name)
        : undefined;

    return { rawItems, searchRankLookup };
  }

  const rawItems = await fetchItunesRaw(mainUrl);
  return { rawItems };
}

export async function fetchArtistTracks(
  artist: ArtistCatalogEntry
): Promise<NormalizedTrack[]> {
  purgeLegacySessionCachesOnce();

  const cachedMem = memoryCache.get(artist.id);
  if (cachedMem) return cachedMem;

  const cachedSession = readSessionCache(artist.id);
  if (cachedSession && cachedSession.length > 0) {
    const ranked = sortAndRankByPopularity(cachedSession);
    memoryCache.set(artist.id, ranked);
    return ranked;
  }

  const { rawItems, searchRankLookup } =
    await fetchArtistRawWithPopularityRef(artist);
  const tracks = parseItunesTracksForArtist(
    rawItems,
    artist,
    searchRankLookup
  );

  if (tracks.length > 0) {
    memoryCache.set(artist.id, tracks);
    writeSessionCache(artist.id, tracks);
  }
  return tracks;
}

/**
 * Fetches ONLY recent (2024+) 100% Rap FR songs for a closed-list Trending artist
 * via iTunes FR (limit=200 with exact Group A ID lookup + search popularity ranking).
 */
async function fetchTrendingRapFrArtistTracks(
  artist: ArtistCatalogEntry
): Promise<NormalizedTrack[]> {
  purgeLegacySessionCachesOnce();

  const cacheKey = `${TRENDING_ARTIST_CACHE_PREFIX}${artist.id}`;
  const cachedMem = memoryCache.get(cacheKey);
  if (cachedMem) return cachedMem;

  const cachedSession = readSessionCache(cacheKey);
  if (cachedSession && cachedSession.length > 0) {
    const verified = sortAndRankByPopularity(
      filterStrictTrendingRapFrTracks(
        cachedSession,
        TRENDING_TIKTOK_FR_ARTIST_NAMES,
        2024
      )
    );
    if (verified.length > 0) {
      memoryCache.set(cacheKey, verified);
      return verified;
    }
  }

  const { rawItems, searchRankLookup } =
    await fetchArtistRawWithPopularityRef(artist);
  const recentRapTracks = parseTrendingRapFrTracksForArtist(
    rawItems,
    artist,
    TRENDING_TIKTOK_FR_ARTIST_NAMES,
    2024,
    searchRankLookup
  );

  if (recentRapTracks.length > 0) {
    memoryCache.set(cacheKey, recentRapTracks);
    writeSessionCache(cacheKey, recentRapTracks);
  }
  return recentRapTracks;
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
  // Ensure every artist bucket is deterministically popularity-ranked before difficulty slicing
  for (const [key, list] of map.entries()) {
    map.set(key, sortAndRankByPopularity(list));
  }
  return map;
}

async function loadTrendingTikTokSession(
  config: GameConfig,
  onProgress?: (progress: LoadProgress) => void,
  recentlyPlayedIds: Set<number> = new Set()
): Promise<LoadedSessionPool> {
  purgeLegacySessionCachesOnce();

  // 1. Check strict 100% Rap FR 2024+ v3 session cache
  const rawCachedPool =
    memoryCache.get(TRENDING_CACHE_KEY) ?? readSessionCache(TRENDING_CACHE_KEY);
  const cachedPool = rawCachedPool
    ? filterStrictTrendingRapFrTracks(
        rawCachedPool,
        TRENDING_TIKTOK_FR_ARTIST_NAMES,
        2024
      )
    : null;

  if (cachedPool && cachedPool.length >= Math.max(15, config.trackCount)) {
    memoryCache.set(TRENDING_CACHE_KEY, cachedPool);
    const artistTracksMap = buildArtistTracksMap(cachedPool);
    onProgress?.({
      loadedArtists: artistTracksMap.size,
      totalArtists: artistTracksMap.size,
      currentArtistName: 'Tendances & TikTok FR (100 % Rap FR)',
      tracksFound: cachedPool.length,
    });
    const selectedTracks = selectBalancedTracks(
      artistTracksMap,
      config.trackCount,
      false,
      recentlyPlayedIds,
      config.difficulty
    );
    return {
      selectedTracks,
      artistTracksMap,
      allPoolTracks: cachedPool,
      artistsLoadedCount: artistTracksMap.size,
    };
  }

  // 2. Query EXCLUSIVELY the closed 30-artist Rap FR list via iTunes FR (no RSS feed)
  const shuffledTrendingArtists = shuffle(TRENDING_TIKTOK_FR_CATALOG);
  const targetArtistsToQuery = shuffledTrendingArtists.slice(
    0,
    Math.min(shuffledTrendingArtists.length, Math.max(18, config.trackCount + 8))
  );
  const totalSteps = targetArtistsToQuery.length;
  let completedSteps = 0;

  const combined: NormalizedTrack[] = [];

  onProgress?.({
    loadedArtists: 0,
    totalArtists: totalSteps,
    currentArtistName: targetArtistsToQuery[0]?.name ?? 'Tendances Rap FR',
    tracksFound: 0,
  });

  const BATCH_SIZE = 4;
  for (let i = 0; i < targetArtistsToQuery.length; i += BATCH_SIZE) {
    const batch = targetArtistsToQuery.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (artist) => {
        try {
          const tracks = await fetchTrendingRapFrArtistTracks(artist);
          if (tracks.length > 0) {
            combined.push(...tracks);
          }
        } catch {
          // Continue cleanly if a single artist request fails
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

  // If we still need more tracks to cover desired trackCount, query remaining artists in the closed list
  if (combined.length < config.trackCount + 5) {
    const remaining = shuffledTrendingArtists.slice(targetArtistsToQuery.length);
    for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
      const batch = remaining.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (artist) => {
          try {
            const tracks = await fetchTrendingRapFrArtistTracks(artist);
            if (tracks.length > 0) {
              combined.push(...tracks);
            }
          } catch {
            // Continue cleanly
          }
        })
      );
      if (combined.length >= config.trackCount + 12) break;
    }
  }

  // Final strict pass: 100% closed-list Rap FR lead artists, strictly released >= 2024-01-01, deduplicated
  // Preserve popularity scores/ranks (do NOT destroy ranking before building artist map!)
  const strictPool = dedupeNormalizedTracks(
    filterStrictTrendingRapFrTracks(
      combined,
      TRENDING_TIKTOK_FR_ARTIST_NAMES,
      2024
    )
  );

  if (strictPool.length === 0) {
    throw new Error(
      'Impossible de charger les sorties Rap FR récentes (2024+). Vérifie ta connexion puis réessaie.'
    );
  }

  // Cache the clean 100% Rap FR 2024+ pool for the session under the new v3 key
  memoryCache.set(TRENDING_CACHE_KEY, strictPool);
  writeSessionCache(TRENDING_CACHE_KEY, strictPool);

  const artistTracksMap = buildArtistTracksMap(strictPool);
  const selectedTracks = selectBalancedTracks(
    artistTracksMap,
    config.trackCount,
    false,
    recentlyPlayedIds,
    config.difficulty
  );

  return {
    selectedTracks,
    artistTracksMap,
    allPoolTracks: strictPool,
    artistsLoadedCount: artistTracksMap.size,
  };
}

function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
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
 * Picks up to `limit` tracks round-robin across artist buckets, avoiding duplicate titles
 * and preferring tracks not in `excludeTrackIds`.
 */
function pickRoundRobinFromBuckets(
  buckets: Map<string, NormalizedTrack[]>,
  limit: number,
  globalSeenTitles: Set<string>,
  globalSeenIds: Set<number>,
  excludeTrackIds: Set<number>,
  rng: () => number
): NormalizedTrack[] {
  const picked: NormalizedTrack[] = [];

  const runPass = (respectExclude: boolean) => {
    let madeProgress = true;
    while (picked.length < limit && madeProgress) {
      madeProgress = false;
      const artistOrder = shuffle(Array.from(buckets.keys()), rng);
      for (const artistName of artistOrder) {
        if (picked.length >= limit) break;
        const list = buckets.get(artistName);
        if (!list || list.length === 0) continue;

        const idx = list.findIndex((track) => {
          if (globalSeenIds.has(track.trackId)) return false;
          const titleKey = normalizeCompact(track.cleanTitle);
          if (globalSeenTitles.has(titleKey)) return false;
          if (respectExclude && excludeTrackIds.has(track.trackId)) return false;
          return true;
        });

        if (idx !== -1) {
          const [chosen] = list.splice(idx, 1);
          globalSeenIds.add(chosen.trackId);
          globalSeenTitles.add(normalizeCompact(chosen.cleanTitle));
          picked.push(chosen);
          madeProgress = true;
        }
      }
    }
  };

  runPass(true);
  if (picked.length < limit) {
    runPass(false);
  }
  return picked;
}

/**
 * Selects a diverse playlist of tracks across eligible artists according to the chosen
 * DifficultyLevel:
 * - easy: Top 20% biggest hits per artist (minimum top 5)
 * - normal: Balanced stratified mix (~35% hits, ~35% mid-catalog, ~30% lesser-known)
 * - hard: Excludes top 20% hits; picks from 20%..85% album cuts & gems
 * - legend: Bottom 40% least popular (deep cuts, old tracks, obscure gems)
 */
export function selectBalancedTracks(
  artistTracksMap: Map<string, NormalizedTrack[]>,
  desiredCount: number,
  featsOnly: boolean,
  excludeTrackIds: Set<number> = new Set(),
  difficulty: DifficultyLevel = 'normal',
  rng: () => number = Math.random
): NormalizedTrack[] {
  const globalSeenTitles = new Set<string>();
  const globalSeenIds = new Set<number>();

  // Prepare base (ranked) tracks per artist, applying featsOnly first
  const baseBuckets = new Map<string, NormalizedTrack[]>();
  for (const [artistName, tracks] of artistTracksMap.entries()) {
    const filtered = tracks.filter((t) =>
      featsOnly ? t.featuredArtists.length > 0 : true
    );
    if (filtered.length > 0) {
      baseBuckets.set(artistName, sortAndRankByPopularity(filtered));
    }
  }

  if (baseBuckets.size === 0 || desiredCount <= 0) {
    return [];
  }

  // NORMAL MODE: genuine stratified mix (~35% hits, ~35% mid-catalog, ~30% deep cuts)
  if (difficulty === 'normal') {
    const tierBuckets: Record<PopularityTier, Map<string, NormalizedTrack[]>> = {
      hit: new Map(),
      mid: new Map(),
      deep: new Map(),
    };

    for (const [artistName, ranked] of baseBuckets.entries()) {
      const hitList: NormalizedTrack[] = [];
      const midList: NormalizedTrack[] = [];
      const deepList: NormalizedTrack[] = [];

      for (const track of ranked) {
        const tier = getTrackPopularityTier(track);
        if (tier === 'hit') hitList.push(track);
        else if (tier === 'mid') midList.push(track);
        else deepList.push(track);
      }

      if (hitList.length > 0) tierBuckets.hit.set(artistName, shuffle(hitList, rng));
      if (midList.length > 0) tierBuckets.mid.set(artistName, shuffle(midList, rng));
      if (deepList.length > 0) tierBuckets.deep.set(artistName, shuffle(deepList, rng));
    }

    const quotas = computeNormalTierQuotas(desiredCount);
    const picked: NormalizedTrack[] = [];

    picked.push(
      ...pickRoundRobinFromBuckets(
        tierBuckets.hit,
        quotas.hit,
        globalSeenTitles,
        globalSeenIds,
        excludeTrackIds,
        rng
      )
    );
    picked.push(
      ...pickRoundRobinFromBuckets(
        tierBuckets.mid,
        quotas.mid,
        globalSeenTitles,
        globalSeenIds,
        excludeTrackIds,
        rng
      )
    );
    picked.push(
      ...pickRoundRobinFromBuckets(
        tierBuckets.deep,
        quotas.deep,
        globalSeenTitles,
        globalSeenIds,
        excludeTrackIds,
        rng
      )
    );

    // Top up if any tier had fewer tracks than its quota
    if (picked.length < desiredCount) {
      const fallbackBuckets = new Map<string, NormalizedTrack[]>();
      for (const [artistName, ranked] of baseBuckets.entries()) {
        fallbackBuckets.set(artistName, shuffle(ranked, rng));
      }
      picked.push(
        ...pickRoundRobinFromBuckets(
          fallbackBuckets,
          desiredCount - picked.length,
          globalSeenTitles,
          globalSeenIds,
          excludeTrackIds,
          rng
        )
      );
    }

    return shuffle(picked, rng);
  }

  // EASY / HARD / LEGEND: slice each artist's ranked catalog by difficulty first
  const primaryBuckets = new Map<string, NormalizedTrack[]>();
  for (const [artistName, ranked] of baseBuckets.entries()) {
    const sliced = filterArtistCatalogByDifficulty(ranked, difficulty);
    if (sliced.length > 0) {
      primaryBuckets.set(artistName, shuffle(sliced, rng));
    }
  }

  const picked = pickRoundRobinFromBuckets(
    primaryBuckets,
    desiredCount,
    globalSeenTitles,
    globalSeenIds,
    excludeTrackIds,
    rng
  );

  // Smart fallback if a single artist / featsOnly filter had fewer tracks in the strict slice than desiredCount
  if (picked.length < desiredCount) {
    const fallbackBuckets = new Map<string, NormalizedTrack[]>();
    for (const [artistName, ranked] of baseBuckets.entries()) {
      // For Hard & Legend fallback, still prefer less-popular tracks first; for Easy prefer more-popular first
      const orderedFallback =
        difficulty === 'easy' ? [...ranked] : [...ranked].reverse();
      fallbackBuckets.set(artistName, orderedFallback);
    }
    picked.push(
      ...pickRoundRobinFromBuckets(
        fallbackBuckets,
        desiredCount - picked.length,
        globalSeenTitles,
        globalSeenIds,
        excludeTrackIds,
        rng
      )
    );
  }

  return shuffle(picked, rng);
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
    recentlyPlayedIds,
    config.difficulty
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
