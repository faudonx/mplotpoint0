import { useState, useEffect, useRef, useCallback } from 'react';
import { History, ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { getTmdbImageUrl } from '../lib/tmdb';
import {
  loadWatchHistory,
  removeWatchHistoryItem,
  HISTORY_UPDATED_EVENT,
  type WatchHistoryItem,
} from '../lib/watchHistory';
import { MediaPoster } from './MediaPoster';

interface ContinueWatchingRowProps {
  user: any;
  onResume: (item: WatchHistoryItem) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ContinueWatchingRow({ user, onResume, onNotify }: ContinueWatchingRowProps) {
  const [items, setItems] = useState<WatchHistoryItem[]>([]);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const refreshHistory = useCallback(async () => {
    const loaded = await loadWatchHistory(user?.uid || null);
    setItems(loaded);
  }, [user?.uid]);

  useEffect(() => {
    refreshHistory();
    const handleUpdate = () => {
      refreshHistory();
    };
    window.addEventListener(HISTORY_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(HISTORY_UPDATED_EVENT, handleUpdate);
  }, [refreshHistory]);

  const updateScrollArrows = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  useEffect(() => {
    updateScrollArrows();
    window.addEventListener('resize', updateScrollArrows, { passive: true });
    return () => window.removeEventListener('resize', updateScrollArrows);
  }, [items]);

  const scrollRow = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.75, 360);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const handleRemove = async (item: WatchHistoryItem) => {
    await removeWatchHistoryItem(item.id, item.mediaType, user?.uid || null);
    onNotify?.(`Removed "${item.title}" from Continue Watching`, 'info');
  };

  if (items.length === 0) return null;

  return (
    <section
      aria-label="Continue Watching"
      className="px-4 sm:px-6 md:px-12 lg:px-16 py-6 md:py-8 relative"
    >
      <div className="flex items-center justify-between mb-4 md:mb-5">
        <h2 className="font-display text-lg md:text-xl font-bold flex items-center gap-2.5 text-white">
          <History className="w-5 h-5 text-accent shrink-0" />
          <span>Continue Watching</span>
        </h2>

        <div className="hidden md:flex items-center gap-2">
          <button
            type="button"
            aria-label="Scroll Continue Watching left"
            disabled={!canScrollLeft}
            onClick={() => scrollRow('left')}
            className="w-10 h-10 rounded-full bg-surface border border-white/10 text-white flex items-center justify-center transition-colors hover:border-accent hover:text-accent disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Scroll Continue Watching right"
            disabled={!canScrollRight}
            onClick={() => scrollRow('right')}
            className="w-10 h-10 rounded-full bg-surface border border-white/10 text-white flex items-center justify-center transition-colors hover:border-accent hover:text-accent disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={updateScrollArrows}
        className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 scrollbar-hide snap-x snap-mandatory md:snap-none overscroll-x-contain"
      >
        {items.map((item) => {
          const poster = getTmdbImageUrl(item.poster_path, 'w342');
          const duration = item.duration || (item.mediaType === 'movie' ? 7200 : 2400);
          const pct = Math.min(96, Math.max(4, Math.round((item.timestamp / duration) * 100)));
          const minsLeft = Math.max(1, Math.round((duration - item.timestamp) / 60));

          return (
            <div
              key={`${item.mediaType}-${item.id}`}
              className="group snap-start w-[142px] sm:w-[165px] md:w-[190px] shrink-0 rounded-xl overflow-hidden bg-surface border border-white/[0.08] hover:border-accent/70 transition-transform duration-150 hover:-translate-y-1 flex flex-col relative"
            >
              <button
                type="button"
                aria-label={`Remove ${item.title} from Continue Watching`}
                onClick={() => handleRemove(item)}
                className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer opacity-100 md:opacity-0 group-hover:opacity-100 hover:bg-red-500 transition-opacity duration-150"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onResume(item)}
                className="flex flex-col flex-1 text-left cursor-pointer active:scale-[0.98]"
              >
                <div className="w-full aspect-[2/3] overflow-hidden bg-surface-elevated relative shrink-0">
                  <MediaPoster src={poster} alt={item.title} mediaType={item.mediaType} />
                  <div className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center shadow-md pointer-events-none">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 flex flex-col justify-between flex-1 w-full gap-1.5">
                  <h3 className="font-display text-[13px] sm:text-sm font-semibold leading-snug text-text-primary line-clamp-2 min-h-[2.3rem] sm:min-h-[2.45rem] group-hover:text-white">
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-text-secondary tabular-nums truncate">
                    {item.mediaType === 'tv' ? (
                      <>
                        <span className="text-accent font-semibold">
                          S{item.season || 1}·E{item.episode || 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{pct}%</span>
                      </>
                    ) : (
                      <>
                        <span className="text-accent font-semibold">Resume</span>
                        <span aria-hidden="true">·</span>
                        <span>{minsLeft}m left</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
