import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Expand,
  ThumbsUp,
  ThumbsDown,
  Share2,
  Plus,
  Check,
  List,
  PlayCircle,
  Loader2,
  Calendar,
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
} from 'lucide-react';
import {
  tmdb,
  getTmdbImageUrl,
  getReleaseStatus,
  isFutureDate,
  formatReleaseDate,
  getYoutubeTrailerKey,
} from '../lib/tmdb';
import { jikan } from '../lib/jikan';
import { auth, db } from '../lib/firebase';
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
} from 'firebase/firestore';
import { MediaPoster } from './MediaPoster';
import { StylizedSelect } from './StylizedSelect';
import { upsertWatchHistory, buildShareUrl } from '../lib/watchHistory';

export function PlayerModal({
  isOpen,
  user,
  onClose,
  item,
  mediaType,
  initialSeason = 1,
  initialEpisode = 1,
  onOpenDetail,
  onShowRestricted,
  onShowConfirm,
  onNotify,
}: any) {
  const [seasonNum, setSeasonNum] = useState(initialSeason);
  const [episodeNum, setEpisodeNum] = useState(initialEpisode);
  const [seasons, setSeasons] = useState<any[]>([]);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [jikanEpisodes, setJikanEpisodes] = useState<any[]>([]);
  const [jikanStreaming, setJikanStreaming] = useState<any[]>([]);
  const [jikanAnime, setJikanAnime] = useState<any>(null);
  const [malId, setMalId] = useState<number | null>(item?.mal_id || null);
  const [fallbackLayer, setFallbackLayer] = useState<'primary' | 'official' | 'trailer' | 'error'>('primary');
  const [activeSource, setActiveSource] = useState('vidlink.pro');
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [showSlowHint, setShowSlowHint] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(() => window.innerWidth < 1024);
  const [userLiked, setUserLiked] = useState(false);
  const [userDisliked, setUserDisliked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [userData, setUserData] = useState<any>(null);
  const [watchProgress, setWatchProgress] = useState<Record<string, any>>({});
  const [initialSeekTime, setInitialSeekTime] = useState(0);
  const [stableViews] = useState(() => (Math.random() * 4 + 0.8).toFixed(1));
  const [quality, setQuality] = useState(() => {
    try {
      return localStorage.getItem('preferred_quality') || '1080';
    } catch {
      return '1080';
    }
  });

  const currentTimeRef = useRef(0);
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);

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
    setUserLiked(false);
    setUserDisliked(false);
    setInWatchlist(false);
    setInitialSeekTime(0);
    currentTimeRef.current = 0;
  }, [item?.id, mediaType, initialSeason, initialEpisode]);

  const releaseInfo = getReleaseStatus(item || jikanAnime);
  const trailerKey = getYoutubeTrailerKey(item, jikanAnime);
  const activeEpisode =
    mediaType === 'tv' ? episodes.find((ep: any) => ep.episode_number === episodeNum) : null;
  const isUnreleasedEpisode =
    mediaType === 'tv' &&
    (isFutureDate(activeEpisode?.air_date) || isFutureDate(activeEpisode?.aired));
  const isBlockedFromPlayback = releaseInfo.isUnreleased || isUnreleasedEpisode;

  useEffect(() => {
    if (!isOpen || !item || isBlockedFromPlayback || fallbackLayer !== 'primary') {
      setIframeLoaded(false);
      setShowSlowHint(false);
      return;
    }
    setIframeLoaded(false);
    setShowSlowHint(false);
    const slowTimer = setTimeout(() => {
      setShowSlowHint(true);
    }, 6000);
    return () => clearTimeout(slowTimer);
  }, [isOpen, item?.id, activeSource, seasonNum, episodeNum, fallbackLayer, isBlockedFromPlayback]);

  useEffect(() => {
    const handleResize = () => {
      setIsSidebarMinimized(window.innerWidth < 1024);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const recordLocalContinueWatching = (targetSeason: number, targetEpisode: number) => {
    const elapsed = currentTimeRef.current;
    if (!item || elapsed < 5 || isBlockedFromPlayback) return;
    const uid = auth.currentUser?.uid || null;
    const duration = mediaType === 'movie' ? (item.runtime ? item.runtime * 60 : 7200) : 2400;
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

  const saveCurrentProgress = async (targetSeason = seasonNum, targetEpisode = episodeNum) => {
    const elapsed = currentTimeRef.current;
    if (!item || elapsed < 5) return;

    recordLocalContinueWatching(targetSeason, targetEpisode);
    if (!auth.currentUser) return;

    const uid = auth.currentUser.uid;
    const progressKey =
      mediaType === 'movie'
        ? `${uid}_movie_${item.id}`
        : `${uid}_tv_${item.id}_s${targetSeason}_e${targetEpisode}`;
    const progressRef = doc(db, 'watchProgress', progressKey);
    const duration = mediaType === 'movie' ? (item.runtime ? item.runtime * 60 : 7200) : 2400;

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
          lastUpdated: new Date(),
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
      console.error('Error saving progress to DB:', e);
    }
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
            currentTimeRef.current = saved;
          }
          return;
        }

        if (!auth.currentUser) return;

        const q = query(
          collection(db, 'watchProgress'),
          where('userId', '==', uid),
          where('movieId', '==', item.id)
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
          const savedTime = progress[currentKey]?.timestamp || 0;
          setInitialSeekTime(savedTime);
          currentTimeRef.current = savedTime;
        }
      } catch (e) {
        console.error('Error loading watch progress:', e);
      }
    };

    loadWatchProgress();
    return () => {
      cancelled = true;
    };
  }, [isOpen, item?.id, mediaType, seasonNum, episodeNum]);

  // Silent ref-backed playback tracker (avoids re-rendering modal tree every second)
  useEffect(() => {
    if (!isOpen || !item || isBlockedFromPlayback) return;

    const activeSeason = seasonNum;
    const activeEpisode = episodeNum;
    let ticks = 0;

    const interval = setInterval(() => {
      currentTimeRef.current += 1;
      ticks += 1;

      const uid = auth.currentUser?.uid || 'guest';
      if (ticks % 5 === 0) {
        const currentKey = mediaType === 'movie' ? 'movie' : `s${activeSeason}e${activeEpisode}`;
        const storageKey = `progress_${uid}_${item.id}_${currentKey}`;
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              timestamp: currentTimeRef.current,
              lastUpdated: new Date().toISOString(),
            })
          );
        } catch {
          // Ignore storage quota errors
        }
        recordLocalContinueWatching(activeSeason, activeEpisode);
      }

      if (auth.currentUser && ticks % 30 === 0) {
        saveCurrentProgress(activeSeason, activeEpisode);
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      saveCurrentProgress(activeSeason, activeEpisode);
    };
  }, [isOpen, item?.id, mediaType, seasonNum, episodeNum, isBlockedFromPlayback]);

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
      if (e?.code === 'permission-denied') {
        console.warn('Comments read skipped due to Firestore permissions');
      } else {
        console.warn('Failed to load comments', e);
      }
      if (!cancelledRef?.current) setComments([]);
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
      const isAnimation =
        Boolean(item.mal_id) ||
        (item.genres?.some((g: any) => g.id === 16) &&
          (item.original_language === 'ja' || item.origin_country?.includes('JP')));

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
          console.warn('Error fetching user interaction state', e);
        }
      }

      // Likes count (only query Firestore when authenticated to avoid permission-denied for guests)
      if (auth.currentUser) {
        try {
          const likesQuery = query(
            collection(db, 'likes'),
            where('movieId', '==', item.id),
            where('mediaType', '==', mediaType)
          );
          const likesSnap = await getDocs(likesQuery);
          if (!cancelledRef.current) setLikeCount(likesSnap.size);
        } catch (e) {
          console.warn('Error loading likes count', e);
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

  const STREAM_SERVERS = [
    { id: 'vidlink.pro', label: 'Server 1', badge: 'Fast' },
    { id: 'vidfast.vc', label: 'Server 2', badge: 'HD' },
    { id: 'vidnest.fun', label: 'Server 3', badge: 'Clean' },
    { id: 'viduki.net', label: 'Server 4', badge: 'Multi' },
    { id: '2embed.cc', label: 'Backup', badge: 'Ads' },
  ];

  const getNextServer = () => {
    const idx = STREAM_SERVERS.findIndex((s) => s.id === activeSource);
    return STREAM_SERVERS[(idx + 1) % STREAM_SERVERS.length];
  };

  const getEmbedUrl = (source: string) => {
    if (source === 'vidlink.pro') {
      return mediaType === 'movie'
        ? `https://vidlink.pro/movie/${item.id}?primaryColor=ff4500&secondaryColor=121c2d&iconColor=ffffff&autoplay=false`
        : `https://vidlink.pro/tv/${item.id}/${seasonNum}/${episodeNum}?primaryColor=ff4500&secondaryColor=121c2d&iconColor=ffffff&autoplay=false`;
    }

    if (source === 'vidfast.vc') {
      return mediaType === 'movie'
        ? `https://vidfast.vc/movie/${item.id}?theme=ff4500`
        : `https://vidfast.vc/tv/${item.id}/${seasonNum}/${episodeNum}?theme=ff4500`;
    }

    if (source === 'vidnest.fun') {
      return mediaType === 'movie'
        ? `https://vidnest.fun/movie/${item.id}`
        : `https://vidnest.fun/tv/${item.id}/${seasonNum}/${episodeNum}`;
    }

    if (source === 'viduki.net') {
      return mediaType === 'movie'
        ? `https://www.viduki.net/1/movie/${item.id}?color=ff4500`
        : `https://www.viduki.net/1/tv/${item.id}/${seasonNum}/${episodeNum}?color=ff4500`;
    }

    if (source === '2embed.cc') {
      return mediaType === 'movie'
        ? `https://www.2embed.cc/embed/${item.id}`
        : `https://www.2embed.cc/embedtv/${item.id}&s=${seasonNum}&e=${episodeNum}`;
    }

    return mediaType === 'movie'
      ? `https://vidlink.pro/movie/${item.id}?primaryColor=ff4500&secondaryColor=121c2d&iconColor=ffffff&autoplay=false`
      : `https://vidlink.pro/tv/${item.id}/${seasonNum}/${episodeNum}?primaryColor=ff4500&secondaryColor=121c2d&iconColor=ffffff&autoplay=false`;
  };

  let finalEmbedUrl = getEmbedUrl(activeSource);
  if (initialSeekTime > 10) {
    finalEmbedUrl += (finalEmbedUrl.includes('?') ? '&' : '?') + `t=${initialSeekTime}`;
  }

  const handleLike = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to like movies and shows.');
      return;
    }
    const uid = auth.currentUser.uid;
    const likeRef = doc(db, 'likes', `${uid}_${mediaType}_${item.id}`);

    try {
      if (userLiked) {
        await deleteDoc(likeRef);
        setUserLiked(false);
        setLikeCount((c) => Math.max(0, c - 1));
      } else {
        await setDoc(likeRef, { userId: uid, movieId: item.id, mediaType, timestamp: new Date() });
        setUserLiked(true);
        setUserDisliked(false);
        setLikeCount((c) => c + 1);
      }
    } catch {
      onNotify?.('Could not update reaction', 'error');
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
      try {
        await deleteDoc(doc(db, 'likes', `${auth.currentUser.uid}_${mediaType}_${item.id}`));
        setUserLiked(false);
        setLikeCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore cleanup failure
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
          } catch {
            onNotify?.('Failed to remove from watchlist', 'error');
          }
        }
      );
    } else {
      try {
        await setDoc(watchlistRef, { userId: uid, movieId: item.id, mediaType, addedAt: new Date() });
        setInWatchlist(true);
        onNotify?.('Added to your watchlist', 'success');
      } catch {
        onNotify?.('Failed to add to watchlist', 'error');
      }
    }
  };

  const handlePostComment = async () => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to post comments and join the discussion.');
      return;
    }
    if (!commentText.trim()) return;

    try {
      const nickname = userData?.nickname || auth.currentUser.email?.split('@')[0] || 'User';
      const photoURL = userData?.photoURL || null;

      await addDoc(collection(db, 'comments'), {
        userId: auth.currentUser.uid,
        movieId: item.id,
        mediaType,
        text: commentText.trim(),
        nickname,
        photoURL,
        timestamp: new Date(),
        likes: 0,
      });

      setCommentText('');
      onNotify?.('Comment posted', 'success');
      loadComments();
    } catch (e) {
      console.error(e);
      onNotify?.('Failed to post comment', 'error');
    }
  };

  const handleLikeComment = async (commentId: string) => {
    if (!auth.currentUser) {
      onShowRestricted('Sign in to like comments.');
      return;
    }
    try {
      const commentRef = doc(db, 'comments', commentId);
      await updateDoc(commentRef, { likes: increment(1) });
      loadComments();
    } catch (e) {
      console.error(e);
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

  const handleFullscreen = () => {
    const el = playerContainerRef.current;
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const userInitial =
    userData?.nickname?.charAt(0).toUpperCase() || auth.currentUser?.email?.charAt(0).toUpperCase() || 'U';

  return (
    <div className="fixed inset-0 bg-black/95 flex items-center justify-center z-[10000] animate-fadeIn pt-14 md:pt-16">
      <div className="w-full h-full bg-modal-bg flex flex-col overflow-hidden relative">
        <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">
          {/* Main Scroll Container (Single unified scroll on mobile, independent pane on desktop) */}
          <div ref={mainScrollRef} className="flex-1 flex flex-col overflow-y-auto bg-bg-base min-h-0">
            {/* Compact Top Navigation Bar above video for clean non-overlapping Back button */}
            <div className="flex items-center justify-between gap-3 px-3 sm:px-6 py-2 bg-surface border-b border-white/[0.06] shrink-0">
              <button
                type="button"
                className="min-h-[40px] px-2.5 -ml-1 rounded-lg text-white hover:text-accent inline-flex items-center gap-2 text-sm font-medium cursor-pointer transition-colors"
                onClick={onClose}
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>

              <span className="text-xs sm:text-sm font-semibold text-text-secondary truncate">
                {title}
                {mediaType === 'tv' ? ` · S${seasonNum}E${episodeNum}` : ''}
              </span>

              <button
                type="button"
                className="min-h-[40px] px-3 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                onClick={handleFullscreen}
              >
                <Expand className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </button>
            </div>

            {/* Video Player */}
            <div
              ref={playerContainerRef}
              className="w-full relative pb-[56.25%] bg-black shrink-0"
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
                    key={`${activeSource}-${item.id}-${seasonNum}-${episodeNum}`}
                    src={finalEmbedUrl}
                    allowFullScreen
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    referrerPolicy="origin"
                    title={`${title} Video Player`}
                    onLoad={() => {
                      setIframeLoaded(true);
                      setShowSlowHint(false);
                    }}
                    className="absolute top-0 left-0 w-full h-full border-none"
                  />
                  {!iframeLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 pointer-events-none gap-3 px-4 text-center">
                      <Loader2 className="w-8 h-8 text-accent animate-spin" />
                      <span className="text-xs sm:text-sm text-text-secondary font-medium">
                        Connecting to{' '}
                        {STREAM_SERVERS.find((s) => s.id === activeSource)?.label || 'Server'}...
                      </span>
                      {showSlowHint && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = getNextServer();
                            setActiveSource(next.id);
                            setFallbackLayer('primary');
                          }}
                          className="pointer-events-auto mt-1 bg-surface-elevated border border-white/15 hover:border-accent text-white px-4 min-h-[38px] rounded-full text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Taking too long? Switch to {getNextServer().label}
                        </button>
                      )}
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
                    <span className="text-xs font-medium text-white">
                      Showing trailer.
                    </span>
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
                  <h3 className="font-display text-lg sm:text-xl font-bold mb-1.5">Source Unavailable</h3>
                  <p className="text-text-secondary text-xs sm:text-sm mb-5 max-w-md">
                    Switch to Server 2, 3, or 4 below, or retry the primary source.
                  </p>
                  <button
                    type="button"
                    className="bg-white/10 hover:bg-white/15 text-white px-6 min-h-[44px] rounded-full text-sm font-bold flex items-center gap-2 cursor-pointer"
                    onClick={() => setFallbackLayer('primary')}
                  >
                    <RefreshCw className="w-4 h-4" /> Retry Primary Source
                  </button>
                </div>
              )}
            </div>

            {/* Responsive Server Switcher & Quality Bar (hidden for unreleased titles/episodes) */}
            {isBlockedFromPlayback ? (
              <div className="bg-surface border-b border-white/[0.08] px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap shrink-0">
                <div className="flex items-center gap-2 text-xs text-text-secondary">
                  <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="font-semibold text-white">
                    {isUnreleasedEpisode ? 'Upcoming Episode' : releaseInfo.statusText}
                  </span>
                  {(isUnreleasedEpisode
                    ? formatReleaseDate(activeEpisode?.air_date)
                    : releaseInfo.formattedDate) && (
                    <span className="tabular-nums">
                      ·{' '}
                      {isUnreleasedEpisode
                        ? formatReleaseDate(activeEpisode?.air_date)
                        : releaseInfo.formattedDate}
                    </span>
                  )}
                </div>

                {trailerKey && (
                  <button
                    type="button"
                    onClick={() =>
                      setFallbackLayer(fallbackLayer === 'trailer' ? 'primary' : 'trailer')
                    }
                    className="bg-surface-elevated border border-white/10 text-white px-3.5 min-h-[36px] rounded-full text-xs font-semibold flex items-center gap-1.5 hover:border-accent cursor-pointer whitespace-nowrap"
                  >
                    <Youtube className="w-3.5 h-3.5 text-accent" />
                    {fallbackLayer === 'trailer' ? 'Show Release Info' : 'Watch Trailer'}
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-surface border-b border-white/[0.08] px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <StylizedSelect
                    ariaLabel="Select stream server"
                    menuTitle="Stream Servers"
                    align="left"
                    minMenuWidth="min-w-[196px]"
                    value={activeSource}
                    prefix={
                      <>
                        <Server className="w-3.5 h-3.5 text-accent" />
                        <span className="hidden sm:inline">Server:</span>
                      </>
                    }
                    options={STREAM_SERVERS.map((src) => ({
                      value: src.id,
                      label: src.label,
                      badge: src.badge,
                    }))}
                    onChange={(nextSource) => {
                      setActiveSource(nextSource);
                      setFallbackLayer('primary');
                    }}
                  />

                  {initialSeekTime > 10 && (
                    <span className="text-[11px] text-text-secondary tabular-nums hidden md:inline whitespace-nowrap">
                      Resumed {Math.floor(initialSeekTime / 60)}:
                      {(initialSeekTime % 60).toString().padStart(2, '0')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <StylizedSelect
                    ariaLabel="Preferred video quality"
                    menuTitle="Stream Quality"
                    value={quality}
                    prefix={
                      <>
                        <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                        <span className="hidden sm:inline">Quality:</span>
                      </>
                    }
                    options={[
                      { value: '2160', label: '4K', badge: 'UHD' },
                      { value: '1080', label: '1080p', badge: 'FHD' },
                      { value: '720', label: '720p', badge: 'HD' },
                      { value: '480', label: '480p', badge: 'SD' },
                      { value: '360', label: '360p', badge: 'Saver' },
                    ]}
                    onChange={(newQuality) => {
                      setQuality(newQuality);
                      try {
                        localStorage.setItem('preferred_quality', newQuality);
                      } catch {
                        // Ignore storage errors
                      }
                      setInitialSeekTime(currentTimeRef.current);
                      const label = newQuality === '2160' ? '4K' : `${newQuality}p`;
                      onNotify?.(`Quality preference set to ${label}`, 'info');
                    }}
                  />

                  <button
                    type="button"
                    className="bg-surface-elevated border border-white/10 text-white px-2.5 sm:px-3.5 min-h-[36px] rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors hover:border-red-400 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    onClick={handleReportBroken}
                    disabled={isReporting}
                  >
                    {isReporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span className="hidden sm:inline">Switching...</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" /> Fallback
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Info Section */}
            <div className="p-4 sm:p-6 md:px-8">
              <h2 className="font-display text-xl sm:text-2xl font-bold mb-2">
                {title}
                {mediaType === 'tv' ? ` — S${seasonNum} · E${episodeNum}` : ''}
              </h2>
              <div className="flex items-center gap-4 sm:gap-6 text-text-secondary text-xs sm:text-sm mb-4 flex-wrap tabular-nums">
                <span className="flex items-center gap-1.5">
                  <PlayCircle className="w-4 h-4" /> {stableViews}M views
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />{' '}
                  {item.release_date?.slice(0, 10) || item.first_air_date?.slice(0, 10) || 'N/A'}
                </span>
                <span className="flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-[#ffb400] fill-current" />{' '}
                  {item.vote_average?.toFixed(1) || 'N/A'} / 10
                </span>
              </div>

              {/* Interaction Bar (Auth-gated for Likes, Dislike, Watchlist; Share open for all) */}
              <div className="flex gap-2.5 py-3.5 border-y border-white/10 mb-5 flex-wrap">
                <button
                  type="button"
                  className={`border px-4 sm:px-5 min-h-[44px] rounded-full cursor-pointer flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors tabular-nums ${
                    userLiked
                      ? 'bg-accent border-accent text-white'
                      : 'bg-transparent border-white/15 text-white hover:border-accent'
                  }`}
                  onClick={handleLike}
                >
                  <ThumbsUp className={`w-4 h-4 ${userLiked ? 'fill-current' : ''}`} /> {likeCount}
                </button>
                <button
                  type="button"
                  aria-label="Dislike"
                  className={`border px-4 min-h-[44px] rounded-full cursor-pointer flex items-center gap-2 text-sm transition-colors ${
                    userDisliked
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/15 text-white hover:border-accent'
                  }`}
                  onClick={handleDislike}
                >
                  <ThumbsDown className={`w-4 h-4 ${userDisliked ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  className="bg-transparent border border-white/15 text-white px-4 sm:px-5 min-h-[44px] rounded-full cursor-pointer flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors hover:border-accent"
                  onClick={handleShare}
                >
                  <Share2 className="w-4 h-4" /> Share
                </button>
                <button
                  type="button"
                  className={`border px-4 sm:px-5 min-h-[44px] rounded-full cursor-pointer flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors ${
                    inWatchlist
                      ? 'bg-accent border-accent text-white'
                      : 'bg-transparent border-white/15 text-white hover:border-accent'
                  }`}
                  onClick={handleWatchlist}
                >
                  {inWatchlist ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {inWatchlist ? 'In List' : 'Add to List'}
                </button>
              </div>

              {/* Description */}
              <div className="bg-surface border border-white/[0.06] p-4 sm:p-5 rounded-xl mb-7">
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Synopsis
                </h4>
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
                          setSeasonNum(nextSeason);
                          setEpisodeNum(1);
                          setFallbackLayer('primary');
                          loadEpisodes(nextSeason);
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
                                  setEpisodeNum(ep.episode_number);
                                  setFallbackLayer('primary');
                                  mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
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
                                  setEpisodeNum(epNum);
                                  mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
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

              {/* Comments */}
              <div className="mb-6">
                <h3 className="font-display text-lg font-bold mb-4 tabular-nums">
                  {comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}
                </h3>

                {isSignedIn ? (
                  <div className="flex gap-3 mb-6">
                    {userData?.photoURL ? (
                      <img
                        src={userData.photoURL}
                        alt="Avatar"
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-accent flex items-center justify-center font-bold text-sm text-white shrink-0">
                        {userInitial}
                      </div>
                    )}
                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Add a comment..."
                        className="w-full bg-transparent border-b border-white/15 text-white py-2 text-base sm:text-sm outline-none transition-colors focus:border-accent"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && commentText.trim()) {
                            handlePostComment();
                          }
                        }}
                      />
                      {commentText.length > 0 && (
                        <div className="flex gap-2.5 mt-3 justify-end">
                          <button
                            type="button"
                            className="px-4 min-h-[40px] rounded-full text-xs font-semibold text-text-secondary hover:text-white cursor-pointer"
                            onClick={() => setCommentText('')}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="px-5 min-h-[40px] rounded-full text-xs font-semibold bg-accent text-white hover:opacity-95 cursor-pointer"
                            onClick={handlePostComment}
                          >
                            Comment
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mb-6 rounded-xl bg-surface border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm text-text-secondary">
                      <Lock className="w-4 h-4 text-accent shrink-0" />
                      <span>Sign in to view and post comments.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onShowRestricted('Sign in to view and post comments.')}
                      className="px-5 min-h-[40px] rounded-full bg-accent text-white text-xs font-bold cursor-pointer hover:opacity-95 whitespace-nowrap shrink-0"
                    >
                      Sign In to Comment
                    </button>
                  </div>
                )}

                {isSignedIn && (
                  <div className="flex flex-col gap-5">
                    {comments.length === 0 ? (
                      <div className="text-center p-6 text-sm text-text-secondary">
                        No comments yet. Be the first to share your thoughts.
                      </div>
                    ) : (
                    comments.map((comment) => (
                      <div key={comment.id} className="flex gap-3">
                        {comment.photoURL ? (
                          <img
                            src={comment.photoURL}
                            alt={comment.nickname}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-surface-elevated flex items-center justify-center font-bold text-sm text-white shrink-0">
                            {comment.nickname?.charAt(0).toUpperCase() || 'U'}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold mb-1">
                            {comment.nickname}{' '}
                            <span className="text-text-secondary font-normal text-xs ml-2">
                              {getTimeAgo(comment.timestamp?.toDate?.() || new Date())}
                            </span>
                          </div>
                          <div className="text-text-secondary text-sm leading-relaxed mb-1.5">
                            {comment.text}
                          </div>
                          <button
                            type="button"
                            className="text-text-secondary cursor-pointer inline-flex items-center gap-1.5 text-xs hover:text-white tabular-nums min-h-[36px] pr-2"
                            onClick={() => handleLikeComment(comment.id)}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" /> {comment.likes || 0}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                  </div>
                )}
              </div>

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

          {/* Desktop Sidebar */}
          <div className="hidden lg:flex w-[360px] bg-surface border-l border-white/10 flex-col shrink-0">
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
      </div>
    </div>
  );
}
