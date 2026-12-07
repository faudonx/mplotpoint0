import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { onAuthStateChanged, getRedirectResult } from 'firebase/auth';
import { auth, ensureGoogleUserProfile } from './lib/firebase';
import { tmdb } from './lib/tmdb';

import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { MediaRow } from './components/MediaRow';
import { ContinueWatchingRow } from './components/ContinueWatchingRow';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ToastBanner, type ToastItem } from './components/ToastBanner';
import {
  buildShareUrl,
  parseShareParams,
  type WatchHistoryItem,
} from './lib/watchHistory';

import { Film, Tv, PlaySquare, Heart } from 'lucide-react';

const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const DetailModal = lazy(() => import('./components/DetailModal').then((m) => ({ default: m.DetailModal })));
const PlayerModal = lazy(() => import('./components/PlayerModal').then((m) => ({ default: m.PlayerModal })));
const ConfirmModal = lazy(() => import('./components/ConfirmModal').then((m) => ({ default: m.ConfirmModal })));
const RestrictedModal = lazy(() => import('./components/RestrictedModal').then((m) => ({ default: m.RestrictedModal })));
const WatchlistModal = lazy(() => import('./components/WatchlistModal').then((m) => ({ default: m.WatchlistModal })));

export default function App() {
  const [user, setUser] = useState<any>(null);

  const [initialShare] = useState(() =>
    typeof window !== 'undefined' ? parseShareParams(window.location.search) : null
  );

  // Modals state
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(Boolean(initialShare));
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isRestrictedOpen, setIsRestrictedOpen] = useState(false);
  const [restrictedMessage, setRestrictedMessage] = useState<string | undefined>(undefined);
  const [isWatchlistOpen, setIsWatchlistOpen] = useState(false);

  // Active item state
  const [activeMovieId, setActiveMovieId] = useState<number | null>(initialShare?.id ?? null);
  const [activeMediaType, setActiveMediaType] = useState<'movie' | 'tv'>(
    initialShare?.type ?? 'movie'
  );
  const [detailOptions, setDetailOptions] = useState<{ malId?: number; jikanOnly?: boolean } | undefined>(undefined);
  const [activeItem, setActiveItem] = useState<any>(null);
  const [activeSeason, setActiveSeason] = useState(initialShare?.season ?? 1);
  const [activeEpisode, setActiveEpisode] = useState(initialShare?.episode ?? 1);

  // Toast feedback state
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Confirm modal state
  const [confirmProps, setConfirmProps] = useState({
    title: '',
    message: '',
    type: 'warning',
    onConfirm: () => {},
  });

  useEffect(() => {
    let cancelled = false;
    getRedirectResult(auth)
      .then(async (result) => {
        if (!result?.user || cancelled) return;
        await ensureGoogleUserProfile(result.user);
        setToasts((prev) => [
          ...prev.slice(-2),
          { id: Date.now(), message: 'Signed in with Google', type: 'success' },
        ]);
      })
      .catch((error: any) => {
        if (cancelled) return;
        const msg =
          error?.code === 'auth/unauthorized-domain'
            ? `Domain "${window.location.hostname}" is not authorized in Firebase Auth settings.`
            : error?.message || 'Google Sign-In redirect failed.';
        setToasts((prev) => [...prev.slice(-2), { id: Date.now(), message: msg, type: 'error' }]);
      });

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser && currentUser.providerData.some((p) => p.providerId === 'google.com')) {
        await ensureGoogleUserProfile(currentUser);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const hasOpenModal =
    isAuthOpen ||
    isDetailOpen ||
    isPlayerOpen ||
    isConfirmOpen ||
    isRestrictedOpen ||
    isWatchlistOpen;

  useEffect(() => {
    if (!hasOpenModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [hasOpenModal]);

  const handleNotify = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const handleDismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleOpenDetail = (
    id: number,
    mediaType: 'movie' | 'tv',
    options?: { malId?: number; jikanOnly?: boolean }
  ) => {
    if (id !== activeMovieId) {
      setActiveSeason(1);
      setActiveEpisode(1);
    }
    setActiveMovieId(id);
    setActiveMediaType(mediaType);
    setDetailOptions(options);
    setIsDetailOpen(true);
    setIsPlayerOpen(false);
  };

  useEffect(() => {
    if (isPlayerOpen && activeItem?.id) {
      const url = buildShareUrl(
        activeMediaType,
        activeItem.id,
        activeMediaType === 'tv' ? activeSeason : undefined,
        activeMediaType === 'tv' ? activeEpisode : undefined
      );
      window.history.replaceState(null, '', url);
    } else if (isDetailOpen && activeMovieId) {
      const url = buildShareUrl(activeMediaType, activeMovieId);
      window.history.replaceState(null, '', url);
    } else if (window.location.search) {
      window.history.replaceState(null, '', '/');
    }
  }, [isPlayerOpen, isDetailOpen, activeItem?.id, activeMovieId, activeMediaType, activeSeason, activeEpisode]);

  const handleGoHome = (targetId?: string) => {
    setIsDetailOpen(false);
    setIsPlayerOpen(false);
    setIsWatchlistOpen(false);
    setIsAuthOpen(false);
    setIsRestrictedOpen(false);
    setIsConfirmOpen(false);

    if (typeof targetId === 'string' && targetId) {
      setTimeout(() => {
        const element = document.getElementById(targetId);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth' });
        }
      }, 80);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleWatchNow = (
    item: any,
    mediaType: 'movie' | 'tv',
    season?: number,
    episode?: number
  ) => {
    if (typeof season === 'number') {
      setActiveSeason(season);
    } else if (item?.id !== activeMovieId) {
      setActiveSeason(1);
    }
    if (typeof episode === 'number') {
      setActiveEpisode(episode);
    } else if (item?.id !== activeMovieId) {
      setActiveEpisode(1);
    }
    setActiveItem(item);
    setActiveMediaType(mediaType);
    setIsPlayerOpen(true);
  };

  const handleResumeWatch = async (historyItem: WatchHistoryItem) => {
    let resolvedItem: any = {
      id: historyItem.id,
      title: historyItem.title,
      name: historyItem.title,
      poster_path: historyItem.poster_path,
      release_date: historyItem.release_date,
    };

    try {
      const details = await tmdb.getDetails(historyItem.id, historyItem.mediaType);
      if (details?.id) {
        resolvedItem = details;
      }
    } catch {
      // Fallback to stored metadata so resume works offline or on transient errors
    }

    setIsDetailOpen(false);
    handleWatchNow(
      resolvedItem,
      historyItem.mediaType,
      historyItem.season || 1,
      historyItem.episode || 1
    );
  };

  const handleShowRestricted = (message?: string) => {
    setRestrictedMessage(typeof message === 'string' ? message : undefined);
    setIsRestrictedOpen(true);
  };

  const handleOpenAuth = () => {
    setIsAuthOpen(true);
  };

  const handleOpenWatchlist = () => {
    setIsPlayerOpen(false);
    setIsWatchlistOpen(true);
  };

  const handleShowConfirm = (
    title: string,
    message: string,
    type: string,
    onConfirm: () => void
  ) => {
    setConfirmProps({ title, message, type, onConfirm });
    setIsConfirmOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg-base text-text-primary font-sans">
      <Header
        user={user}
        onOpenAuth={handleOpenAuth}
        onOpenWatchlist={handleOpenWatchlist}
        onShowRestricted={handleShowRestricted}
        onOpenDetail={handleOpenDetail}
        onGoHome={handleGoHome}
        onShowConfirm={handleShowConfirm}
        onNotify={handleNotify}
      />

      <main className="flex-1">
        <Hero
          user={user}
          onOpenDetail={handleOpenDetail}
          onShowRestricted={handleShowRestricted}
        />

        <ContinueWatchingRow
          user={user}
          onResume={handleResumeWatch}
          onNotify={handleNotify}
        />

        <div id="movies" className="scroll-mt-20">
          <MediaRow
            title="Popular Movies"
            icon={Film}
            fetchFn={tmdb.getPopularMovies}
            mediaType="movie"
            user={user}
            onOpenDetail={handleOpenDetail}
            onShowRestricted={handleShowRestricted}
          />
        </div>

        <div id="tv" className="scroll-mt-20">
          <MediaRow
            title="Popular TV Shows"
            icon={Tv}
            fetchFn={tmdb.getPopularTV}
            mediaType="tv"
            user={user}
            onOpenDetail={handleOpenDetail}
            onShowRestricted={handleShowRestricted}
          />
        </div>

        <div id="anime" className="scroll-mt-20">
          <MediaRow
            icon={PlaySquare}
            title="Popular Anime"
            fetchFn={tmdb.getAnime}
            mediaType="tv"
            user={user}
            onOpenDetail={handleOpenDetail}
            onShowRestricted={handleShowRestricted}
          />
        </div>

        <div id="kdrama" className="scroll-mt-20">
          <MediaRow
            title="Popular K-Drama"
            icon={Heart}
            fetchFn={tmdb.getKDrama}
            mediaType="tv"
            user={user}
            onOpenDetail={handleOpenDetail}
            onShowRestricted={handleShowRestricted}
          />
        </div>
      </main>

      <footer className="border-t border-white/[0.08] px-6 md:px-12 lg:px-16 py-8 mt-8 bg-bg-base">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-secondary">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left">
            <span className="font-display font-bold text-sm text-white">
              MPlot<span className="text-accent">Point</span>
            </span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span>&copy; {new Date().getFullYear()} Faustine. All rights reserved.</span>
          </div>
          <div className="flex items-center gap-5 flex-wrap justify-center">
            {[
              { id: 'movies', label: 'Movies' },
              { id: 'tv', label: 'TV Shows' },
              { id: 'anime', label: 'Anime' },
              { id: 'kdrama', label: 'K-Drama' },
            ].map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleGoHome(link.id);
                }}
                className="hover:text-white transition-colors"
              >
                {link.label}
              </a>
            ))}
            <PWAInstallButton variant="footer" />
          </div>
        </div>
      </footer>

      <Suspense fallback={null}>
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onNotify={handleNotify}
          />
        )}

        {isDetailOpen && (
          <DetailModal
            isOpen={isDetailOpen}
            user={user}
            onClose={() => setIsDetailOpen(false)}
            movieId={activeMovieId}
            mediaType={activeMediaType}
            detailOptions={detailOptions}
            onWatchNow={handleWatchNow}
            onShowConfirm={handleShowConfirm}
            onShowRestricted={handleShowRestricted}
            onNotify={handleNotify}
          />
        )}

        {isPlayerOpen && (
          <PlayerModal
            isOpen={isPlayerOpen}
            user={user}
            onClose={() => setIsPlayerOpen(false)}
            item={activeItem}
            mediaType={activeMediaType}
            initialSeason={activeSeason}
            initialEpisode={activeEpisode}
            onPlaybackPositionChange={(s: number, e: number) => {
              setActiveSeason(s);
              setActiveEpisode(e);
            }}
            onOpenDetail={handleOpenDetail}
            onShowRestricted={handleShowRestricted}
            onShowConfirm={handleShowConfirm}
            onNotify={handleNotify}
          />
        )}

        {isConfirmOpen && (
          <ConfirmModal
            isOpen={isConfirmOpen}
            title={confirmProps.title}
            message={confirmProps.message}
            type={confirmProps.type}
            onConfirm={() => {
              confirmProps.onConfirm();
              setIsConfirmOpen(false);
            }}
            onCancel={() => setIsConfirmOpen(false)}
          />
        )}

        {isRestrictedOpen && (
          <RestrictedModal
            isOpen={isRestrictedOpen}
            message={restrictedMessage}
            onClose={() => setIsRestrictedOpen(false)}
            onLogin={() => {
              setIsRestrictedOpen(false);
              handleOpenAuth();
            }}
          />
        )}

        {isWatchlistOpen && (
          <WatchlistModal
            isOpen={isWatchlistOpen}
            onClose={() => setIsWatchlistOpen(false)}
            onOpenDetail={handleOpenDetail}
            onShowConfirm={handleShowConfirm}
            onNotify={handleNotify}
          />
        )}
      </Suspense>

      <OfflineIndicator />
      <ToastBanner toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}
