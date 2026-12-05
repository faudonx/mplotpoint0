import { useState, useEffect, useRef } from 'react';
import { Star, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { getTmdbImageUrl, getReleaseStatus } from '../lib/tmdb';
import { MediaPoster } from './MediaPoster';

export function MediaRow({
  title,
  icon: Icon,
  fetchFn,
  mediaType,
  onOpenDetail,
}: any) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const loadData = async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchFn();
      if (data?.results) {
        setItems(data.results.slice(0, 12));
      } else {
        setError(true);
      }
    } catch (e) {
      console.error(e);
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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

  const typeLabel = mediaType === 'movie' ? 'Movie' : 'TV Series';

  return (
    <section className="px-4 sm:px-6 md:px-12 lg:px-16 py-6 md:py-9 relative [content-visibility:auto] [contain-intrinsic-size:320px]">
      <div className="flex items-center justify-between mb-4 md:mb-5">
        <h2 className="font-display text-lg md:text-xl font-bold flex items-center gap-2.5 text-white">
          <Icon className="w-5 h-5 text-accent shrink-0" />
          <span>{title}</span>
        </h2>

        {/* Desktop Scroll Arrows */}
        {!loading && !error && items.length > 0 && (
          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              aria-label={`Scroll ${title} left`}
              disabled={!canScrollLeft}
              onClick={() => scrollRow('left')}
              className="w-10 h-10 rounded-full bg-surface border border-white/10 text-white flex items-center justify-center transition-colors hover:border-accent hover:text-accent disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={`Scroll ${title} right`}
              disabled={!canScrollRight}
              onClick={() => scrollRow('right')}
              className="w-10 h-10 rounded-full bg-surface border border-white/10 text-white flex items-center justify-center transition-colors hover:border-accent hover:text-accent disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex gap-3 sm:gap-4 overflow-hidden">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="w-[142px] sm:w-[165px] md:w-[190px] shrink-0 rounded-xl bg-surface border border-white/[0.06] overflow-hidden animate-pulse"
            >
              <div className="aspect-[2/3] w-full bg-surface-elevated" />
              <div className="p-2.5 sm:p-3 space-y-2">
                <div className="h-4 bg-surface-elevated rounded w-4/5" />
                <div className="h-3 bg-surface-elevated rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-surface border border-white/[0.08] rounded-xl p-6 sm:p-8 text-center">
          <p className="text-text-secondary text-sm mb-3">Could not load {title.toLowerCase()}.</p>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          onScroll={updateScrollArrows}
          className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 scrollbar-hide snap-x snap-mandatory md:snap-none overscroll-x-contain"
        >
          {items.map((item) => {
            const itemTitle = item.title || item.name;
            const poster = getTmdbImageUrl(item.poster_path, 'w342');
            const releaseInfo = getReleaseStatus(item);
            const year =
              item.release_date?.slice(0, 4) || item.first_air_date?.slice(0, 4) || 'N/A';
            const rating = item.vote_average ? item.vote_average.toFixed(1) : 'N/A';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenDetail(item.id, mediaType)}
                className="group snap-start w-[142px] sm:w-[165px] md:w-[190px] shrink-0 rounded-xl overflow-hidden cursor-pointer bg-surface border border-white/[0.08] hover:border-accent/70 transition-transform duration-150 hover:-translate-y-1 active:scale-[0.98] text-left flex flex-col"
              >
                {/* Clean Unobstructed Poster Thumbnail */}
                <div className="w-full aspect-[2/3] overflow-hidden bg-surface-elevated shrink-0">
                  <MediaPoster
                    src={poster}
                    alt={itemTitle}
                    mediaType={mediaType}
                    className="transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                </div>

                {/* Below-Poster Title & Unboxed Metadata */}
                <div className="p-2.5 sm:p-3 flex flex-col justify-between flex-1 w-full gap-1.5">
                  <h3 className="font-display text-[13px] sm:text-sm font-semibold leading-snug text-text-primary line-clamp-2 min-h-[2.3rem] sm:min-h-[2.45rem] group-hover:text-white">
                    {itemTitle}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-text-secondary tabular-nums truncate">
                    <span>{year}</span>
                    <span aria-hidden="true">·</span>
                    {releaseInfo.isUnreleased ? (
                      <span className="text-accent font-semibold truncate">Upcoming</span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 text-[#ffb400] font-semibold">
                          <Star className="w-3 h-3 fill-current shrink-0" />
                          {rating}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{typeLabel}</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
