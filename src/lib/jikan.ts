const JIKAN_BASE_URL = 'https://api.jikan.moe/v4';

const getBaseUrl = () => {
  try {
    return (import.meta as any).env?.VITE_JIKAN_API_BASE_URL || JIKAN_BASE_URL;
  } catch {
    return JIKAN_BASE_URL;
  }
};
const ACTUAL_BASE_URL = getBaseUrl();

const cache: Record<string, { data: any; expiry: number }> = {};
const inFlight = new Map<string, Promise<any>>();
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour
const JIKAN_TIMEOUT_MS = 4000;
const JIKAN_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes after network failure

let requestQueue: Promise<any> = Promise.resolve();
let lastRequestTime = 0;
let cooldownUntil = 0;
let hasWarnedOffline = false;
const MIN_REQUEST_INTERVAL = 450;

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = requestQueue.then(fn, fn);
  requestQueue = next.catch(() => {});
  return next;
}

async function rateLimitedFetch(url: string, maxRetries = 1, signal?: AbortSignal): Promise<any> {
  if (signal?.aborted) return null;

  if (cache[url] && cache[url].expiry > Date.now()) {
    return cache[url].data;
  }

  if (Date.now() < cooldownUntil) {
    return null;
  }

  const existing = inFlight.get(url);
  if (existing && !signal) {
    return existing;
  }

  const requestPromise = enqueue(async () => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal?.aborted || Date.now() < cooldownUntil) return null;

      if (cache[url] && cache[url].expiry > Date.now()) {
        return cache[url].data;
      }

      const elapsed = Date.now() - lastRequestTime;
      if (elapsed < MIN_REQUEST_INTERVAL) {
        await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_INTERVAL - elapsed));
      }

      if (signal?.aborted || Date.now() < cooldownUntil) return null;
      lastRequestTime = Date.now();

      const timeoutController = new AbortController();
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
      }, JIKAN_TIMEOUT_MS);

      const onExternalAbort = () => timeoutController.abort();
      signal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const res = await fetch(url, { signal: timeoutController.signal });

        if (res.status === 429 && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          continue;
        }

        if (!res.ok) {
          if (res.status >= 500) {
            cooldownUntil = Date.now() + JIKAN_COOLDOWN_MS;
          }
          return null;
        }

        const json = await res.json();
        hasWarnedOffline = false;
        cache[url] = {
          data: json.data,
          expiry: Date.now() + CACHE_DURATION,
        };
        return json.data;
      } catch (err: any) {
        if (signal?.aborted && !timedOut) {
          return null;
        }
        // Network/CORS failure or timeout: pause optional Jikan enrichment briefly
        cooldownUntil = Date.now() + JIKAN_COOLDOWN_MS;
        if (!hasWarnedOffline) {
          hasWarnedOffline = true;
          console.warn(
            'Optional Jikan enrichment unavailable; continuing with TMDB:',
            err?.message || err
          );
        }
        return null;
      } finally {
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onExternalAbort);
      }
    }

    return null;
  });

  if (!signal) {
    inFlight.set(url, requestPromise);
  }

  try {
    return await requestPromise;
  } finally {
    if (!signal) {
      inFlight.delete(url);
    }
  }
}

export const jikan = {
  searchAnime: (query: string, signal?: AbortSignal) =>
    rateLimitedFetch(`${ACTUAL_BASE_URL}/anime?q=${encodeURIComponent(query)}&limit=6`, 1, signal),

  getAnimeDetails: (malId: number) =>
    rateLimitedFetch(`${ACTUAL_BASE_URL}/anime/${malId}/full`),

  getAnimeEpisodes: (malId: number, page = 1) =>
    rateLimitedFetch(`${ACTUAL_BASE_URL}/anime/${malId}/episodes?page=${page}`),

  getAnimeStreaming: (malId: number) =>
    rateLimitedFetch(`${ACTUAL_BASE_URL}/anime/${malId}/streaming`),

  findMalId: async (title: string, year?: string) => {
    let url = `${ACTUAL_BASE_URL}/anime?q=${encodeURIComponent(title)}&limit=5`;
    if (year) url += `&start_date=${year}-01-01`;

    const results = await rateLimitedFetch(url);
    if (!results || results.length === 0) return null;

    const exactMatch = results.find(
      (r: any) =>
        r.title?.toLowerCase() === title.toLowerCase() ||
        r.title_english?.toLowerCase() === title.toLowerCase()
    );

    return exactMatch ? exactMatch.mal_id : results[0].mal_id;
  },

  getTrailerUrl: (anime: any) => {
    if (!anime?.trailer?.youtube_id) return null;
    return `https://www.youtube.com/embed/${anime.trailer.youtube_id}?rel=0&modestbranding=1&autoplay=1`;
  },

  findAnilistId: async (malId?: number | null, title?: string): Promise<number | null> => {
    const cacheKey = malId ? `mal:${malId}` : title ? `title:${title.toLowerCase()}` : '';
    if (!cacheKey) return null;
    if (cache[cacheKey] && cache[cacheKey].expiry > Date.now()) {
      return cache[cacheKey].data;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const query = malId
        ? 'query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { id } }'
        : 'query ($search: String) { Media(search: $search, type: ANIME) { id } }';
      const variables = malId ? { idMal: malId } : { search: title };

      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const json = await res.json();
      const id = json?.data?.Media?.id ?? null;
      cache[cacheKey] = { data: id, expiry: Date.now() + CACHE_DURATION };
      return id;
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  },
};
