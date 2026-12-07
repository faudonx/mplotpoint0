import { useState, useEffect } from 'react';
import { X, List, Star, Loader2, AlertTriangle } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { collection, query, where, getDocs, deleteDoc, doc, limit } from 'firebase/firestore';
import { tmdb, getTmdbImageUrl, getReleaseStatus } from '../lib/tmdb';
import { MediaPoster } from './MediaPoster';

export function WatchlistModal({ isOpen, onClose, onOpenDetail, onShowConfirm, onNotify }: any) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadWatchlist = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setError(false);
    try {
      const uid = auth.currentUser.uid;
      const q = query(collection(db, 'watchlist'), where('userId', '==', uid), limit(100));
      const snap = await getDocs(q);

      if (snap.empty) {
        setItems([]);
        setLoading(false);
        return;
      }

      const promises = snap.docs.map(async (docSnap) => {
        const data = docSnap.data();
        try {
          const item = await tmdb.getDetails(data.movieId, data.mediaType);
          return { ...item, docId: docSnap.id, mediaType: data.mediaType };
        } catch {
          return null;
        }
      });

      const results = await Promise.all(promises);
      setItems(results.filter(Boolean));
    } catch (e) {
      setError(true);
      handleFirestoreError(e, OperationType.LIST, 'watchlist');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadWatchlist();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleRemove = (docId: string, title: string) => {
    onShowConfirm(
      'Remove from Watchlist',
      `Are you sure you want to remove "${title}" from your watchlist?`,
      'warning',
      async () => {
        try {
          await deleteDoc(doc(db, 'watchlist', docId));
          setItems((prev) => prev.filter((item) => item.docId !== docId));
          onNotify?.(`Removed "${title}" from watchlist`, 'info');
        } catch (err) {
          onNotify?.('Failed to remove from watchlist', 'error');
          handleFirestoreError(err, OperationType.DELETE, `watchlist/${docId}`);
        }
      }
    );
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-start sm:items-center justify-center z-[11500] animate-fadeIn pt-16 sm:pt-20 pb-6 px-3 sm:px-4 overflow-y-auto"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-[1100px] max-h-[85vh] bg-modal-bg rounded-2xl p-5 sm:p-6 md:p-8 border border-white/10 relative overflow-y-auto animate-scaleIn shadow-2xl">
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold flex items-center gap-3">
            <List className="w-6 h-6 text-accent" /> My Watchlist
          </h2>
          <button
            type="button"
            aria-label="Close watchlist"
            className="text-text-secondary hover:text-white transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
            onClick={onClose}
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {loading ? (
          <div className="text-center p-12 text-text-secondary">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-accent" />
            <p className="text-sm">Loading your watchlist...</p>
          </div>
        ) : error ? (
          <div className="text-center p-12 text-text-secondary">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-accent" />
            <h3 className="text-lg font-bold mb-1 text-white">Error loading watchlist</h3>
            <p className="text-sm">Please try again later.</p>
          </div>
        ) : items.length === 0 ? (
          <div className="text-center p-14 text-text-secondary">
            <List className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <h3 className="text-lg font-bold mb-1 text-white">Your watchlist is empty</h3>
            <p className="text-sm">Start adding movies and shows to keep track of them here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {items.map((item) => {
              const title = item.title || item.name;
              const poster = getTmdbImageUrl(item.poster_path, 'w342');
              const releaseInfo = getReleaseStatus(item);
              const year = item.release_date?.slice(0, 4) || item.first_air_date?.slice(0, 4) || 'N/A';
              const rating = item.vote_average ? item.vote_average.toFixed(1) : 'N/A';

              return (
                <div
                  key={item.docId || item.id}
                  className="relative rounded-xl overflow-hidden cursor-pointer transition-transform duration-150 bg-surface border border-white/[0.08] hover:-translate-y-1 hover:border-accent/70 group flex flex-col"
                  onClick={() => {
                    onClose();
                    onOpenDetail(item.id, item.mediaType);
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Remove ${title} from watchlist`}
                    className="absolute top-1.5 right-1.5 w-9 h-9 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer opacity-100 md:opacity-0 transition-opacity duration-150 z-10 group-hover:opacity-100 hover:bg-red-500"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(item.docId, title);
                    }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="w-full aspect-[2/3] overflow-hidden bg-surface-elevated">
                    <MediaPoster src={poster} alt={title} mediaType={item.mediaType} />
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <div className="font-display text-sm font-semibold line-clamp-2 leading-snug text-white min-h-[2.45rem]">
                      {title}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-text-secondary tabular-nums">
                      <span>{year}</span>
                      <span aria-hidden="true">·</span>
                      {releaseInfo.isUnreleased ? (
                        <span className="text-accent font-semibold">Upcoming</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#ffb400] font-semibold">
                          <Star className="w-3 h-3 fill-current" /> {rating}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
