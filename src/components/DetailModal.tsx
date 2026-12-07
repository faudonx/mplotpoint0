import { useState, useEffect, useRef } from 'react';
import { X, Star, Heart, Plus, Play, Check, ExternalLink, Clock, PlayCircle, Share2 } from 'lucide-react';
import { tmdb, getTmdbImageUrl, getReleaseStatus, getYoutubeTrailerKey } from '../lib/tmdb';
import { jikan } from '../lib/jikan';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { MediaPoster } from './MediaPoster';
import { buildShareUrl } from '../lib/watchHistory';

export function DetailModal({
  isOpen,
  user,
  onClose,
  movieId,
  mediaType,
  detailOptions,
  onWatchNow,
  onShowConfirm,
  onShowRestricted,
  onNotify,
}: any) {
  const [item, setItem] = useState<any>(null);
  const [jikanData, setJikanData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [userLiked, setUserLiked] = useState(false);
  const [inWatchlist, setInWatchlist] = useState(false);
  const trailerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !movieId || !mediaType) return;
    let cancelled = false;

    const loadDetails = async () => {
      setLoading(true);
      setItem(null);
      setJikanData(null);
      setUserLiked(false);
      setInWatchlist(false);
      try {
        let data: any = null;
        const isJikanOnly = Boolean(detailOptions?.jikanOnly);

        if (!isJikanOnly) {
          try {
            data = await tmdb.getDetails(movieId, mediaType);
            if (!cancelled) setItem(data);
          } catch (tmdbErr) {
            console.warn('TMDB fetch failed, checking Jikan fallback...', tmdbErr);
          }
        }

        // Only query Jikan when item is actually anime/animation or explicitly MAL-linked
        const isAnimation =
          Boolean(detailOptions?.malId) ||
          isJikanOnly ||
          (data?.genres?.some((g: any) => g.id === 16) &&
            (data?.original_language === 'ja' || data?.origin_country?.includes('JP')));

        if (isAnimation) {
          try {
            const resolvedMalId =
              detailOptions?.malId ||
              (data?.title || data?.name
                ? await jikan.findMalId(
                    data.title || data.name,
                    (data.release_date || data.first_air_date)?.slice(0, 4)
                  )
                : isJikanOnly
                ? movieId
                : null);

            if (resolvedMalId) {
              const jData = await jikan.getAnimeDetails(resolvedMalId);
              if (!cancelled && jData) setJikanData(jData);
            }
          } catch (jikanErr) {
            console.warn('Optional Jikan enrichment skipped:', jikanErr);
          }
        }

        if (auth.currentUser && !cancelled) {
          const uid = auth.currentUser.uid;
          try {
            const [likeDoc, watchlistDoc] = await Promise.all([
              getDoc(doc(db, 'likes', `${uid}_${mediaType}_${movieId}`)),
              getDoc(doc(db, 'watchlist', `${uid}_${mediaType}_${movieId}`)),
            ]);
            if (!cancelled) {
              setUserLiked(likeDoc.exists());
              setInWatchlist(watchlistDoc.exists());
            }
          } catch (fsErr) {
            handleFirestoreError(
              fsErr,
              OperationType.GET,
              `likes/${uid}_${mediaType}_${movieId}`
            );
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadDetails();
    return () => {
      cancelled = true;
    };
  }, [isOpen, movieId, mediaType, detailOptions, user?.uid]);

  if (!isOpen) return null;

  const handleLike = async () => {
    if (!auth.currentUser) {
      onShowRestricted?.('Sign in to like movies and shows.');
      return;
    }
    const uid = auth.currentUser.uid;
    const likePath = `likes/${uid}_${mediaType}_${movieId}`;
    const likeRef = doc(db, 'likes', `${uid}_${mediaType}_${movieId}`);

    try {
      if (userLiked) {
        await deleteDoc(likeRef);
        setUserLiked(false);
        onNotify?.('Removed from liked titles', 'info');
      } else {
        await setDoc(likeRef, { userId: uid, movieId, mediaType, timestamp: serverTimestamp() });
        setUserLiked(true);
        onNotify?.('Added to liked titles', 'success');
      }
    } catch (err) {
      onNotify?.('Could not update like status', 'error');
      handleFirestoreError(err, userLiked ? OperationType.DELETE : OperationType.CREATE, likePath);
    }
  };

  const handleWatchlist = async () => {
    if (!auth.currentUser) {
      onShowRestricted?.('Sign in to save titles to your personal watchlist.');
      return;
    }
    const uid = auth.currentUser.uid;
    const watchlistPath = `watchlist/${uid}_${mediaType}_${movieId}`;
    const watchlistRef = doc(db, 'watchlist', `${uid}_${mediaType}_${movieId}`);
    const title = item?.title || item?.name || jikanData?.title || 'this title';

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
          } catch (err) {
            onNotify?.('Failed to update watchlist', 'error');
            handleFirestoreError(err, OperationType.DELETE, watchlistPath);
          }
        }
      );
    } else {
      try {
        await setDoc(watchlistRef, { userId: uid, movieId, mediaType, addedAt: serverTimestamp() });
        setInWatchlist(true);
        onNotify?.('Added to your watchlist', 'success');
      } catch (err) {
        onNotify?.('Failed to add to watchlist', 'error');
        handleFirestoreError(err, OperationType.CREATE, watchlistPath);
      }
    }
  };

  const handleShare = async () => {
    const targetId = item?.id || movieId;
    if (!targetId) return;
    const shareUrl = buildShareUrl(mediaType, targetId);
    const shareTitle = item?.title || item?.name || jikanData?.title || 'MPlotPoint';
    const shareText = `Watch ${shareTitle} on MPlotPoint`;
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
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

  const trailerKey = getYoutubeTrailerKey(item, jikanData);
  const releaseInfo = getReleaseStatus(item || jikanData);

  const displayTitle = item?.title || item?.name || jikanData?.title_english || jikanData?.title || 'Unknown Title';
  const displayYear = (item?.release_date || item?.first_air_date || jikanData?.aired?.from)?.slice(0, 4);
  const displayOverview =
    item?.overview || jikanData?.synopsis || 'No synopsis available for this title.';
  const displayPoster = item?.poster_path
    ? getTmdbImageUrl(item.poster_path, 'w500')
    : jikanData?.images?.jpg?.large_image_url;
  const displayRating = item?.vote_average || jikanData?.score;
  const displayStatus = releaseInfo.statusText;
  const displayGenres =
    item?.genres?.map((g: any) => g.name) || jikanData?.genres?.map((g: any) => g.name);

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-start md:items-center justify-center z-[11500] animate-fadeIn overflow-y-auto pt-16 sm:pt-20 pb-8 px-3 sm:px-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full h-auto md:max-h-[90vh] overflow-y-auto md:max-w-[640px] lg:max-w-[1060px] bg-modal-bg rounded-2xl border border-white/10 relative animate-scaleIn scrollbar-hide p-4 sm:p-6 md:p-8 shadow-2xl">
        <button
          type="button"
          aria-label="Close details"
          className="absolute top-2.5 right-2.5 z-50 text-text-secondary hover:text-white transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
          onClick={onClose}
        >
          <X className="w-6 h-6" />
        </button>

        {loading ? (
          <div className="flex items-center justify-center min-h-[280px] text-text-secondary">
            <div className="animate-spin w-8 h-8 border-4 border-accent border-t-transparent rounded-full" />
          </div>
        ) : item || jikanData ? (
          <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 lg:items-start">
            <div className="flex-1 flex flex-col gap-5">
              <div className="flex gap-3.5 sm:gap-6">
                <div className="w-[34%] sm:w-[36%] max-w-[180px] shrink-0">
                  <div className="aspect-[2/3] rounded-xl overflow-hidden border border-white/10 bg-surface">
                    <MediaPoster src={displayPoster} alt={displayTitle} mediaType={mediaType} loading="eager" />
                  </div>
                </div>

                <div className="flex-1 flex flex-col justify-between py-0.5 min-w-0">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl md:text-2xl font-extrabold leading-tight text-white line-clamp-2 pr-8">
                      {displayTitle}{' '}
                      {displayYear && (
                        <span className="text-text-secondary font-normal tabular-nums">({displayYear})</span>
                      )}
                    </h2>

                    <div className="mt-2.5 space-y-1 text-xs sm:text-sm text-text-secondary">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="opacity-70">Status:</span>
                        <span className={releaseInfo.isUnreleased ? 'text-accent font-semibold' : 'text-white/90'}>
                          {displayStatus}
                        </span>
                        {releaseInfo.isUnreleased && releaseInfo.formattedDate && (
                          <span className="text-text-secondary tabular-nums">
                            · Releases {releaseInfo.formattedDate}
                          </span>
                        )}
                      </div>
                      {displayRating ? (
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <Star className="w-4 h-4 text-[#ffb400] fill-current" />
                          <span className="font-bold text-white">{displayRating.toFixed(1)}</span>
                        </div>
                      ) : null}
                      {displayGenres && displayGenres.length > 0 && (
                        <div className="flex items-center gap-2 truncate">
                          <span className="opacity-70">Genre:</span>
                          <span className="text-white/90 truncate">{displayGenres.slice(0, 3).join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-4 flex-wrap">
                    {releaseInfo.isUnreleased ? (
                      <>
                        {trailerKey ? (
                          <button
                            type="button"
                            className="bg-accent text-white px-4 sm:px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
                            onClick={() => trailerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                          >
                            <PlayCircle className="w-4 h-4" /> Watch Trailer
                          </button>
                        ) : null}
                        <span className="bg-white/5 border border-white/10 text-text-secondary px-4 min-h-[44px] rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                          {releaseInfo.formattedDate ? `Releases ${releaseInfo.formattedDate}` : 'Not Yet Released'}
                        </span>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="bg-accent text-white px-4 sm:px-5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
                        onClick={() => {
                          onClose();
                          const watchItem = item || {
                            ...jikanData,
                            id: jikanData.mal_id,
                            title: jikanData.title,
                            poster_path: jikanData.images?.jpg?.large_image_url,
                            mal_id: jikanData.mal_id,
                          };
                          onWatchNow(watchItem, mediaType);
                        }}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" /> Watch Now
                      </button>
                    )}

                    <button
                      type="button"
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                        userLiked ? 'text-accent bg-accent/15' : 'text-white/75 bg-white/5 hover:bg-white/10'
                      }`}
                      onClick={handleLike}
                      title="Like"
                      aria-label="Like title"
                    >
                      <Heart className={`w-4 h-4 ${userLiked ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                        inWatchlist ? 'text-accent bg-accent/15' : 'text-white/75 bg-white/5 hover:bg-white/10'
                      }`}
                      onClick={handleWatchlist}
                      title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                      aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                    >
                      {inWatchlist ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white/75 bg-white/5 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      onClick={handleShare}
                      title="Share"
                      aria-label="Share title"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/10 pt-4">
                <h3 className="text-xs font-bold mb-2 text-text-secondary uppercase tracking-wider">Synopsis</h3>
                <p className="text-text-secondary text-sm leading-relaxed">{displayOverview}</p>
              </div>

              {jikanData?.streaming && jikanData.streaming.length > 0 && (
                <div className="border-t border-white/10 pt-4">
                  <h3 className="text-xs font-bold mb-3 text-text-secondary uppercase tracking-wider">
                    Official Streaming
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {jikanData.streaming.map((s: any, idx: number) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-surface border border-white/10 px-3 py-1.5 rounded-lg text-xs font-medium text-white/85 hover:border-accent hover:text-white transition-colors flex items-center gap-1.5"
                      >
                        {s.name} <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {trailerKey && (
              <div ref={trailerRef} className="lg:w-[440px] lg:shrink-0 flex flex-col gap-3">
                <h3 className="text-xs font-bold text-text-secondary uppercase tracking-wider">Trailer</h3>
                <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-white/10 bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${trailerKey}?rel=0&modestbranding=1`}
                    allowFullScreen
                    title={`${displayTitle} Trailer`}
                    className="absolute inset-0 w-full h-full border-none"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center min-h-[260px] text-red-400 text-sm">
            Failed to load content details. Please try again.
          </div>
        )}
      </div>
    </div>
  );
}
