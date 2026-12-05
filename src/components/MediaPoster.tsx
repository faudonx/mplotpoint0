import { useState } from 'react';
import { Film, Tv } from 'lucide-react';

interface MediaPosterProps {
  src: string | null | undefined;
  alt: string;
  mediaType?: 'movie' | 'tv' | string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function MediaPoster({
  src,
  alt,
  mediaType = 'movie',
  className = '',
  loading = 'lazy',
  fetchPriority = 'auto',
}: MediaPosterProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-[#121c2d] via-[#0c131f] to-[#050a10] flex flex-col items-center justify-center p-3 text-center select-none ${className}`}
        aria-label={alt}
      >
        {mediaType === 'tv' ? (
          <Tv className="w-7 h-7 text-text-secondary/50 mb-2 shrink-0" />
        ) : (
          <Film className="w-7 h-7 text-text-secondary/50 mb-2 shrink-0" />
        )}
        <span className="text-xs font-medium text-text-secondary line-clamp-2 leading-snug">
          {alt || 'Poster unavailable'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover block ${className}`}
    />
  );
}
