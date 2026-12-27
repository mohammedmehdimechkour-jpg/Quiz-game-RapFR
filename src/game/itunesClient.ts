import { getEligibleArtists } from './artists';
import { normalizeCompact, parseItunesTracksForArtist } from './itunesParser';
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
