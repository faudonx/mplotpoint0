import { useState, useEffect, useRef, useCallback, type TouchEvent } from 'react';
import { Play, Plus, PlayCircle, ChevronLeft, ChevronRight, Star, Clock } from 'lucide-react';
import { tmdb, getTmdbImageUrl, TMDB_MOVIE_GENRES, getReleaseStatus } from '../lib/tmdb';
import { MediaPoster } from './MediaPoster';

const AUTO_ADVANCE_MS = 5500;

export function Hero({ onOpenDetail, user, onShowRestricted }: any) {
  const [movies, setMovies] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(true);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);
  const didSwipeRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const fetchHero = async () => {
      try {
        const data = await tmdb.getNowPlaying();
        if (!cancelled && data?.results?.length > 0) {
          setMovies(data.results.slice(0, 6));
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchHero();
    return () => {
      cancelled = true;
    };
  }, []);

  const goToNext = useCallback(() => {
    setMovies((list) => {
      if (list.length <= 1) return list;
      setSlideDirection('next');
      setCurrentIndex((prev) => (prev + 1) % list.length);
      return list;
    });
  }, []);

  const goToPrev = useCallback(() => {
    setMovies((list) => {
      if (list.length <= 1) return list;
      setSlideDirection('prev');
      setCurrentIndex((prev) => (prev - 1 + list.length) % list.length);
      return list;
    });
  }, []);

  // Auto-advance carousel from right to left
  useEffect(() => {
    if (movies.length <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setSlideDirection('next');
      setCurrentIndex((prev) => (prev + 1) % movies.length);
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [movies.length, isPaused, currentIndex]);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    setIsPaused(true);
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchDeltaX.current = 0;
    didSwipeRef.current = false;
  };

  const handleTouchMove = (e: TouchEvent<HTMLElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (Math.abs(dx) > Math.abs(dy)) {
      touchDeltaX.current = dx;
      if (Math.abs(dx) > 12) {
        didSwipeRef.current = true;
      }
    }
  };

  const handleTouchEnd = () => {
    const dx = touchDeltaX.current;
    touchStartX.current = null;
    touchStartY.current = null;
    touchDeltaX.current = 0;
    setIsPaused(false);

    if (Math.abs(dx) > 35) {
      if (dx < 0) {
        goToNext();
      } else {
        goToPrev();
      }
    }
  };

  if (loading) {
    return (
      <section className="min-h-[500px] sm:min-h-[560px] lg:min-h-[620px] flex items-center px-4 sm:px-6 md:px-12 lg:px-16 pt-20 pb-8 bg-bg-base">
        <div className="max-w-[540px] w-full space-y-4 animate-pulse mx-auto lg:mx-0">
          <div className="w-[126px] aspect-[2/3] bg-surface rounded-xl mx-auto lg:hidden" />
          <div className="h-9 sm:h-12 bg-surface rounded-lg w-3/4 mx-auto lg:mx-0" />
          <div className="h-5 bg-surface rounded w-1/2 mx-auto lg:mx-0" />
          <div className="h-14 bg-surface rounded-lg w-full" />
          <div className="flex gap-3 pt-1 justify-center lg:justify-start">
            <div className="h-11 w-32 bg-surface rounded-full" />
            <div className="h-11 w-28 bg-surface rounded-full" />
          </div>
        </div>
      </section>
    );
  }

  if (movies.length === 0) return null;

  const activeMovie = movies[currentIndex];
  const releaseInfo = getReleaseStatus(activeMovie);
  const backdrop780 = getTmdbImageUrl(activeMovie?.backdrop_path, 'w780');
  const backdrop1280 = getTmdbImageUrl(activeMovie?.backdrop_path, 'w1280');
  const releaseYear = activeMovie?.release_date?.slice(0, 4) || 'N/A';
  const rating = activeMovie?.vote_average ? activeMovie.vote_average.toFixed(1) : null;
  const genreNames = (activeMovie?.genre_ids || [])
    .map((id: number) => TMDB_MOVIE_GENRES[id])
    .filter(Boolean)
    .slice(0, 2)
    .join(', ');

  const handleWatchAction = () => {
    onOpenDetail(activeMovie.id, 'movie');
  };

  const handleMyListAction = () => {
    if (!user) {
      onShowRestricted('Sign in to save titles to your personal watchlist.');
      return;
    }
    onOpenDetail(activeMovie.id, 'movie');
  };

  const prevIdx = (currentIndex - 1 + movies.length) % movies.length;
  const nextIdx = (currentIndex + 1) % movies.length;
  const slideAnimClass = slideDirection === 'next' ? 'animate-hero-next' : 'animate-hero-prev';

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative min-h-[500px] sm:min-h-[560px] lg:min-h-[620px] flex items-center px-4 sm:px-6 md:px-12 lg:px-16 pt-20 pb-8 overflow-hidden touch-pan-y select-none"
    >
      {/* Responsive Backdrop (w780 on mobile, w1280 on desktop) */}
      {backdrop1280 && (
        <img
          key={`bg-${activeMovie.id}`}
          src={backdrop1280}
          srcSet={`${backdrop780} 780w, ${backdrop1280} 1280w`}
          sizes="100vw"
          alt={activeMovie?.title || 'Featured movie backdrop'}
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center brightness-[0.55] animate-fadeIn pointer-events-none select-none"
        />
      )}

      {/* Measured Contrast Scrim */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,10,16,0.92) 8%, rgba(5,10,16,0.72) 52%, rgba(5,10,16,0.35) 100%), linear-gradient(0deg, #050a10 2%, rgba(5,10,16,0.65) 45%, rgba(5,10,16,0.35) 100%)',
        }}
      />

      <div className="relative z-10 w-full flex flex-col-reverse lg:flex-row items-center justify-between gap-5 sm:gap-7 lg:gap-10">
        {/* Editorial Copy & Actions (glides smoothly on slide change) */}
        <div
          key={`copy-${activeMovie.id}-${currentIndex}`}
          className={`max-w-[560px] w-full text-center lg:text-left ${slideAnimClass}`}
        >
          <h1
            className="font-display text-[clamp(1.5rem,4vw,3.3rem)] font-extrabold leading-[1.12] tracking-tight text-white mb-2.5 sm:mb-3.5 line-clamp-2"
            style={{ textWrap: 'balance' }}
          >
            {activeMovie?.title}
          </h1>

          {/* Unboxed Metadata Line */}
          <div className="flex items-center justify-center lg:justify-start flex-wrap gap-x-2.5 gap-y-1 mb-3 sm:mb-4 text-xs sm:text-sm text-text-secondary font-medium tabular-nums">
            <span>{releaseYear}</span>
            <span aria-hidden="true">·</span>
            <span className="text-white font-semibold">{activeMovie?.adult ? '18+' : '12+'}</span>
            {genreNames && (
              <>
                <span aria-hidden="true">·</span>
                <span>{genreNames}</span>
              </>
            )}
            {rating && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#ffb400] font-semibold">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  {rating}
                </span>
              </>
            )}
          </div>

          <p className="text-text-secondary leading-relaxed mb-5 sm:mb-6 text-xs sm:text-base max-w-[50ch] mx-auto lg:mx-0 line-clamp-2 sm:line-clamp-3 lg:line-clamp-4">
            {activeMovie?.overview || 'Explore full cast details, trailers, and streaming options.'}
          </p>

          <div className="flex flex-wrap gap-2 sm:gap-3 items-center justify-center lg:justify-start">
            <button
              type="button"
              className="bg-accent text-white px-5 sm:px-7 min-h-[44px] rounded-full font-bold text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-2 transition-transform duration-150 hover:opacity-95 active:scale-[0.98] whitespace-nowrap"
              onClick={handleWatchAction}
            >
              {releaseInfo.isUnreleased ? (
                <>
                  <Clock className="w-4 h-4" /> Coming Soon
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" /> Watch Now
                </>
              )}
            </button>
            <button
              type="button"
              className="bg-surface/90 border border-white/15 text-white px-4 sm:px-6 min-h-[44px] rounded-full font-semibold text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors duration-150 hover:border-accent hover:bg-surface-elevated whitespace-nowrap"
              onClick={handleMyListAction}
            >
              <Plus className="w-4 h-4" /> My List
            </button>
            <button
              type="button"
              className="text-text-secondary hover:text-white px-2.5 sm:px-3 min-h-[44px] font-medium text-xs sm:text-sm cursor-pointer inline-flex items-center gap-1.5 sm:gap-2 transition-colors duration-150 whitespace-nowrap"
              onClick={handleWatchAction}
            >
              <PlayCircle className="w-5 h-5 text-accent" /> Trailer
            </button>
          </div>

          {/* Carousel Indicators */}
          <div className="flex items-center justify-center lg:justify-start gap-1 mt-4 sm:mt-5">
            {movies.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                aria-label={`Select featured title ${idx + 1}: ${m.title}`}
                onClick={() => {
                  setSlideDirection(idx >= currentIndex ? 'next' : 'prev');
                  setCurrentIndex(idx);
                }}
                className="min-h-[36px] px-1.5 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-200 ${
                    idx === currentIndex ? 'w-7 bg-accent' : 'w-2 bg-white/25 hover:bg-white/45'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Poster Showcase (Visible on BOTH Mobile and Desktop, glides R->L) */}
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <button
            type="button"
            aria-label="Previous featured movie"
            onClick={goToPrev}
            className="hidden sm:flex w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-surface/90 border border-white/10 text-white items-center justify-center hover:border-accent hover:text-accent transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            key={`posters-${currentIndex}`}
            className={`flex items-center gap-2.5 sm:gap-3 ${slideAnimClass}`}
          >
            {[prevIdx, currentIndex, nextIdx].map((idx, slot) => {
              const m = movies[idx];
              const isCenter = slot === 1;
              return (
                <button
                  key={`${m.id}-${slot}`}
                  type="button"
                  onClick={() => {
                    if (didSwipeRef.current) {
                      didSwipeRef.current = false;
                      return;
                    }
                    if (isCenter) {
                      handleWatchAction();
                    } else {
                      setSlideDirection(slot === 2 ? 'next' : 'prev');
                      setCurrentIndex(idx);
                    }
                  }}
                  aria-label={m.title}
                  className={`relative rounded-xl overflow-hidden border transition-transform duration-200 cursor-pointer bg-surface shrink-0 ${
                    isCenter
                      ? 'w-[126px] sm:w-[168px] lg:w-[210px] aspect-[2/3] border-accent scale-100 opacity-100 shadow-[0_14px_32px_rgba(0,0,0,0.65)]'
                      : 'w-[82px] sm:w-[120px] lg:w-[155px] aspect-[2/3] border-white/10 opacity-60 hover:opacity-90 scale-95'
                  }`}
                >
                  <MediaPoster
                    src={getTmdbImageUrl(m.poster_path, 'w342')}
                    alt={m.title}
                    mediaType="movie"
                    loading="eager"
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Next featured movie"
            onClick={goToNext}
            className="hidden sm:flex w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-surface/90 border border-white/10 text-white items-center justify-center hover:border-accent hover:text-accent transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  );
}
