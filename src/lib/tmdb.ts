const TMDB_API_KEY =
  (import.meta as any).env?.VITE_TMDB_API_KEY || 'a7134f1f310e33240357fc346f42ebeb';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const cache = new Map<string, { data: any; expiry: number }>();
const inFlight = new Map<string, Promise<any>>();

export const TMDB_MOVIE_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

export type TmdbImageSize = 'w92' | 'w185' | 'w342' | 'w500' | 'w780' | 'w1280';

export function getTmdbImageUrl(path?: string | null, size: TmdbImageSize = 'w342'): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

const UNRELEASED_STATUSES = new Set([
  'rumored',
  'planned',
  'in production',
  'post production',
  'not yet aired',
]);

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isFutureDate(dateStr?: string | null): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const dateOnly = dateStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return false;
  return dateOnly > getTodayDateString();
}

export function formatReleaseDate(dateStr?: string | null): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const dateOnly = dateStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return null;
  const [y, m, d] = dateOnly.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getReleaseStatus(item: any) {
  if (!item) {
    return {
      isUnreleased: false,
      statusText: 'Released',
      releaseDate: '',
      formattedDate: null as string | null,
    };
  }

  const rawStatus = typeof item.status === 'string' ? item.status.trim() : '';
  const normalizedStatus = rawStatus.toLowerCase();
  const rawDate =
    item.release_date || item.first_air_date || item.air_date || item.aired?.from || '';
  const dateOnly = typeof rawDate === 'string' ? rawDate.slice(0, 10) : '';
  const isFuture = isFutureDate(dateOnly);
  const hasUnreleasedStatus = UNRELEASED_STATUSES.has(normalizedStatus);

  return {
    isUnreleased: hasUnreleasedStatus || isFuture,
    statusText: rawStatus || (isFuture ? 'Upcoming' : 'Released'),
    releaseDate: dateOnly,
    formattedDate: formatReleaseDate(dateOnly),
  };
}

export function isRecentTheatricalRelease(item: any, windowDays = 45): boolean {
  if (!item) return false;
  const info = getReleaseStatus(item);
  if (info.isUnreleased || !info.releaseDate) return false;

  const [y, m, d] = info.releaseDate.split('-').map(Number);
  if (!y || !m || !d) return false;
  const releaseMs = new Date(y, m - 1, d).getTime();
  if (Number.isNaN(releaseMs)) return false;

  const daysSinceRelease = (Date.now() - releaseMs) / 86400000;
  if (daysSinceRelease < 0 || daysSinceRelease > windowDays) return false;

  // If TMDB release_dates already lists a Digital (4), Physical (5), or TV (6) release on or before today, streams should exist
  const todayStr = getTodayDateString();
  const countryEntries = item?.release_dates?.results;
  if (Array.isArray(countryEntries)) {
    const hasDigitalOrHomeRelease = countryEntries.some((entry: any) =>
      Array.isArray(entry?.release_dates) &&
      entry.release_dates.some(
        (rd: any) =>
          (rd?.type === 4 || rd?.type === 5 || rd?.type === 6) &&
          typeof rd?.release_date === 'string' &&
          rd.release_date.slice(0, 10) <= todayStr
      )
    );
    if (hasDigitalOrHomeRelease) return false;
  }

  return true;
}

export function getYoutubeTrailerKey(item: any, jikanData?: any): string | null {
  const videos = item?.videos?.results;
  if (Array.isArray(videos) && videos.length > 0) {
    const trailer =
      videos.find((v: any) => v.type === 'Trailer' && v.site === 'YouTube') ||
      videos.find((v: any) => v.type === 'Teaser' && v.site === 'YouTube') ||
      videos.find((v: any) => v.site === 'YouTube');
    if (trailer?.key) return trailer.key;
  }
  return jikanData?.trailer?.youtube_id || null;
}

function withApiKey(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (!parsed.searchParams.has('api_key')) {
    parsed.searchParams.set('api_key', TMDB_API_KEY);
  }
  return parsed.toString();
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries = 2,
  delay = 600,
  skipCache = false
) {
  const requestUrl = withApiKey(url);

  if (!skipCache) {
    const cached = cache.get(requestUrl);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }
    const existing = inFlight.get(requestUrl);
    if (existing) return existing;
  }

  const requestPromise = (async () => {
    for (let i = 0; i <= maxRetries; i++) {
      try {
        const res = await fetch(requestUrl, options);
        if (!res.ok) {
          const err: any = new Error(`HTTP ${res.status}`);
          err.status = res.status;
          if (res.status >= 400 && res.status < 500 && res.status !== 429) {
            throw err;
          }
          throw err;
        }
        const data = await res.json();
        if (!skipCache) {
          cache.set(requestUrl, { data, expiry: Date.now() + CACHE_TTL_MS });
        }
        return data;
      } catch (err: any) {
        const isFatalClientError =
          err?.status && err.status >= 400 && err.status < 500 && err.status !== 429;
        if (err?.name === 'AbortError' || isFatalClientError || i === maxRetries) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, delay * Math.pow(2, i)));
      }
    }
  })();

  if (!skipCache) {
    inFlight.set(requestUrl, requestPromise);
  }

  try {
    return await requestPromise;
  } finally {
    inFlight.delete(requestUrl);
  }
}

export const tmdb = {
  getNowPlaying: () =>
    fetchWithRetry('https://api.themoviedb.org/3/movie/now_playing?language=en-US&page=1'),
  searchMulti: (query: string, signal?: AbortSignal) =>
    fetchWithRetry(
      `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(query)}&language=en-US&page=1`,
      { signal },
      1,
      400
    ),
  getPopularMovies: () =>
    fetchWithRetry('https://api.themoviedb.org/3/movie/popular?language=en-US&page=1'),
  getPopularTV: () =>
    fetchWithRetry('https://api.themoviedb.org/3/tv/popular?language=en-US&page=1'),
  getAnime: () =>
    fetchWithRetry(
      'https://api.themoviedb.org/3/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc&language=en-US&page=1'
    ),
  getKDrama: () =>
    fetchWithRetry(
      'https://api.themoviedb.org/3/discover/tv?with_genres=18&with_original_language=ko&sort_by=popularity.desc&language=en-US&page=1'
    ),
  getDetails: (id: number, mediaType: string) =>
    fetchWithRetry(
      `https://api.themoviedb.org/3/${mediaType}/${id}?append_to_response=videos,similar,${
        mediaType === 'movie' ? 'release_dates' : 'content_ratings'
      }&language=en-US`
    ),
  getTVSeasons: (id: number) =>
    fetchWithRetry(`https://api.themoviedb.org/3/tv/${id}?language=en-US`),
  getTVEpisodes: (id: number, season: number) =>
    fetchWithRetry(`https://api.themoviedb.org/3/tv/${id}/season/${season}?language=en-US`),
  getSimilar: (id: number, mediaType: string) =>
    fetchWithRetry(`https://api.themoviedb.org/3/${mediaType}/${id}/similar?language=en-US&page=1`),
  findBestMatch: async (title: string, mediaType: 'movie' | 'tv' = 'tv') => {
    const data = await fetchWithRetry(
      `https://api.themoviedb.org/3/search/${mediaType}?query=${encodeURIComponent(title)}&language=en-US&page=1`
    );
    return data?.results?.[0] || null;
  },
};
