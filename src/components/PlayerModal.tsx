import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ThumbsUp,
  ThumbsDown,
  Share2,
  Plus,
  Check,
  List,
  PlayCircle,
  Loader2,
  Star,
  ChevronDown,
  ChevronUp,
  Tv,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  Youtube,
  Lock,
  Clock,
  SlidersHorizontal,
  Server,
  SkipForward,
  PanelRightClose,
  PanelRightOpen,
  Keyboard,
  Play,
  X,
  Settings,
  Shield,
  MessageSquare,
  Send,
  Maximize2,
} from 'lucide-react';
import {
  tmdb,
  getTmdbImageUrl,
  getReleaseStatus,
  isRecentTheatricalRelease,
  isFutureDate,
  formatReleaseDate,
  getYoutubeTrailerKey,
} from '../lib/tmdb';
import { jikan } from '../lib/jikan';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  updateDoc,
  increment,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { MediaPoster } from './MediaPoster';
import { StylizedSelect } from './StylizedSelect';
import { upsertWatchHistory, buildShareUrl } from '../lib/watchHistory';
import {
  STREAM_SERVERS,
  ANIME_STREAM_SERVERS,
  QUALITY_PRESET_OPTIONS,
  normalizeQualityPreset,
  getQualityPresetLabel,
  buildEmbedUrl,
  parseEmbedTelemetry,
  type QualityPreset,
} from '../lib/embedPlayer';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PlayerModal({
  isOpen,
  user,
  onClose,
  item,
  mediaType,
  initialSeason = 1,
  initialEpisode = 1,
  onPlaybackPositionChange,
  onOpenDetail,
  onShowRestricted,
  onShowConfirm,
  onNotify,
}: any) {
  const isAnimation = Boolean(
    item?.mal_id ||
    (item?.genres?.some((g: any) => g.id === 16) &&
      (item?.original_language === 'ja' || item?.origin_country?.includes('JP')))
  );
  const currentServers = isAnimation ? ANIME_STREAM_SERVERS : STREAM_SERVERS;

  const [seasonNum, setSeasonNum] = useState(initialSeason);
  const [episodeNum, setEpisodeNum] = useState(initialEpisode);
  const [seasons, setSeasons] = useState<any[]>([]);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [jikanEpisodes, setJikanEpisodes] = useState<any[]>([]);
  const [jikanStreaming, setJikanStreaming] = useState<any[]>([]);
  const [jikanAnime, setJikanAnime] = useState<any>(null);
  const [malId, setMalId] = useState<number | null>(item?.mal_id || null);
  const [popupShield, setPopupShield] = useState<boolean>(() => {
    try {
      return localStorage.getItem('popup_shield') === 'true';
    } catch {
      return false;
    }
  });
  const [fallbackLayer, setFallbackLayer] = useState<'primary' | 'official' | 'trailer' | 'error'>('primary');
  const [activeSource, setActiveSource] = useState('vidlink.pro');
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [showSlowHint, setShowSlowHint] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);
  const [isSynopsisExpanded, setIsSynopsisExpanded] = useState(false);
  const [showCommentsSheet, setShowCommentsSheet] = useState(false);
  const [isScrolledPast, setIsScrolledPast] = useState(false);
  const [isMiniPlayerDismissed, setIsMiniPlayerDismissed] = useState(false);
  const [userLiked, setUserLiked] = useState(false);
  const [userDisliked, setUserDisliked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [userData, setUserData] = useState<any>(null);
  const [watchProgress, setWatchProgress] = useState<Record<string, any>>({});
  const [initialSeekTime, setInitialSeekTime] = useState(0);
  const [stableViews] = useState(() => (Math.random() * 4 + 0.8).toFixed(1));
  const [quality, setQuality] = useState<QualityPreset>(() => {
    try {
      return normalizeQualityPreset(localStorage.getItem('preferred_quality'));
    } catch {
      return 'auto';
    }
  });
  const [iframeReloadNonce, setIframeReloadNonce] = useState(0);
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hasLiveTelemetry, setHasLiveTelemetry] = useState(false);
  const [syncedTimestamp, setSyncedTimestamp] = useState(0);
  const [syncedDuration, setSyncedDuration] = useState(0);
  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(null);
  const [activePlayerMenu, setActivePlayerMenu] = useState<'none' | 'server' | 'settings'>('none');

  const currentTimeRef = useRef(0);
  const durationRef = useRef(mediaType === 'movie' ? 7200 : 2400);
  const hasLiveTelemetryRef = useRef(false);
  const lastLocalPersistRef = useRef(0);
  const lastRemotePersistRef = useRef(0);
  const autoPromptedKeyRef = useRef<string | null>(null);
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const shortcutsRef = useRef<HTMLDivElement>(null);
  const playerHudRef = useRef<HTMLDivElement>(null);

  // Reset per-title state whenever item or mediaType changes
  useEffect(() => {
    if (!item) return;
    setSeasonNum(initialSeason);
    setEpisodeNum(initialEpisode);
    setSeasons([]);
    setEpisodes([]);
    setJikanEpisodes([]);
    setJikanStreaming([]);
    setJikanAnime(null);
    setMalId(item.mal_id || null);
    setFallbackLayer('primary');
    setActiveSource('vidlink.pro');
    setUserLiked(false);
    setUserDisliked(false);
    setInWatchlist(false);
    setInitialSeekTime(0);
    setSyncedTimestamp(0);
    setSyncedDuration(0);
    setHasLiveTelemetry(false);
    setAutoNextCountdown(null);
    setActivePlayerMenu('none');
    currentTimeRef.current = 0;
    durationRef.current =
      mediaType === 'movie' ? (item.runtime ? item.runtime * 60 : 7200) : 2400;
    hasLiveTelemetryRef.current = false;
    autoPromptedKeyRef.current = null;
  }, [item?.id, mediaType, initialSeason, initialEpisode]);

  const releaseInfo = getReleaseStatus(item || jikanAnime);
  const isRecentTheatrical = mediaType === 'movie' && isRecentTheatricalRelease(item);
  const trailerKey = getYoutubeTrailerKey(item, jikanAnime);
  const activeEpisode =
    mediaType === 'tv' ? episodes.find((ep: any) => ep.episode_number === episodeNum) : null;
  const isUnreleasedEpisode =
    mediaType === 'tv' &&
    (isFutureDate(activeEpisode?.air_date) || isFutureDate(activeEpisode?.aired));
  const isBlockedFromPlayback = releaseInfo.isUnreleased || isUnreleasedEpisode;

  const nextEpisodeTarget = (() => {
    if (mediaType !== 'tv') return null;

    if (episodes.length > 0) {
      const nextInSeason = episodes.find((ep: any) => ep.episode_number === episodeNum + 1);
      if (nextInSeason && !isFutureDate(nextInSeason.air_date)) {
        return {
          season: seasonNum,
          episode: nextInSeason.episode_number,
          title: nextInSeason.name || `Episode ${nextInSeason.episode_number}`,
          isNextSeason: false,
        };
      }

      const lastInSeason = episodes[episodes.length - 1]?.episode_number || 0;
      if (episodeNum >= lastInSeason) {
        const nextSeasonObj = seasons.find((s: any) => s.season_number === seasonNum + 1);
        if (nextSeasonObj && !isFutureDate(nextSeasonObj.air_date)) {
          return {
            season: nextSeasonObj.season_number,
            episode: 1,
            title: nextSeasonObj.name || `Season ${nextSeasonObj.season_number} · E1`,
            isNextSeason: true,
          };
        }
      }
      return null;
    }

    if (jikanEpisodes.length > 0) {
      const nextJikan = jikanEpisodes.find((ep: any) => ep.mal_id === episodeNum + 1);
      if (nextJikan) {
        return {
          season: seasonNum,
          episode: nextJikan.mal_id,
          title: nextJikan.title || `Episode ${nextJikan.mal_id}`,
          isNextSeason: false,
        };
      }
    }

    return null;
  })();

  useEffect(() => {
    if (!isOpen || !item || isBlockedFromPlayback || fallbackLayer !== 'primary') {
      setIframeLoaded(false);
      setShowSlowHint(false);
      return;
    }
    setIframeLoaded(false);
    setShowSlowHint(false);
    setHasLiveTelemetry(false);
    hasLiveTelemetryRef.current = false;
    setAutoNextCountdown(null);
    const slowTimer = setTimeout(() => {
      setShowSlowHint(true);
    }, 6000);
    return () => clearTimeout(slowTimer);
  }, [
    isOpen,
    item?.id,
    activeSource,
    seasonNum,
    episodeNum,
    fallbackLayer,
    isBlockedFromPlayback,
    iframeReloadNonce,
  ]);

  useEffect(() => {
    const handleResize = () => {
      setIsSidebarMinimized(window.innerWidth < 1024);
      if (window.innerWidth < 1024) setIsTheaterMode(false);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!showShortcuts && activePlayerMenu === 'none') return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (showShortcuts && shortcutsRef.current && !shortcutsRef.current.contains(target)) {
        setShowShortcuts(false);
      }
      if (activePlayerMenu !== 'none' && playerHudRef.current && !playerHudRef.current.contains(target)) {
        setActivePlayerMenu('none');
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [showShortcuts, activePlayerMenu]);

  const resolveActiveDuration = () => {
    if (durationRef.current > 30) return Math.round(durationRef.current);
    if (mediaType === 'movie') return item?.runtime ? item.runtime * 60 : 7200;
    return activeEpisode?.runtime ? activeEpisode.runtime * 60 : 2400;
  };

  const recordLocalContinueWatching = (targetSeason: number, targetEpisode: number) => {
    const elapsed = Math.floor(currentTimeRef.current);
    if (!item || elapsed < 5 || isBlockedFromPlayback) return;
    const uid = auth.currentUser?.uid || null;
    const duration = resolveActiveDuration();
    upsertWatchHistory(
      {
        id: item.id,
        mediaType,
        title: item.title || item.name || 'Untitled',
        poster_path: item.poster_path || null,
        release_date: item.release_date || item.first_air_date || null,
        season: mediaType === 'tv' ? targetSeason : undefined,
        episode: mediaType === 'tv' ? targetEpisode : undefined,
        timestamp: elapsed,
        duration,
        lastUpdated: new Date().toISOString(),
      },
      uid
    );
  };

  const persistLocalCheckpoint = (targetSeason: number, targetEpisode: number) => {
    const elapsed = Math.floor(currentTimeRef.current);
    if (!item || elapsed < 5 || isBlockedFromPlayback) return;
    const uid = auth.currentUser?.uid || 'guest';
    const currentKey = mediaType === 'movie' ? 'movie' : `s${targetSeason}e${targetEpisode}`;
    const storageKey = `progress_${uid}_${item.id}_${currentKey}`;
    const duration = resolveActiveDuration();
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          timestamp: elapsed,
          duration,
          lastUpdated: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
    recordLocalContinueWatching(targetSeason, targetEpisode);
  };

  const saveCurrentProgress = async (targetSeason = seasonNum, targetEpisode = episodeNum) => {
    const elapsed = Math.floor(currentTimeRef.current);
    if (!item || elapsed < 5) return;

    persistLocalCheckpoint(targetSeason, targetEpisode);
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;
    const progressKey =
      mediaType === 'movie'
        ? `${uid}_movie_${item.id}`
        : `${uid}_tv_${item.id}_s${targetSeason}_e${targetEpisode}`;
    const progressRef = doc(db, 'watchProgress', progressKey);
    const duration = resolveActiveDuration();

    try {
      await setDoc(
        progressRef,
        {
          userId: uid,
          movieId: item.id,
          mediaType,
          season: mediaType === 'tv' ? targetSeason : null,
          episode: mediaType === 'tv' ? targetEpisode : null,
          timestamp: elapsed,
          lastUpdated: serverTimestamp(),
          duration,
        },
        { merge: true }
      );

      const key = mediaType === 'movie' ? 'movie' : `s${targetSeason}e${targetEpisode}`;
      setWatchProgress((prev) => ({
        ...prev,
        [key]: { timestamp: elapsed, duration },
      }));
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `watchProgress/${progressKey}`);
    }
  };

  const advanceToEpisode = (
    targetSeason: number,
    targetEpisode: number,
    isNextSeason = false
  ) => {
    saveCurrentProgress(seasonNum, episodeNum);
    setAutoNextCountdown(null);
    autoPromptedKeyRef.current = null;
    currentTimeRef.current = 0;
    durationRef.current = 2400;
    setInitialSeekTime(0);
    setSyncedTimestamp(0);
    setSyncedDuration(0);
    setFallbackLayer('primary');

    if (isNextSeason) {
      setSeasonNum(targetSeason);
      setEpisodeNum(targetEpisode);
      loadEpisodes(targetSeason);
    } else {
      setEpisodeNum(targetEpisode);
    }

    onPlaybackPositionChange?.(targetSeason, targetEpisode);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Load watch progress (supports both logged-in users and local guest resume)
  useEffect(() => {
    if (!isOpen || !item) return;
    let cancelled = false;

    const loadWatchProgress = async () => {
      const uid = auth.currentUser?.uid || 'guest';
      const currentKey = mediaType === 'movie' ? 'movie' : `s${seasonNum}e${episodeNum}`;
      const storageKey = `progress_${uid}_${item.id}_${currentKey}`;

      try {
        const localData = localStorage.getItem(storageKey);
        if (localData) {
          const parsed = JSON.parse(localData);
          const saved = parsed.timestamp || 0;
          if (!cancelled) {
            setInitialSeekTime(saved);
            setSyncedTimestamp(saved);
            if (parsed.duration && parsed.duration > 30) {
              durationRef.current = parsed.duration;
              setSyncedDuration(parsed.duration);
            }
            currentTimeRef.current = saved;
          }
          return;
        }

        if (!auth.currentUser) return;

        const q = query(
          collection(db, 'watchProgress'),
          where('userId', '==', uid),
          where('movieId', '==', item.id),
          limit(50)
        );
        const snap = await getDocs(q);
        const progress: Record<string, any> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const key = data.mediaType === 'movie' ? 'movie' : `s${data.season}e${data.episode}`;
          progress[key] = data;
        });

        if (!cancelled) {
          setWatchProgress(progress);
          const entry = progress[currentKey];
          const savedTime = entry?.timestamp || 0;
          setInitialSeekTime(savedTime);
          setSyncedTimestamp(savedTime);
          if (entry?.duration && entry.duration > 30) {
            durationRef.current = entry.duration;
            setSyncedDuration(entry.duration);
          }
          currentTimeRef.current = savedTime;
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.LIST, 'watchProgress');
      }
    };

    loadWatchProgress();
    return () => {
      cancelled = true;
    };
  }, [isOpen, item?.id, mediaType, seasonNum, episodeNum]);

  // Listen to real playback telemetry from supporting embed iframes (VidLink / VidFast)
  useEffect(() => {
    if (!isOpen || !item || isBlockedFromPlayback || fallbackLayer !== 'primary') return;

    const activeSeason = seasonNum;
    const activeEpisodeNum = episodeNum;
    const currentEpKey = `s${activeSeason}e${activeEpisodeNum}`;

    const handleMessage = (event: MessageEvent) => {
      const telemetry = parseEmbedTelemetry(event, item.id);
      if (!telemetry) return;

      if (!hasLiveTelemetryRef.current) {
        hasLiveTelemetryRef.current = true;
        setHasLiveTelemetry(true);
      }

      if (telemetry.duration && telemetry.duration > 30) {
        durationRef.current = telemetry.duration;
        setSyncedDuration(Math.round(telemetry.duration));
      }

      if (telemetry.currentTime !== undefined && telemetry.currentTime >= 0) {
        currentTimeRef.current = telemetry.currentTime;
      }

      const now = Date.now();

      if (telemetry.eventType === 'play') {
        setAutoNextCountdown(null);
      } else if (telemetry.eventType === 'pause' || telemetry.eventType === 'seeked') {
        setSyncedTimestamp(Math.floor(currentTimeRef.current));
        lastLocalPersistRef.current = now;
        lastRemotePersistRef.current = now;
        saveCurrentProgress(activeSeason, activeEpisodeNum);
      } else if (telemetry.eventType === 'timeupdate') {
        if (now - lastLocalPersistRef.current >= 5000) {
          lastLocalPersistRef.current = now;
          setSyncedTimestamp(Math.floor(currentTimeRef.current));
          persistLocalCheckpoint(activeSeason, activeEpisodeNum);
        }
        if (auth.currentUser && now - lastRemotePersistRef.current >= 30000) {
          lastRemotePersistRef.current = now;
          saveCurrentProgress(activeSeason, activeEpisodeNum);
        }
        if (
          mediaType === 'tv' &&
          nextEpisodeTarget &&
          durationRef.current > 60 &&
          currentTimeRef.current / durationRef.current >= 0.96 &&
          autoPromptedKeyRef.current !== currentEpKey
        ) {
          autoPromptedKeyRef.current = currentEpKey;
          setAutoNextCountdown(10);
        }
      } else if (telemetry.eventType === 'ended') {
        if (durationRef.current > 30 && currentTimeRef.current < durationRef.current * 0.9) {
          currentTimeRef.current = durationRef.current;
        }
        setSyncedTimestamp(Math.floor(currentTimeRef.current));
        saveCurrentProgress(activeSeason, activeEpisodeNum);
        if (mediaType === 'tv' && nextEpisodeTarget) {
          autoPromptedKeyRef.current = currentEpKey;
          setAutoNextCountdown(10);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    isOpen,
    item?.id,
    mediaType,
    seasonNum,
    episodeNum,
    fallbackLayer,
    isBlockedFromPlayback,
    nextEpisodeTarget,
  ]);

  // Fallback silent progress tracker only when embed server does not emit postMessage telemetry
  useEffect(() => {
    if (!isOpen || !item || isBlockedFromPlayback) return;

    const activeSeason = seasonNum;
    const activeEpisodeNum = episodeNum;
    let ticks = 0;

    const interval = setInterval(() => {
      if (hasLiveTelemetryRef.current || !iframeLoaded) return;

      currentTimeRef.current += 1;
      ticks += 1;

      if (ticks % 5 === 0) {
        persistLocalCheckpoint(activeSeason, activeEpisodeNum);
      }

      if (auth.currentUser && ticks % 30 === 0) {
        saveCurrentProgress(activeSeason, activeEpisodeNum);
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      saveCurrentProgress(activeSeason, activeEpisodeNum);
    };
  }, [isOpen, item?.id, mediaType, seasonNum, episodeNum, isBlockedFromPlayback, iframeLoaded]);

  // TV auto-advance countdown timer
  useEffect(() => {
    if (autoNextCountdown === null || !nextEpisodeTarget) return;
    if (autoNextCountdown <= 0) {
      advanceToEpisode(
        nextEpisodeTarget.season,
        nextEpisodeTarget.episode,
        nextEpisodeTarget.isNextSeason
      );
      return;
    }
    const timer = setTimeout(() => {
      setAutoNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [autoNextCountdown, nextEpisodeTarget]);

  // Desktop keyboard shortcuts (F fullscreen, T theater, N next episode, Esc exit)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        target?.closest('[role="listbox"]')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (activePlayerMenu !== 'none') {
          setActivePlayerMenu('none');
        } else if (showShortcuts) {
          setShowShortcuts(false);
        } else if (isTheaterMode) {
          setIsTheaterMode(false);
        } else {
          onClose();
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'f') {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else if (playerContainerRef.current?.requestFullscreen) {
          playerContainerRef.current.requestFullscreen().catch(() => {});
        }
      } else if (key === 't' && window.innerWidth >= 1024) {
        e.preventDefault();
        setIsTheaterMode((prev) => !prev);
      } else if (key === 'n' && mediaType === 'tv' && nextEpisodeTarget) {
        e.preventDefault();
        advanceToEpisode(
          nextEpisodeTarget.season,
          nextEpisodeTarget.episode,
          nextEpisodeTarget.isNextSeason
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, showShortcuts, activePlayerMenu, isTheaterMode, mediaType, nextEpisodeTarget]);

  useEffect(() => {
    const scrollEl = mainScrollRef.current;
    if (!scrollEl) return;

    const handleScroll = () => {
      const top = scrollEl.scrollTop;
      const isPast = top > 280;
      setIsScrolledPast(isPast);
      if (top <= 100) {
        setIsMiniPlayerDismissed(false);
      }
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', handleScroll);
  }, []);

  const loadComments = async (cancelledRef?: { current: boolean }) => {
    if (!item || !auth.currentUser) {
      if (!cancelledRef?.current) setComments([]);
      return;
    }
    try {
      const q = query(
        collection(db, 'comments'),
        where('movieId', '==', item.id),
        where('mediaType', '==', mediaType),
        limit(50)
      );
      const snap = await getDocs(q);
      const loadedComments = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
      loadedComments.sort(
        (a: any, b: any) => (b.timestamp?.toDate?.() || 0) - (a.timestamp?.toDate?.() || 0)
      );
      if (!cancelledRef?.current) setComments(loadedComments);
    } catch (e: any) {
      if (!cancelledRef?.current) setComments([]);
      handleFirestoreError(e, OperationType.LIST, 'comments');
    }
  };

  const loadEpisodes = async (season: number, resolvedMalId: number | null = malId) => {
    if (!item) return;
    setLoadingEpisodes(true);
    try {
      const data = await tmdb.getTVEpisodes(item.id, season);
      if (data?.episodes?.length > 0) {
        setEpisodes(data.episodes);
      } else if (resolvedMalId) {
        const eps = await jikan.getAnimeEpisodes(resolvedMalId);
        if (eps) setJikanEpisodes(eps);
      }
    } catch (e) {
      console.error('TMDB Episodes load failed:', e);
      if (resolvedMalId) {
        const eps = await jikan.getAnimeEpisodes(resolvedMalId);
        if (eps) setJikanEpisodes(eps);
      }
    } finally {
      setLoadingEpisodes(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !item) return;
    const cancelledRef = { current: false };

    const loadData = async () => {
      let resolvedMalId: number | null = item.mal_id || null;

      if (auth.currentUser) {
        const uid = auth.currentUser.uid;
        try {
          const [userDoc, likeDoc, watchlistDoc] = await Promise.all([
            getDoc(doc(db, 'users', uid)),
            getDoc(doc(db, 'likes', `${uid}_${mediaType}_${item.id}`)),
            getDoc(doc(db, 'watchlist', `${uid}_${mediaType}_${item.id}`)),
          ]);
          if (!cancelledRef.current) {
            if (userDoc.exists()) setUserData(userDoc.data());
            setUserLiked(likeDoc.exists());
            setInWatchlist(watchlistDoc.exists());
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, `users/${uid}`);
        }
      }

      // Likes count (only query Firestore when authenticated to avoid permission-denied for guests)
      if (auth.currentUser) {
        try {
          const likesQuery = query(
            collection(db, 'likes'),
            where('movieId', '==', item.id),
            where('mediaType', '==', mediaType),
            limit(200)
          );
          const likesSnap = await getDocs(likesQuery);
          if (!cancelledRef.current) setLikeCount(likesSnap.size);
        } catch (e) {
          handleFirestoreError(e, OperationType.LIST, 'likes');
        }
      } else if (!cancelledRef.current) {
        setLikeCount(0);
      }

      // Recommendations
      try {
        const recs = await tmdb.getSimilar(item.id, mediaType);
        if (!cancelledRef.current && recs?.results) {
          setRecommendations(recs.results.slice(0, 10));
        }
      } catch (e) {
        console.error(e);
      }

      loadComments(cancelledRef);

      if (isAnimation && !resolvedMalId) {
        const title = item.title || item.name;
        const year = (item.release_date || item.first_air_date)?.slice(0, 4);
        if (title) {
          resolvedMalId = await jikan.findMalId(title, year);
          if (!cancelledRef.current && resolvedMalId) setMalId(resolvedMalId);
        }
      }



      if (isAnimation && resolvedMalId) {
        try {
          const [details, stream] = await Promise.all([
            jikan.getAnimeDetails(resolvedMalId),
            jikan.getAnimeStreaming(resolvedMalId),
          ]);
          if (!cancelledRef.current) {
            if (details) setJikanAnime(details);
            if (stream) setJikanStreaming(stream);
          }
        } catch (err) {
          console.warn('Optional Jikan enrichment skipped:', err);
        }
      }

      if (mediaType === 'tv') {
        try {
          const tvData = await tmdb.getTVSeasons(item.id);
          if (!cancelledRef.current && tvData?.seasons) {
            const validSeasons = tvData.seasons.filter((s: any) => s.season_number > 0);
            setSeasons(validSeasons);
            loadEpisodes(initialSeason, resolvedMalId);
          } else if (resolvedMalId) {
            const eps = await jikan.getAnimeEpisodes(resolvedMalId);
            if (!cancelledRef.current && eps) setJikanEpisodes(eps);
          }
        } catch (e) {
          console.error('TMDB Seasons load failed:', e);
          if (resolvedMalId) {
            const eps = await jikan.getAnimeEpisodes(resolvedMalId);
            if (!cancelledRef.current && eps) setJikanEpisodes(eps);
          }
        }
      }
    };

    loadData();
    return () => {
      cancelledRef.current = true;
    };
  }, [isOpen, item?.id, mediaType, user?.uid]);

  if (!isOpen || !item) return null;

  const title = item.title || item.name;
  const isSignedIn = Boolean(user || auth.currentUser);

  const getNextServer = () => {
    const servers = isAnimation ? ANIME_STREAM_SERVERS : STREAM_SERVERS;
    const idx = servers.findIndex((s) => s.id === activeSource);
    return servers[(idx + 1) % servers.length];
  };

  const finalEmbedUrl = buildEmbedUrl({
    source: activeSource,
    mediaType,
    tmdbId: item.id,
    season: seasonNum,
    episode: episodeNum,
    startAtSeconds: initialSeekTime,
  });

  const handleLike = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to like movies and shows.');
      return;
    }
    const uid = auth.currentUser.uid;
    const likePath = `likes/${uid}_${mediaType}_${item.id}`;
    const likeRef = doc(db, 'likes', `${uid}_${mediaType}_${item.id}`);

    try {
      if (userLiked) {
        await deleteDoc(likeRef);
        setUserLiked(false);
        setLikeCount((c) => Math.max(0, c - 1));
      } else {
        await setDoc(likeRef, { userId: uid, movieId: item.id, mediaType, timestamp: serverTimestamp() });
        setUserLiked(true);
        setUserDisliked(false);
        setLikeCount((c) => c + 1);
      }
    } catch (e) {
      onNotify?.('Could not update reaction', 'error');
      handleFirestoreError(e, userLiked ? OperationType.DELETE : OperationType.CREATE, likePath);
    }
  };

  const handleDislike = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to rate or react to titles.');
      return;
    }
    const nextDisliked = !userDisliked;
    setUserDisliked(nextDisliked);
    if (nextDisliked && userLiked) {
      const uid = auth.currentUser.uid;
      const likePath = `likes/${uid}_${mediaType}_${item.id}`;
      try {
        await deleteDoc(doc(db, 'likes', `${uid}_${mediaType}_${item.id}`));
        setUserLiked(false);
        setLikeCount((c) => Math.max(0, c - 1));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, likePath);
      }
    }
    onNotify?.(nextDisliked ? 'Feedback noted' : 'Dislike removed', 'info');
  };

  const handleShare = async () => {
    const shareText = `Watch ${title} on MPlotPoint`;
    const shareUrl = buildShareUrl(
      mediaType,
      item.id,
      mediaType === 'tv' ? seasonNum : undefined,
      mediaType === 'tv' ? episodeNum : undefined
    );
    try {
      if (navigator.share) {
        await navigator.share({ title, text: shareText, url: shareUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        onNotify?.('Link copied to clipboard', 'success');
      } else {
        onNotify?.('Share is not supported in this browser', 'info');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        onNotify?.('Could not share link', 'error');
      }
    }
  };

  const handleWatchlist = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to save titles to your personal watchlist.');
      return;
    }
    const uid = auth.currentUser.uid;
    const watchlistPath = `watchlist/${uid}_${mediaType}_${item.id}`;
    const watchlistRef = doc(db, 'watchlist', `${uid}_${mediaType}_${item.id}`);

    if (inWatchlist) {
      onShowConfirm(
        'Remove from Watchlist',
        `Are you sure you want to remove "${title}" from your watchlist?`,
        'warning',
        async () => {
          try {
            await deleteDoc(watchlistRef);
            setInWatchlist(false);
            onNotify?.('Removed from watchlist', 'info');
          } catch (e) {
            onNotify?.('Failed to remove from watchlist', 'error');
            handleFirestoreError(e, OperationType.DELETE, watchlistPath);
          }
        }
      );
    } else {
      try {
        await setDoc(watchlistRef, { userId: uid, movieId: item.id, mediaType, addedAt: serverTimestamp() });
        setInWatchlist(true);
        onNotify?.('Added to your watchlist', 'success');
      } catch (e) {
        onNotify?.('Failed to add to watchlist', 'error');
        handleFirestoreError(e, OperationType.CREATE, watchlistPath);
      }
    }
  };

  const handlePostComment = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to post comments and join the discussion.');
      return;
    }
    const trimmedText = commentText.trim().slice(0, 1000);
    if (!trimmedText) return;

    try {
      const nickname = (userData?.nickname || auth.currentUser.email?.split('@')[0] || 'User').slice(0, 60);
      const photoURL = userData?.photoURL ? String(userData.photoURL).slice(0, 500) : null;

      await addDoc(collection(db, 'comments'), {
        userId: auth.currentUser.uid,
        movieId: item.id,
        mediaType,
        text: trimmedText,
        nickname,
        photoURL,
        timestamp: serverTimestamp(),
        likes: 0,
      });

      setCommentText('');
      onNotify?.('Comment posted', 'success');
      loadComments();
    } catch (e) {
      onNotify?.('Failed to post comment', 'error');
      handleFirestoreError(e, OperationType.CREATE, 'comments');
    }
  };

  const handleLikeComment = async (commentId: string) => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to like comments.');
      return;
    }
    const commentPath = `comments/${commentId}`;
    try {
      const commentRef = doc(db, 'comments', commentId);
      await updateDoc(commentRef, { likes: increment(1) });
      loadComments();
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, commentPath);
    }
  };

  const getTimeAgo = (date: Date) => {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    const intervals = {
      year: 31536000,
      month: 2592000,
      week: 604800,
      day: 86400,
      hour: 3600,
      minute: 60,
    };
    for (const [unit, secondsInUnit] of Object.entries(intervals)) {
      const interval = Math.floor(seconds / secondsInUnit);
      if (interval >= 1) return `${interval} ${unit}${interval !== 1 ? 's' : ''} ago`;
    }
    return 'just now';
  };

  const handleReportBroken = () => {
    setIsReporting(true);
    setTimeout(() => {
      if (fallbackLayer === 'primary') {
        if (jikanStreaming.length > 0) setFallbackLayer('official');
        else if (trailerKey) setFallbackLayer('trailer');
        else setFallbackLayer('error');
      } else if (fallbackLayer === 'official') {
        if (trailerKey) setFallbackLayer('trailer');
        else setFallbackLayer('error');
      } else if (fallbackLayer === 'trailer') {
        setFallbackLayer('error');
      }
      setIsReporting(false);
    }, 450);
  };

  const userInitial =
    userData?.nickname?.charAt(0).toUpperCase() || auth.currentUser?.email?.charAt(0).toUpperCase() || 'U';

  return (
    <div className="fixed inset-0 bg-black/95 flex items-center justify-center z-[10000] animate-fadeIn pt-14 md:pt-16">
      <div className="w-full h-full bg-modal-bg flex flex-col overflow-hidden relative">
        <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">
          {/* Main Scroll Container (Single unified scroll on mobile, independent pane on desktop) */}
          <div ref={mainScrollRef} className="flex-1 flex flex-col overflow-y-auto bg-bg-base min-h-0">
            {/* Compact Top Navigation Bar above video for clean non-overlapping controls */}
            <div className="flex items-center justify-between gap-3 px-3 sm:px-6 py-2 bg-surface border-b border-white/[0.06] shrink-0">
              <button
                type="button"
                className="min-h-[40px] px-2.5 -ml-1 rounded-lg text-white hover:text-accent inline-flex items-center gap-2 text-sm font-medium cursor-pointer transition-colors"
                onClick={onClose}
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-2 truncate min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-text-secondary truncate">
                  {title}
                  {mediaType === 'tv' ? ` · S${seasonNum}E${episodeNum}` : ''}
                </span>
                {isAnimation && (
                  <span className="hidden sm:inline-flex text-[11px] font-medium text-accent/90 shrink-0">
                    <span aria-hidden="true" className="text-text-secondary/60 mr-1.5">·</span>
                    Anime Engine
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div ref={shortcutsRef} className="relative hidden lg:block">
                  <button
                    type="button"
                    aria-label="Keyboard shortcuts"
                    aria-expanded={showShortcuts}
                    onClick={() => setShowShortcuts((s) => !s)}
                    className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition-colors ${
                      showShortcuts
                        ? 'bg-accent/20 text-accent'
                        : 'bg-white/5 hover:bg-white/10 text-text-secondary hover:text-white'
                    }`}
                  >
                    <Keyboard className="w-4 h-4" />
                  </button>

                  {showShortcuts && (
                    <div className="absolute right-0 top-full mt-2 w-56 bg-surface-elevated border border-white/15 rounded-xl p-3 shadow-[0_18px_44px_rgba(0,0,0,0.8)] z-50 animate-slideDown text-xs">
                      <div className="font-display font-bold text-white mb-2">
                        Keyboard Shortcuts
                      </div>
                      <div className="space-y-1.5 text-text-secondary">
                        <div className="flex items-center justify-between">
                          <span>Fullscreen</span>
                          <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-[11px]">
                            F
                          </kbd>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Theater Mode</span>
                          <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-[11px]">
                            T
                          </kbd>
                        </div>
                        {mediaType === 'tv' && (
                          <div className="flex items-center justify-between">
                            <span>Next Episode</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-[11px]">
                              N
                            </kbd>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <span>Close / Exit Theater</span>
                          <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-[11px]">
                            Esc
                          </kbd>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  aria-label={isTheaterMode ? 'Exit theater mode' : 'Enter theater mode'}
                  className={`hidden lg:inline-flex min-h-[40px] px-3 rounded-lg text-xs font-semibold items-center gap-1.5 cursor-pointer transition-colors ${
                    isTheaterMode
                      ? 'bg-accent text-white'
                      : 'bg-white/5 hover:bg-white/10 text-white'
                  }`}
                  onClick={() => setIsTheaterMode((prev) => !prev)}
                >
                  {isTheaterMode ? (
                    <PanelRightOpen className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  )}
                  <span>{isTheaterMode ? 'Default' : 'Theater'}</span>
                </button>

                <button
                  type="button"
                  aria-label="Share title"
                  title="Share"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  onClick={handleShare}
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Desktop Placeholder when docked on desktop to prevent layout shift */}
            {isScrolledPast && !isMiniPlayerDismissed && (
              <div className="hidden lg:block w-full aspect-video bg-black/40 rounded-xl border border-dashed border-white/10 shrink-0">
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-text-secondary text-xs">
                  <PlayCircle className="w-6 h-6 text-accent animate-pulse" />
                  <span>Playing in mini-player on the right</span>
                  <button
                    type="button"
                    className="text-xs text-white underline hover:text-accent cursor-pointer"
                    onClick={() => {
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Scroll back to top
                  </button>
                </div>
              </div>
            )}

            {/* Video Player (Sticky at top on mobile; docks to bottom-right on PC when scrolled) */}
            <div
              ref={playerContainerRef}
              className={`w-full bg-black shrink-0 transition-all duration-300 ${
                isScrolledPast && !isMiniPlayerDismissed
                  ? 'sticky top-0 z-30 shadow-2xl lg:fixed lg:bottom-6 lg:right-6 lg:w-[380px] lg:z-50 lg:rounded-2xl lg:shadow-[0_20px_50px_rgba(0,0,0,0.85)] lg:border lg:border-white/20 lg:overflow-hidden lg:animate-slideUp'
                  : 'sticky top-0 z-30'
              }`}
            >
              {/* Desktop Mini-Player Top Control Strip (Visible when docked on PC) */}
              {isScrolledPast && !isMiniPlayerDismissed && (
                <div className="hidden lg:flex items-center justify-between px-3 py-1.5 bg-surface-elevated/95 border-b border-white/15 text-xs">
                  <span className="font-semibold text-white truncate max-w-[240px]">
                    {title}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label="Expand player"
                      title="Scroll to top & expand"
                      className="p-1 rounded text-text-secondary hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      onClick={() => {
                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Close mini-player"
                      title="Dismiss mini-player"
                      className="p-1 rounded text-text-secondary hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      onClick={() => setIsMiniPlayerDismissed(true)}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div
                className="relative w-full aspect-video mx-auto bg-black"
                style={
                  isTheaterMode && !(isScrolledPast && !isMiniPlayerDismissed)
                    ? { maxWidth: 'min(100%, calc(76vh * 16 / 9))' }
                    : undefined
                }
              >
                {isBlockedFromPlayback ? (
                  fallbackLayer === 'trailer' && trailerKey ? (
                    <div className="absolute inset-0 flex flex-col bg-modal-bg">
                      <div className="flex-1 relative">
                        <iframe
                          src={`https://www.youtube.com/embed/${trailerKey}?rel=0&modestbranding=1&autoplay=1`}
                          allowFullScreen
                          title={`${title} Official Trailer`}
                          className="absolute inset-0 w-full h-full border-none"
                        />
                      </div>
                      <div className="bg-accent/10 border-t border-accent/20 p-2 flex items-center justify-center gap-3">
                        <Youtube className="w-4 h-4 text-accent" />
                        <span className="text-xs font-medium text-white">
                          Playing official trailer.
                        </span>
                        <button
                          type="button"
                          className="bg-white/10 hover:bg-white/20 px-3 py-1 rounded text-xs font-bold cursor-pointer"
                          onClick={() => setFallbackLayer('primary')}
                        >
                          Back to Release Info
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-5 sm:p-8 text-center bg-modal-bg">
                      <div className="w-12 h-12 rounded-full bg-accent/15 border border-accent/25 flex items-center justify-center text-accent mb-3">
                        <Clock className="w-6 h-6" />
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-white mb-1.5">
                        {isUnreleasedEpisode ? 'Episode Not Yet Aired' : 'Not Yet Released'}
                      </h3>
                      <p className="text-text-secondary text-xs sm:text-sm max-w-md leading-relaxed mb-5">
                        {isUnreleasedEpisode ? (
                          <>
                            Episode {episodeNum}
                            {activeEpisode?.name ? ` (${activeEpisode.name})` : ''}{' '}
                            {formatReleaseDate(activeEpisode?.air_date)
                              ? `is scheduled to air on ${formatReleaseDate(activeEpisode?.air_date)}.`
                              : 'has not aired yet and is not available to stream.'}
                          </>
                        ) : (
                          <>
                            {title} ({releaseInfo.statusText})
                            {releaseInfo.formattedDate
                              ? ` is scheduled for release on ${releaseInfo.formattedDate}.`
                              : ' has not been released yet.'}{' '}
                            Streaming will unlock once it becomes available.
                          </>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {trailerKey ? (
                          <button
                            type="button"
                            onClick={() => setFallbackLayer('trailer')}
                            className="bg-accent text-white px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:opacity-95 cursor-pointer"
                          >
                            <Youtube className="w-4 h-4" /> Watch Official Trailer
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={onClose}
                          className="bg-white/10 hover:bg-white/15 text-white px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                        >
                          Back to Browse
                        </button>
                      </div>
                    </div>
                  )
                ) : fallbackLayer === 'primary' ? (
                  <div className="absolute inset-0">
                    <iframe
                      key={`${activeSource}-${item.id}-${seasonNum}-${episodeNum}-${iframeReloadNonce}-${popupShield ? 'shield' : 'std'}`}
                      src={finalEmbedUrl}
                      allowFullScreen
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      sandbox={
                        popupShield
                          ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
                          : undefined
                      }
                      referrerPolicy="origin"
                      title={`${title} Video Player`}
                      onLoad={() => {
                        setIframeLoaded(true);
                        setShowSlowHint(false);
                      }}
                      className="absolute top-0 left-0 w-full h-full border-none"
                    />
                    {!iframeLoaded && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 pointer-events-none gap-3 px-4 text-center overflow-hidden">
                        {(activeEpisode?.still_path || item.backdrop_path || item.poster_path) && (
                          <img
                            src={
                              getTmdbImageUrl(
                                activeEpisode?.still_path || item.backdrop_path || item.poster_path,
                                'w780'
                              ) || undefined
                            }
                            alt=""
                            aria-hidden="true"
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover opacity-35"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/55 to-black/75" />
                        <Loader2 className="w-8 h-8 text-accent animate-spin relative z-10" />
                        <span className="text-xs sm:text-sm text-text-secondary font-medium relative z-10">
                          Connecting to{' '}
                          {currentServers.find((s) => s.id === activeSource)?.label || 'Server'}...
                        </span>
                        {showSlowHint && (
                          <div className="pointer-events-auto relative z-10 flex flex-wrap items-center justify-center gap-2 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                const next = getNextServer();
                                setInitialSeekTime(currentTimeRef.current);
                                setActiveSource(next.id);
                                setFallbackLayer('primary');
                              }}
                              className="bg-surface-elevated border border-white/15 hover:border-accent text-white px-4 min-h-[40px] rounded-full text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Switch to {getNextServer().label} ({getNextServer().badge})
                            </button>
                            {trailerKey && (
                              <button
                                type="button"
                                onClick={() => setFallbackLayer('trailer')}
                                className="bg-accent/90 hover:bg-accent text-white px-4 min-h-[40px] rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Youtube className="w-3.5 h-3.5" />
                                <span>Watch Trailer</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* TV End-of-Episode Auto-Advance Prompt */}
                    {autoNextCountdown !== null && nextEpisodeTarget && (
                      <div className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 z-20 w-[calc(100%-1.5rem)] sm:w-[320px] rounded-2xl bg-[#0c1420]/95 backdrop-blur-md border border-white/15 p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.85)] animate-slideDown">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-accent uppercase tracking-wider tabular-nums">
                              Up Next · Starting in {autoNextCountdown}s
                            </div>
                            <div className="font-display text-sm font-bold text-white truncate mt-0.5">
                              S{nextEpisodeTarget.season} · E{nextEpisodeTarget.episode} —{' '}
                              {nextEpisodeTarget.title}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label="Cancel auto-advance"
                            onClick={() => setAutoNextCountdown(null)}
                            className="text-text-secondary hover:text-white p-1 rounded cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden mb-3">
                          <div
                            className="h-full w-full bg-accent origin-left transition-transform duration-1000 ease-linear"
                            style={{
                              transform: `scaleX(${Math.max(0, Math.min(1, autoNextCountdown / 10))})`,
                            }}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              advanceToEpisode(
                                nextEpisodeTarget.season,
                                nextEpisodeTarget.episode,
                                nextEpisodeTarget.isNextSeason
                              )
                            }
                            className="flex-1 min-h-[38px] rounded-full bg-accent text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-95 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" /> Play Now
                          </button>
                          <button
                            type="button"
                            onClick={() => setAutoNextCountdown(null)}
                            className="px-4 min-h-[38px] rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : fallbackLayer === 'official' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-modal-bg">
                    <AlertCircle className="w-9 h-9 text-accent mb-2.5" />
                    <h3 className="font-display text-base sm:text-lg font-bold mb-1.5">
                      Media Unavailable on Primary Source
                    </h3>
                    <p className="text-text-secondary text-xs sm:text-sm mb-4 max-w-md">
                      Try another server below or watch on an official platform.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2.5">
                      {jikanStreaming.map((s: any, idx: number) => (
                        <a
                          key={idx}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-accent text-white px-4 min-h-[40px] rounded-full text-xs sm:text-sm font-bold flex items-center gap-2 hover:opacity-95"
                        >
                          Watch on {s.name} <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ))}
                    </div>
                    {trailerKey && (
                      <button
                        type="button"
                        className="mt-4 text-text-secondary hover:text-white text-xs sm:text-sm underline cursor-pointer min-h-[36px]"
                        onClick={() => setFallbackLayer('trailer')}
                      >
                        Watch Trailer Instead
                      </button>
                    )}
                  </div>
                ) : fallbackLayer === 'trailer' ? (
                  <div className="absolute inset-0 flex flex-col bg-modal-bg">
                    <div className="flex-1 relative">
                      <iframe
                        src={
                          trailerKey
                            ? `https://www.youtube.com/embed/${trailerKey}?rel=0&modestbranding=1`
                            : jikan.getTrailerUrl(jikanAnime) || undefined
                        }
                        allowFullScreen
                        title={`${title} Trailer`}
                        className="absolute inset-0 w-full h-full border-none"
                      />
                    </div>
                    <div className="bg-accent/10 border-t border-accent/20 p-2 flex items-center justify-center gap-3">
                      <Youtube className="w-4 h-4 text-accent" />
                      <span className="text-xs font-medium text-white">Showing trailer.</span>
                      <button
                        type="button"
                        className="bg-white/10 hover:bg-white/20 px-3 py-1 rounded text-xs font-bold cursor-pointer"
                        onClick={() => setFallbackLayer('primary')}
                      >
                        Retry Servers
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-modal-bg">
                    <AlertCircle className="w-10 h-10 text-red-500 mb-2.5" />
                    <h3 className="font-display text-lg sm:text-xl font-bold mb-1.5">
                      Source Unavailable
                    </h3>
                    <p className="text-text-secondary text-xs sm:text-sm mb-5 max-w-md">
                      Switch to Server 2, 3, or 4 below, or retry the primary source.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        className="bg-accent hover:opacity-95 text-white px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                        onClick={() => {
                          const next = getNextServer();
                          setActiveSource(next.id);
                          setFallbackLayer('primary');
                        }}
                      >
                        <Server className="w-4 h-4" /> Try {getNextServer().label}
                      </button>
                      {trailerKey && (
                        <button
                          type="button"
                          className="bg-white/10 hover:bg-white/15 text-white px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                          onClick={() => setFallbackLayer('trailer')}
                        >
                          <Youtube className="w-4 h-4" /> Watch Trailer
                        </button>
                      )}
                      <button
                        type="button"
                        className="bg-white/10 hover:bg-white/15 text-white px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                        onClick={() => setFallbackLayer('primary')}
                      >
                        <RefreshCw className="w-4 h-4" /> Retry
                      </button>
                    </div>
                  </div>
                )}

                {/* Top-Edge Translucent In-Player HUD (Server + Unified Settings Menu + Next Ep) */}
                {!isBlockedFromPlayback && (
                  <div
                    ref={playerHudRef}
                    className="absolute top-0 left-0 right-0 z-30 px-2.5 sm:px-4 pt-2 sm:pt-3 pb-7 bg-gradient-to-b from-black/75 via-black/25 to-transparent flex items-start justify-between gap-2 pointer-events-none"
                  >
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 pt-0.5">
                      <button
                        type="button"
                        aria-label="Back"
                        title="Back"
                        className="pointer-events-auto min-h-[30px] min-w-[30px] p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-colors backdrop-blur-md border border-white/10"
                        onClick={onClose}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>

                      {hasLiveTelemetry && syncedTimestamp > 5 ? (
                        <span className="hidden md:inline text-[11px] font-medium text-white/80 tabular-nums drop-shadow whitespace-nowrap">
                          Synced · {formatClock(syncedTimestamp)}
                          {syncedDuration > 30 ? ` / ${formatClock(syncedDuration)}` : ''}
                        </span>
                      ) : initialSeekTime > 10 ? (
                        <span className="hidden md:inline text-[11px] font-medium text-white/80 tabular-nums drop-shadow whitespace-nowrap">
                          Resumed {formatClock(initialSeekTime)}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 ml-auto pointer-events-auto relative">
                      {mediaType === 'tv' && nextEpisodeTarget && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePlayerMenu('none');
                            advanceToEpisode(
                              nextEpisodeTarget.season,
                              nextEpisodeTarget.episode,
                              nextEpisodeTarget.isNextSeason
                            );
                          }}
                          title={`Next: S${nextEpisodeTarget.season}·E${nextEpisodeTarget.episode}`}
                          className="min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-full bg-accent/85 hover:bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <SkipForward className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">Next Ep</span>
                          <span className="sm:hidden">Next</span>
                        </button>
                      )}

                      {/* Compact Translucent Server Button */}
                      <div className="relative">
                        <button
                          type="button"
                          aria-label="Select stream server"
                          aria-haspopup="listbox"
                          aria-expanded={activePlayerMenu === 'server'}
                          onClick={() =>
                            setActivePlayerMenu((m) => (m === 'server' ? 'none' : 'server'))
                          }
                          className={`min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            activePlayerMenu === 'server'
                              ? 'border-accent'
                              : 'border-white/15 hover:border-white/35'
                          }`}
                        >
                          <Server className="w-3.5 h-3.5 text-accent shrink-0" />
                          <span>
                            {currentServers.find((s) => s.id === activeSource)?.label || 'Server 1'}
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-white/75 transition-transform duration-150 ${
                              activePlayerMenu === 'server' ? 'rotate-180 text-accent' : ''
                            }`}
                          />
                        </button>

                        {activePlayerMenu === 'server' && (
                          <div
                            role="listbox"
                            aria-label="Select stream server"
                            className="absolute right-0 top-full mt-1.5 w-[220px] max-h-[65vh] overflow-y-auto bg-[#0c1420]/95 backdrop-blur-md border border-white/15 rounded-xl p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.85)] z-40 animate-slideDown"
                          >
                            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary border-b border-white/[0.06] mb-1 flex items-center justify-between">
                              <span>{isAnimation ? 'Anime Servers' : 'Stream Servers'}</span>
                              {isAnimation && (
                                <span className="text-[9px] text-accent font-semibold tracking-normal lowercase">sub/dub</span>
                              )}
                            </div>
                            <div className="flex flex-col gap-0.5">
                              {currentServers.map((src) => {
                                const isSelected = src.id === activeSource;
                                return (
                                  <button
                                    key={src.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                      setInitialSeekTime(currentTimeRef.current);
                                      setActiveSource(src.id);
                                      setFallbackLayer('primary');
                                      setActivePlayerMenu('none');
                                    }}
                                    className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-accent/15 text-white font-semibold'
                                        : 'text-text-secondary hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                          isSelected
                                            ? 'bg-accent text-white'
                                            : 'bg-white/[0.06] text-transparent'
                                        }`}
                                      >
                                        <Check className="w-2.5 h-2.5" />
                                      </span>
                                      <span className="truncate">{src.label}</span>
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                        isSelected
                                          ? 'bg-accent/25 text-accent'
                                          : 'bg-white/[0.06] text-text-secondary'
                                      }`}
                                    >
                                      {src.badge}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* YouTube-Style Settings Menu (Quality Mode, Popup Shield, Fallback) */}
                      <div className="relative">
                        <button
                          type="button"
                          aria-label="Player settings"
                          aria-haspopup="menu"
                          aria-expanded={activePlayerMenu === 'settings'}
                          onClick={() =>
                            setActivePlayerMenu((m) => (m === 'settings' ? 'none' : 'settings'))
                          }
                          className={`min-w-[34px] min-h-[34px] sm:min-w-[36px] sm:min-h-[36px] rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                            activePlayerMenu === 'settings'
                              ? 'border-accent text-accent'
                              : 'border-white/15 hover:border-white/35 text-white'
                          }`}
                        >
                          <Settings
                            className={`w-4 h-4 transition-transform duration-200 ${
                              activePlayerMenu === 'settings' ? 'rotate-45' : ''
                            }`}
                          />
                        </button>

                        {activePlayerMenu === 'settings' && (
                          <div
                            role="menu"
                            aria-label="Player settings"
                            className="absolute right-0 top-full mt-1.5 w-[256px] sm:w-[276px] max-h-[68vh] overflow-y-auto bg-[#0c1420]/95 backdrop-blur-md border border-white/15 rounded-xl p-2 shadow-[0_18px_44px_rgba(0,0,0,0.85)] z-40 animate-slideDown"
                          >
                            {/* Quality Mode Section */}
                            <div className="px-2 pt-1 pb-2.5 border-b border-white/[0.08]">
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                                  Quality Mode
                                </span>
                                <span className="text-[11px] text-text-secondary">
                                  {getQualityPresetLabel(quality)}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/40 border border-white/[0.06]">
                                {QUALITY_PRESET_OPTIONS.map((opt) => {
                                  const isSelected = quality === opt.value;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => {
                                        const preset = normalizeQualityPreset(opt.value);
                                        setQuality(preset);
                                        try {
                                          localStorage.setItem('preferred_quality', preset);
                                        } catch {
                                          // Ignore storage errors
                                        }
                                        onNotify?.(
                                          `Quality mode set to ${getQualityPresetLabel(preset)}`,
                                          'info'
                                        );
                                      }}
                                      className={`min-h-[32px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-accent text-white shadow-sm'
                                          : 'text-text-secondary hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="mt-1.5 text-[10px] leading-snug text-text-secondary">
                                Exact stream bitrate adjusts inside the player gear.
                              </p>
                            </div>

                            {/* Popup Shield Section */}
                            <div className="px-2 py-2.5 border-b border-white/[0.08]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                                  <Shield className="w-3.5 h-3.5 text-accent" />
                                  Popup Shield
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={popupShield}
                                  aria-label="Toggle Popup Shield"
                                  onClick={() => {
                                    const next = !popupShield;
                                    setPopupShield(next);
                                    try {
                                      localStorage.setItem('popup_shield', String(next));
                                    } catch {
                                      // Ignore storage errors
                                    }
                                    setIframeReloadNonce((n) => n + 1);
                                    onNotify?.(
                                      next ? 'Popup Shield enabled' : 'Popup Shield disabled',
                                      next ? 'success' : 'info'
                                    );
                                  }}
                                  className={`min-h-[28px] px-2.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    popupShield
                                      ? 'bg-accent text-white shadow-sm'
                                      : 'bg-white/10 hover:bg-white/15 text-text-secondary'
                                  }`}
                                >
                                  <span>{popupShield ? 'On' : 'Off'}</span>
                                </button>
                              </div>
                              <p className="mt-1.5 text-[10px] leading-snug text-text-secondary">
                                Blocks new-tab popups. Turn off if a mirror fails to load.
                              </p>
                            </div>

                            {/* Fallback Source Row */}
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isReporting}
                              onClick={() => {
                                setActivePlayerMenu('none');
                                handleReportBroken();
                              }}
                              className="w-full min-h-[44px] px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-xs text-white hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <span className="flex items-center gap-2 font-medium">
                                {isReporting ? (
                                  <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />
                                ) : (
                                  <AlertCircle className="w-4 h-4 text-accent shrink-0" />
                                )}
                                <span>{isReporting ? 'Switching...' : 'Fallback Source'}</span>
                              </span>
                              <span className="text-[11px] text-text-secondary">Try alt</span>
                            </button>

                            {(hasLiveTelemetry && syncedTimestamp > 5) || initialSeekTime > 10 ? (
                              <div className="px-2.5 pt-2 pb-1 mt-1 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-text-secondary tabular-nums">
                                <span>{hasLiveTelemetry ? 'Synced Progress' : 'Resumed At'}</span>
                                <span className="text-white font-semibold">
                                  {hasLiveTelemetry && syncedTimestamp > 5
                                    ? `${formatClock(syncedTimestamp)}${
                                        syncedDuration > 30 ? ` / ${formatClock(syncedDuration)}` : ''
                                      }`
                                    : formatClock(initialSeekTime)}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Info Section */}
            <div className="p-4 sm:p-6 md:px-8">
              {isRecentTheatrical && fallbackLayer === 'primary' && !isBlockedFromPlayback && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 mb-4 border-b border-white/[0.08] text-xs">
                  <div className="text-text-secondary leading-snug">
                    <span className="text-white/90 font-medium">Recent theatrical release</span>
                    {releaseInfo.formattedDate && (
                      <>
                        <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
                        <span className="tabular-nums">{releaseInfo.formattedDate}</span>
                      </>
                    )}
                    <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
                    <span>Digital streams may still be indexing</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = getNextServer();
                        setInitialSeekTime(currentTimeRef.current);
                        setActiveSource(next.id);
                        setFallbackLayer('primary');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/10 text-white font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>Try {getNextServer().label}</span>
                    </button>
                    {trailerKey && (
                      <button
                        type="button"
                        onClick={() => setFallbackLayer('trailer')}
                        className="min-h-[36px] px-3 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Youtube className="w-3.5 h-3.5 shrink-0" />
                        <span>Watch Trailer</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Streamlined Stats & Quick Actions in a single, non-wrapping row */}
              <div className="flex items-center justify-between gap-1.5 sm:gap-4 pb-3.5 mb-5 border-b border-white/10 overflow-x-auto no-scrollbar">
                {/* Stats (Views, Rating & Comments - Vertically Stacked to save space) */}
                <div className="flex items-center gap-2 sm:gap-3.5 shrink-0 tabular-nums">
                  {/* Stacked Views */}
                  <div className="flex flex-col items-center justify-center text-center">
                    <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1">
                      <PlayCircle className="w-3.5 h-3.5 text-text-secondary shrink-0" />
                      <span>{stableViews}M</span>
                    </span>
                    <span className="text-[10px] text-text-secondary leading-tight -mt-0.5">views</span>
                  </div>

                  <div className="w-px h-5 bg-white/10 shrink-0" />

                  {/* Stacked Rating */}
                  <div className="flex flex-col items-center justify-center text-center">
                    <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-[#ffb400] fill-current shrink-0" />
                      <span>{item.vote_average?.toFixed(1) || 'N/A'}</span>
                    </span>
                    <span className="text-[10px] text-text-secondary leading-tight -mt-0.5">/ 10</span>
                  </div>

                  <div className="w-px h-5 bg-white/10 shrink-0" />

                  {/* Stacked Comments (TikTok-style trigger: Icon on top, count below) */}
                  <button
                    type="button"
                    aria-label={`View ${comments.length} comments`}
                    className="flex flex-col items-center justify-center text-center cursor-pointer hover:opacity-85 transition-opacity shrink-0 px-0.5"
                    onClick={() => setShowCommentsSheet(true)}
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-accent shrink-0 mb-0.5" />
                    <span className="text-[11px] sm:text-xs font-bold text-white tabular-nums leading-none">
                      {comments.length}
                    </span>
                  </button>
                </div>

                {/* Quick Actions (Unified Like/Dislike Pill & Watchlist Button) */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                  {/* Unified Like / Dislike Segmented Pill */}
                  <div className="inline-flex items-center border border-white/15 bg-white/[0.04] rounded-full min-h-[36px] p-0.5">
                    {/* Like button on the left */}
                    <button
                      type="button"
                      aria-label="Like"
                      className={`min-h-[32px] px-2.5 sm:px-3 rounded-full cursor-pointer flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors tabular-nums ${
                        userLiked
                          ? 'bg-accent text-white shadow-sm'
                          : 'text-white hover:bg-white/10'
                      }`}
                      onClick={handleLike}
                    >
                      <ThumbsUp className={`w-3.5 h-3.5 ${userLiked ? 'fill-current' : ''}`} />
                      <span>{likeCount}</span>
                    </button>

                    {/* Hairline Divider */}
                    <div className="w-px h-3.5 bg-white/15 shrink-0 mx-0.5" />

                    {/* Dislike button on the right */}
                    <button
                      type="button"
                      aria-label="Dislike"
                      className={`min-h-[32px] px-2 sm:px-2.5 rounded-full cursor-pointer flex items-center justify-center text-xs sm:text-sm transition-colors ${
                        userDisliked
                          ? 'bg-white/20 text-white'
                          : 'text-white hover:bg-white/10'
                      }`}
                      onClick={handleDislike}
                    >
                      <ThumbsDown className={`w-3.5 h-3.5 ${userDisliked ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {/* Watchlist Button */}
                  <button
                    type="button"
                    className={`border px-2.5 sm:px-3.5 min-h-[36px] rounded-full cursor-pointer flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      inWatchlist
                        ? 'bg-accent border-accent text-white'
                        : 'bg-transparent border-white/15 text-white hover:border-accent'
                    }`}
                    onClick={handleWatchlist}
                  >
                    {inWatchlist ? <Check className="w-3.5 h-3.5 text-white" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>Watchlist</span>
                  </button>
                </div>
              </div>

              {/* Collapsible Description / Synopsis */}
              {!isSynopsisExpanded ? (
                <div
                  className="bg-surface border border-white/[0.06] p-3 sm:p-3.5 rounded-xl mb-5 cursor-pointer hover:border-white/15 transition-colors"
                  onClick={() => setIsSynopsisExpanded(true)}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-text-secondary shrink-0">
                        Synopsis
                      </span>
                      <p className="text-xs text-text-secondary truncate font-normal min-w-0">
                        {item.overview || 'No description available.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Expand synopsis"
                      className="text-accent hover:text-white transition-colors p-1 -mr-1 shrink-0 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSynopsisExpanded(true);
                      }}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-surface border border-white/[0.06] p-4 sm:p-5 rounded-xl mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                      Synopsis
                    </h4>
                    <button
                      type="button"
                      aria-label="Collapse synopsis"
                      className="text-accent hover:text-white transition-colors p-1 -mr-1 shrink-0 cursor-pointer"
                      onClick={() => setIsSynopsisExpanded(false)}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-text-secondary text-sm leading-relaxed">
                    {item.overview || 'No description available.'}
                  </p>

                  {jikanStreaming.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-white/10">
                      <h5 className="text-xs font-bold mb-2.5 text-text-secondary uppercase tracking-wider">
                        Official Streaming Alternatives
                      </h5>
                      <div className="flex flex-wrap gap-2">
                        {jikanStreaming.map((s: any, idx: number) => (
                          <a
                            key={idx}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-surface-elevated border border-white/10 px-3 min-h-[36px] rounded-lg text-xs font-medium text-white/85 hover:border-accent hover:text-white transition-colors flex items-center gap-1.5"
                          >
                            {s.name} <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TV Episodes */}
              {mediaType === 'tv' && (
                <div className="mb-7 border-b border-white/10 pb-7">
                  <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                    <h3 className="font-display text-lg font-bold flex items-center gap-2">
                      <List className="w-5 h-5 text-accent" /> Episodes
                    </h3>
                    {seasons.length > 0 && (
                      <StylizedSelect
                        ariaLabel="Select season"
                        menuTitle="Select Season"
                        size="md"
                        minMenuWidth="min-w-[200px]"
                        value={String(seasonNum)}
                        options={seasons.map((s: any) => ({
                          value: String(s.season_number),
                          label: `Season ${s.season_number}`,
                          badge: s.episode_count ? `${s.episode_count} eps` : undefined,
                        }))}
                        onChange={(val) => {
                          const nextSeason = parseInt(val, 10);
                          advanceToEpisode(nextSeason, 1, true);
                        }}
                      />
                    )}
                  </div>

                  {loadingEpisodes ? (
                    <div className="text-center p-10 text-text-secondary">
                      <Loader2 className="w-7 h-7 animate-spin mx-auto mb-3 text-accent" />
                      <p className="text-sm">Loading episodes...</p>
                    </div>
                  ) : episodes.length === 0 && jikanEpisodes.length === 0 ? (
                    <div className="text-center p-8 text-text-secondary text-sm">
                      No episodes available for this season.
                    </div>
                  ) : (
                    <div className="flex flex-col md:grid md:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
                      {episodes.length > 0
                        ? episodes.map((ep: any) => {
                            const isActive = ep.episode_number === episodeNum;
                            const isEpUnreleased = isFutureDate(ep.air_date);
                            const epAirFormatted = formatReleaseDate(ep.air_date);
                            const progressData =
                              watchProgress[`s${seasonNum}e${ep.episode_number}`];
                            const progressPercent = progressData
                              ? Math.min(
                                  100,
                                  (progressData.timestamp / (progressData.duration || 2400)) * 100
                                )
                              : 0;
                            const isWatched = progressPercent > 95;

                            return (
                              <button
                                key={ep.id}
                                type="button"
                                className={`bg-surface border rounded-xl overflow-hidden cursor-pointer transition-colors duration-150 hover:border-accent flex flex-row md:flex-col min-h-[88px] md:h-auto text-left ${
                                  isActive ? 'border-accent bg-accent/10' : 'border-white/10'
                                } ${isWatched ? 'opacity-65' : ''}`}
                                onClick={() => {
                                  advanceToEpisode(seasonNum, ep.episode_number, false);
                                }}
                              >
                                <div className="w-[120px] md:w-full h-full md:h-[145px] relative shrink-0 bg-surface-elevated">
                                  <MediaPoster
                                    src={getTmdbImageUrl(ep.still_path, 'w342')}
                                    alt={ep.name || `Episode ${ep.episode_number}`}
                                    mediaType="tv"
                                  />
                                  {progressPercent > 0 && !isEpUnreleased && (
                                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                                      <div
                                        className="h-full bg-accent"
                                        style={{ width: `${progressPercent}%` }}
                                      />
                                    </div>
                                  )}
                                  {isActive && (
                                    <div className="absolute inset-0 bg-accent/30 flex items-center justify-center">
                                      {isEpUnreleased ? (
                                        <Clock className="w-6 h-6 text-white" />
                                      ) : (
                                        <PlayCircle className="w-6 h-6 text-white" />
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="p-2.5 md:p-3.5 flex-1 min-w-0 flex flex-col justify-center md:justify-start">
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-text-secondary text-xs font-semibold tabular-nums truncate">
                                      E{ep.episode_number}
                                      {isEpUnreleased
                                        ? epAirFormatted
                                          ? ` · ${epAirFormatted}`
                                          : ' · Upcoming'
                                        : ep.runtime
                                        ? ` · ${ep.runtime}m`
                                        : ''}
                                    </span>
                                    {isEpUnreleased ? (
                                      <span className="text-accent text-[11px] font-bold shrink-0">
                                        Upcoming
                                      </span>
                                    ) : isActive ? (
                                      <span className="text-accent text-[11px] font-bold shrink-0">
                                        Playing
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="text-sm font-semibold mb-1 line-clamp-1 text-text-primary">
                                    {ep.name || `Episode ${ep.episode_number}`}
                                  </div>
                                  <div className="text-xs text-text-secondary line-clamp-2">
                                    {ep.overview || 'No description available.'}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        : jikanEpisodes.map((ep: any) => {
                            const epNum = ep.mal_id;
                            const isActive = epNum === episodeNum;

                            return (
                              <button
                                key={ep.mal_id}
                                type="button"
                                className={`bg-surface border rounded-xl overflow-hidden cursor-pointer transition-colors duration-150 hover:border-accent flex flex-row md:flex-col min-h-[88px] md:h-auto text-left ${
                                  isActive ? 'border-accent bg-accent/10' : 'border-white/10'
                                }`}
                                onClick={() => {
                                  advanceToEpisode(seasonNum, epNum, false);
                                }}
                              >
                                <div className="w-[120px] md:w-full h-full md:h-[145px] relative shrink-0 bg-surface-elevated flex items-center justify-center">
                                  <Tv className="w-7 h-7 text-white/25" />
                                  {isActive && (
                                    <div className="absolute inset-0 bg-accent/30 flex items-center justify-center">
                                      <PlayCircle className="w-6 h-6 text-white" />
                                    </div>
                                  )}
                                </div>
                                <div className="p-2.5 md:p-3.5 flex-1 min-w-0 flex flex-col justify-center md:justify-start">
                                  <div className="text-text-secondary text-xs font-semibold tabular-nums mb-1">
                                    Episode {epNum}
                                  </div>
                                  <div className="text-sm font-semibold line-clamp-2 text-text-primary">
                                    {ep.title || `Episode ${epNum}`}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                    </div>
                  )}
                </div>
              )}

              {/* (Inline comments removed to save space; accessible via toolbar TikTok-style bottom sheet) */}

              {/* Mobile Inline Up Next Accordion (avoids nested scroll fighting on mobile) */}
              {recommendations.length > 0 && (
                <div className="lg:hidden border-t border-white/10 pt-5 mt-2">
                  <button
                    type="button"
                    className="w-full min-h-[44px] flex items-center justify-between text-base font-bold text-white cursor-pointer"
                    onClick={() => setIsSidebarMinimized(!isSidebarMinimized)}
                  >
                    <span className="flex items-center gap-2 font-display">
                      <PlayCircle className="w-5 h-5 text-accent" /> Up Next
                    </span>
                    <span className="text-accent">
                      {isSidebarMinimized ? (
                        <ChevronDown className="w-5 h-5" />
                      ) : (
                        <ChevronUp className="w-5 h-5" />
                      )}
                    </span>
                  </button>

                  {!isSidebarMinimized && (
                    <div className="mt-3 space-y-2.5">
                      {recommendations.map((rec) => {
                        const recTitle = rec.title || rec.name;
                        const backdrop = getTmdbImageUrl(rec.backdrop_path || rec.poster_path, 'w342');
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            className="w-full flex gap-3 cursor-pointer p-2 rounded-xl bg-surface border border-white/[0.06] text-left"
                            onClick={() => {
                              onClose();
                              onOpenDetail(rec.id, mediaType);
                            }}
                          >
                            <div className="w-[120px] h-[68px] rounded-lg overflow-hidden shrink-0 bg-surface-elevated">
                              <MediaPoster src={backdrop} alt={recTitle} mediaType={mediaType} />
                            </div>
                            <div className="flex-1 flex flex-col justify-center min-w-0">
                              <div className="text-sm font-semibold mb-1 line-clamp-2 text-text-primary">
                                {recTitle}
                              </div>
                              <div className="text-text-secondary text-xs flex items-center gap-1.5 tabular-nums">
                                <Star className="w-3 h-3 text-[#ffb400] fill-current shrink-0" />
                                <span>{rec.vote_average?.toFixed(1) || 'N/A'}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {rec.release_date?.slice(0, 4) ||
                                    rec.first_air_date?.slice(0, 4) ||
                                    'N/A'}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Sidebar (collapses in Theater Mode) */}
          <div
            className={`hidden ${
              isTheaterMode ? '' : 'lg:flex'
            } w-[360px] bg-surface border-l border-white/10 flex-col shrink-0`}
          >
            <div className="p-5 text-base font-bold flex items-center gap-2 shrink-0">
              <PlayCircle className="w-5 h-5 text-accent" />
              <span className="font-display">Up Next</span>
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-5">
              {recommendations.map((rec) => {
                const recTitle = rec.title || rec.name;
                const backdrop = getTmdbImageUrl(rec.backdrop_path || rec.poster_path, 'w342');
                return (
                  <button
                    key={rec.id}
                    type="button"
                    className="w-full flex gap-3 mb-3 cursor-pointer p-2 rounded-lg transition-colors hover:bg-white/[0.05] text-left"
                    onClick={() => {
                      onClose();
                      onOpenDetail(rec.id, mediaType);
                    }}
                  >
                    <div className="w-[136px] h-[78px] rounded-lg overflow-hidden shrink-0 bg-surface-elevated">
                      <MediaPoster src={backdrop} alt={recTitle} mediaType={mediaType} />
                    </div>
                    <div className="flex-1 flex flex-col justify-center min-w-0">
                      <div className="text-sm font-semibold mb-1 line-clamp-2 text-text-primary">
                        {recTitle}
                      </div>
                      <div className="text-text-secondary text-xs flex items-center gap-1.5 tabular-nums">
                        <Star className="w-3 h-3 text-[#ffb400] fill-current shrink-0" />
                        <span>{rec.vote_average?.toFixed(1) || 'N/A'}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {rec.release_date?.slice(0, 4) || rec.first_air_date?.slice(0, 4) || 'N/A'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* TikTok-Style Comments Bottom Sheet */}
        {showCommentsSheet && (
          <div className="fixed inset-0 z-[10010] flex flex-col justify-end">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/65 backdrop-blur-sm animate-fadeIn"
              onClick={() => setShowCommentsSheet(false)}
            />

            {/* Bottom Sheet Container */}
            <div className="relative w-full max-w-2xl mx-auto h-[80vh] sm:h-[580px] bg-modal-bg border-t border-white/15 rounded-t-3xl flex flex-col shadow-2xl z-10 animate-slideUp overflow-hidden">
              {/* Drag Handle & Header */}
              <div className="px-5 pt-3 pb-3 border-b border-white/10 shrink-0">
                <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-3" />
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-white flex items-center gap-2 tabular-nums">
                    <MessageSquare className="w-4 h-4 text-accent" />
                    <span>{comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}</span>
                  </h3>
                  <button
                    type="button"
                    aria-label="Close comments"
                    className="p-1.5 -mr-1.5 rounded-full text-text-secondary hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    onClick={() => setShowCommentsSheet(false)}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Comment Feed */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {comments.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 text-text-secondary">
                    <MessageSquare className="w-10 h-10 text-white/20 mb-2 stroke-[1.5]" />
                    <p className="text-sm font-medium text-white mb-1">No comments yet</p>
                    <p className="text-xs">Be the first to share your thoughts!</p>
                  </div>
                ) : (
                  comments.map((comment) => (
                    <div key={comment.id} className="flex gap-3 text-left">
                      {comment.photoURL ? (
                        <img
                          src={comment.photoURL}
                          alt={comment.nickname}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-surface-elevated flex items-center justify-center font-bold text-xs text-white shrink-0">
                          {comment.nickname?.charAt(0).toUpperCase() || 'U'}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2 mb-0.5">
                          <span className="text-xs font-semibold text-white truncate">
                            {comment.nickname}
                          </span>
                          <span className="text-text-secondary font-normal text-[11px] shrink-0">
                            {getTimeAgo(comment.timestamp?.toDate?.() || new Date())}
                          </span>
                        </div>
                        <p className="text-text-secondary text-xs sm:text-sm leading-relaxed mb-1.5 break-words">
                          {comment.text}
                        </p>
                        <button
                          type="button"
                          className="text-text-secondary cursor-pointer inline-flex items-center gap-1.5 text-xs hover:text-white tabular-nums min-h-[28px]"
                          onClick={() => handleLikeComment(comment.id)}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span>{comment.likes || 0}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Pinned Bottom Input / Sign In Prompt */}
              <div className="p-3 sm:p-4 bg-surface border-t border-white/10 shrink-0">
                {isSignedIn ? (
                  <div className="flex items-center gap-3">
                    {userData?.photoURL ? (
                      <img
                        src={userData.photoURL}
                        alt="Avatar"
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center font-bold text-xs text-white shrink-0">
                        {userInitial}
                      </div>
                    )}
                    <div className="flex-1 relative flex items-center">
                      <input
                        type="text"
                        placeholder="Add a comment..."
                        className="w-full bg-surface-elevated border border-white/15 rounded-full pl-3.5 pr-10 py-2 text-xs sm:text-sm text-white placeholder:text-text-secondary outline-none focus:border-accent transition-colors"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && commentText.trim()) {
                            handlePostComment();
                          }
                        }}
                      />
                      {commentText.trim().length > 0 && (
                        <button
                          type="button"
                          aria-label="Send comment"
                          className="absolute right-1.5 p-1.5 rounded-full bg-accent text-white hover:opacity-90 cursor-pointer transition-opacity"
                          onClick={handlePostComment}
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-text-secondary">
                      <Lock className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>Sign in to join the conversation</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onShowRestricted('Sign in to view and post comments.')}
                      className="px-4 min-h-[36px] rounded-full bg-accent text-white text-xs font-bold cursor-pointer hover:opacity-95 whitespace-nowrap shrink-0"
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
