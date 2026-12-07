import { collection, query, where, getDocs, deleteDoc, limit } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { tmdb } from './tmdb';

export interface WatchHistoryItem {
  id: number;
  mediaType: 'movie' | 'tv';
  title: string;
  poster_path?: string | null;
  release_date?: string | null;
  season?: number;
  episode?: number;
  timestamp: number;
  duration: number;
  lastUpdated: string;
}

export const HISTORY_UPDATED_EVENT = 'mplotpoint:history-updated';

function getStorageKey(uid?: string | null): string {
  return `mplotpoint_history_${uid || 'guest'}`;
}

export function emitHistoryUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HISTORY_UPDATED_EVENT));
  }
}

export function getLocalWatchHistory(uid?: string | null): WatchHistoryItem[] {
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry: any) =>
          entry &&
          typeof entry.id === 'number' &&
          (entry.mediaType === 'movie' || entry.mediaType === 'tv') &&
          (entry.timestamp || 0) >= 5 &&
          (entry.mediaType === 'tv' ||
            (entry.timestamp || 0) / (entry.duration || 7200) < 0.96)
      )
      .sort(
        (a: WatchHistoryItem, b: WatchHistoryItem) =>
          new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime()
      )
      .slice(0, 12);
  } catch {
    return [];
  }
}

export function upsertWatchHistory(item: WatchHistoryItem, uid?: string | null) {
  try {
    const key = getStorageKey(uid);
    const raw = localStorage.getItem(key);
    const existing: WatchHistoryItem[] = raw ? JSON.parse(raw) : [];
    const filtered = Array.isArray(existing)
      ? existing.filter((e) => !(e.id === item.id && e.mediaType === item.mediaType))
      : [];
    const updated = [item, ...filtered].slice(0, 20);
    localStorage.setItem(key, JSON.stringify(updated));
    emitHistoryUpdated();
  } catch {
    // Ignore storage quota errors
  }
}

export async function removeWatchHistoryItem(
  id: number,
  mediaType: 'movie' | 'tv',
  uid?: string | null
) {
  try {
    const key = getStorageKey(uid);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const next = parsed.filter((e) => !(e.id === id && e.mediaType === mediaType));
        localStorage.setItem(key, JSON.stringify(next));
      }
    }

    // Clear per-item resume keys too
    const prefix = `progress_${uid || 'guest'}_${id}_`;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const storageKey = localStorage.key(i);
      if (storageKey && storageKey.startsWith(prefix)) {
        localStorage.removeItem(storageKey);
      }
    }
  } catch {
    // Ignore storage errors
  }

  emitHistoryUpdated();

  if (uid && auth.currentUser?.uid === uid) {
    try {
      const q = query(
        collection(db, 'watchProgress'),
        where('userId', '==', uid),
        where('movieId', '==', id),
        limit(50)
      );
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, 'watchProgress');
    }
  }
}

export async function loadWatchHistory(uid?: string | null): Promise<WatchHistoryItem[]> {
  const localItems = getLocalWatchHistory(uid);
  if (!uid || auth.currentUser?.uid !== uid) {
    return localItems;
  }

  try {
    const q = query(collection(db, 'watchProgress'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return localItems;

    const mergedMap = new Map<string, WatchHistoryItem>();
    for (const item of localItems) {
      mergedMap.set(`${item.mediaType}_${item.id}`, item);
    }

    const latestByTitle = new Map<string, any>();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (!data.movieId || (data.mediaType !== 'movie' && data.mediaType !== 'tv')) return;
      if ((data.timestamp || 0) < 5) return;

      const mapKey = `${data.mediaType}_${data.movieId}`;
      const updatedMs = data.lastUpdated?.toDate?.()?.getTime?.() || 0;
      const existing = latestByTitle.get(mapKey);
      if (!existing || updatedMs > existing.updatedMs) {
        latestByTitle.set(mapKey, { ...data, updatedMs });
      }
    });

    await Promise.all(
      Array.from(latestByTitle.entries()).map(async ([mapKey, remote]) => {
        const local = mergedMap.get(mapKey);
        const localMs = local ? new Date(local.lastUpdated).getTime() : 0;
        if (local && localMs >= remote.updatedMs) {
          return;
        }

        let title = local?.title || '';
        let posterPath = local?.poster_path || null;
        let releaseDate = local?.release_date || null;

        if (!title) {
          try {
            const details = await tmdb.getDetails(remote.movieId, remote.mediaType);
            title = details?.title || details?.name || '';
            posterPath = details?.poster_path || null;
            releaseDate = details?.release_date || details?.first_air_date || null;
          } catch {
            // Skip unreachable titles
          }
        }

        if (!title) return;

        const duration = remote.duration || (remote.mediaType === 'movie' ? 7200 : 2400);
        if (remote.mediaType === 'movie' && remote.timestamp / duration >= 0.96) {
          return;
        }

        mergedMap.set(mapKey, {
          id: remote.movieId,
          mediaType: remote.mediaType,
          title,
          poster_path: posterPath,
          release_date: releaseDate,
          season: remote.season || 1,
          episode: remote.episode || 1,
          timestamp: remote.timestamp || 0,
          duration,
          lastUpdated: remote.updatedMs
            ? new Date(remote.updatedMs).toISOString()
            : new Date().toISOString(),
        });
      })
    );

    const merged = Array.from(mergedMap.values())
      .sort((a, b) => new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime())
      .slice(0, 12);

    try {
      localStorage.setItem(getStorageKey(uid), JSON.stringify(merged));
    } catch {
      // Ignore storage errors
    }

    return merged;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, 'watchProgress');
  }
}

export function buildShareUrl(
  mediaType: 'movie' | 'tv',
  id: number,
  season?: number,
  episode?: number
): string {
  const url = new URL(window.location.origin);
  url.searchParams.set('type', mediaType);
  url.searchParams.set('id', String(id));
  if (mediaType === 'tv' && season && episode) {
    url.searchParams.set('s', String(season));
    url.searchParams.set('e', String(episode));
  }
  return url.toString();
}

export function parseShareParams(search: string): {
  type: 'movie' | 'tv';
  id: number;
  season?: number;
  episode?: number;
} | null {
  try {
    const params = new URLSearchParams(search);
    const type = params.get('type');
    const rawId = params.get('id');
    if ((type !== 'movie' && type !== 'tv') || !rawId) return null;
    const id = parseInt(rawId, 10);
    if (!Number.isFinite(id) || id <= 0) return null;

    const rawSeason = params.get('s');
    const rawEpisode = params.get('e');
    const season = rawSeason ? parseInt(rawSeason, 10) : undefined;
    const episode = rawEpisode ? parseInt(rawEpisode, 10) : undefined;

    return {
      type,
      id,
      season: season && season > 0 ? season : undefined,
      episode: episode && episode > 0 ? episode : undefined,
    };
  } catch {
    return null;
  }
}
