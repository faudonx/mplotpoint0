export interface StreamServer {
  id: string;
  label: string;
  badge: string;
  supportsTelemetry: boolean;
}

export type QualityPreset = 'auto' | 'high' | 'saver';

export interface EmbedTelemetryEvent {
  eventType: 'play' | 'pause' | 'seeked' | 'ended' | 'timeupdate';
  currentTime?: number;
  duration?: number;
  season?: number;
  episode?: number;
}

export const STREAM_SERVERS: StreamServer[] = [
  { id: 'vidlink.pro', label: 'Server 1', badge: 'Fast', supportsTelemetry: true },
  { id: 'vidfast.vc', label: 'Server 2', badge: 'HD', supportsTelemetry: true },
  { id: 'vidnest.fun', label: 'Server 3', badge: 'Clean', supportsTelemetry: false },
  { id: 'viduki.net', label: 'Server 4', badge: 'Multi', supportsTelemetry: false },
  { id: '2embed.cc', label: 'Backup', badge: 'Ads', supportsTelemetry: false },
];

export const ANIME_STREAM_SERVERS: StreamServer[] = [
  { id: 'vidsrc.cc', label: 'Server 1', badge: 'Anime Fast (Sub/Dub)', supportsTelemetry: false },
  { id: 'multiembed.mov', label: 'Server 2', badge: 'Kwik/Gogo Mirror', supportsTelemetry: false },
  { id: 'embed.su', label: 'Server 3', badge: 'Anime HD', supportsTelemetry: false },
  { id: 'vidlink.pro', label: 'Server 4', badge: 'VidLink Pro', supportsTelemetry: true },
  { id: 'smashystream.com', label: 'Server 5', badge: 'Smashy Backup', supportsTelemetry: false },
];

export const QUALITY_PRESET_OPTIONS: {
  value: QualityPreset;
  label: string;
  badge: string;
}[] = [
  { value: 'auto', label: 'Auto', badge: 'Adaptive' },
  { value: 'high', label: 'High', badge: 'HD' },
  { value: 'saver', label: 'Saver', badge: 'Low Data' },
];

const TRUSTED_EMBED_ORIGINS = new Set([
  'https://vidlink.pro',
  'https://www.vidlink.pro',
  'https://vidfast.vc',
  'https://www.vidfast.vc',
  'https://vidfast.pro',
  'https://www.vidfast.pro',
  'https://vidnest.fun',
  'https://www.vidnest.fun',
  'https://viduki.net',
  'https://www.viduki.net',
  'https://2embed.cc',
  'https://www.2embed.cc',
  'https://vidsrc.cc',
  'https://www.vidsrc.cc',
  'https://vidsrc.xyz',
  'https://www.vidsrc.xyz',
  'https://multiembed.mov',
  'https://www.multiembed.mov',
  'https://embed.su',
  'https://www.embed.su',
  'https://player.smashystream.com',
  'https://embed.smashystream.com',
]);

export function normalizeQualityPreset(raw: string | null | undefined): QualityPreset {
  if (raw === 'auto' || raw === 'high' || raw === 'saver') return raw;
  if (raw === '2160' || raw === '1080' || raw === '720') return 'high';
  if (raw === '480' || raw === '360') return 'saver';
  return 'auto';
}

export function getQualityPresetLabel(preset: QualityPreset): string {
  if (preset === 'high') return 'High (HD)';
  if (preset === 'saver') return 'Data Saver';
  return 'Auto';
}

export function buildEmbedUrl({
  source,
  mediaType,
  tmdbId,
  season,
  episode,
  startAtSeconds = 0,
}: {
  source: string;
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  season: number;
  episode: number;
  startAtSeconds?: number;
}): string {
  const seek = startAtSeconds > 10 ? Math.floor(startAtSeconds) : 0;

  if (source === 'vidsrc.cc') {
    const base =
      mediaType === 'movie'
        ? `https://vidsrc.cc/v2/embed/movie/${tmdbId}`
        : `https://vidsrc.cc/v2/embed/tv/${tmdbId}/${season}/${episode}`;
    return seek > 0 ? `${base}?t=${seek}` : base;
  }

  if (source === 'multiembed.mov') {
    const base =
      mediaType === 'movie'
        ? `https://multiembed.mov/?video_id=${tmdbId}&tmdb=1`
        : `https://multiembed.mov/?video_id=${tmdbId}&tmdb=1&s=${season}&e=${episode}`;
    return seek > 0 ? `${base}&t=${seek}` : base;
  }

  if (source === 'embed.su') {
    const base =
      mediaType === 'movie'
        ? `https://embed.su/embed/movie/${tmdbId}`
        : `https://embed.su/embed/tv/${tmdbId}/${season}/${episode}`;
    return seek > 0 ? `${base}?t=${seek}` : base;
  }

  if (source === 'smashystream.com') {
    const base =
      mediaType === 'movie'
        ? `https://player.smashystream.com/playere.php?tmdb=${tmdbId}`
        : `https://player.smashystream.com/playere.php?tmdb=${tmdbId}&season=${season}&episode=${episode}`;
    return seek > 0 ? `${base}&t=${seek}` : base;
  }

  if (source === 'vidfast.vc') {
    const base =
      mediaType === 'movie'
        ? `https://vidfast.vc/movie/${tmdbId}?theme=ff4500&nextButton=false&autoNext=false`
        : `https://vidfast.vc/tv/${tmdbId}/${season}/${episode}?theme=ff4500&nextButton=false&autoNext=false`;
    return seek > 0 ? `${base}&startAt=${seek}` : base;
  }

  if (source === 'vidnest.fun') {
    const base =
      mediaType === 'movie'
        ? `https://vidnest.fun/movie/${tmdbId}`
        : `https://vidnest.fun/tv/${tmdbId}/${season}/${episode}`;
    return seek > 0 ? `${base}?t=${seek}` : base;
  }

  if (source === 'viduki.net') {
    const base =
      mediaType === 'movie'
        ? `https://www.viduki.net/1/movie/${tmdbId}?color=ff4500`
        : `https://www.viduki.net/1/tv/${tmdbId}/${season}/${episode}?color=ff4500`;
    return seek > 0 ? `${base}&t=${seek}` : base;
  }

  if (source === '2embed.cc') {
    const base =
      mediaType === 'movie'
        ? `https://www.2embed.cc/embed/${tmdbId}`
        : `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`;
    if (seek > 0) {
      return `${base}${base.includes('?') ? '&' : '?'}t=${seek}`;
    }
    return base;
  }

  // Default: vidlink.pro (multi-button default controller with brand orange theme & poster preview)
  const vidlinkBase =
    mediaType === 'movie'
      ? `https://vidlink.pro/movie/${tmdbId}?primaryColor=ff4500&secondaryColor=1e293b&iconColor=ff4500&icons=default&poster=true&title=false&autoplay=false`
      : `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?primaryColor=ff4500&secondaryColor=1e293b&iconColor=ff4500&icons=default&poster=true&title=false&autoplay=false&nextbutton=true`;
  return seek > 0 ? `${vidlinkBase}&start=${seek}&t=${seek}` : vidlinkBase;
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function normalizeEventName(raw: unknown): EmbedTelemetryEvent['eventType'] | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.toLowerCase();
  if (lower === 'play' || lower === 'playing') return 'play';
  if (lower === 'pause' || lower === 'paused') return 'pause';
  if (lower === 'seeked' || lower === 'seek') return 'seeked';
  if (lower === 'ended' || lower === 'complete' || lower === 'completed') return 'ended';
  if (lower === 'timeupdate' || lower === 'progress') return 'timeupdate';
  return null;
}

export function parseEmbedTelemetry(
  event: MessageEvent,
  expectedTmdbId: number
): EmbedTelemetryEvent | null {
  if (!event.origin || !TRUSTED_EMBED_ORIGINS.has(event.origin)) {
    return null;
  }

  let payload: any = event.data;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }

  if (!payload || typeof payload !== 'object') return null;

  // Format 1: VidLink PLAYER_EVENT { type: 'PLAYER_EVENT', data: { event, currentTime, duration, tmdbId } }
  if (payload.type === 'PLAYER_EVENT' && payload.data && typeof payload.data === 'object') {
    const d = payload.data;
    const msgId = toFiniteNumber(d.tmdbId ?? d.id);
    if (msgId && msgId !== expectedTmdbId) return null;

    const eventType = normalizeEventName(d.event);
    if (!eventType) return null;

    return {
      eventType,
      currentTime: toFiniteNumber(d.currentTime ?? d.time),
      duration: toFiniteNumber(d.duration),
      season: toFiniteNumber(d.season),
      episode: toFiniteNumber(d.episode),
    };
  }

  // Format 2: VidLink MEDIA_DATA { type: 'MEDIA_DATA', data: { [id]: { progress: { watched, duration } } } }
  if (payload.type === 'MEDIA_DATA' && payload.data && typeof payload.data === 'object') {
    const record = payload.data[String(expectedTmdbId)] || payload.data;
    const progress = record?.progress;
    if (progress && typeof progress === 'object') {
      const watched = toFiniteNumber(progress.watched ?? progress.currentTime);
      const duration = toFiniteNumber(progress.duration);
      if (watched !== undefined || duration !== undefined) {
        return {
          eventType: 'timeupdate',
          currentTime: watched,
          duration,
        };
      }
    }
    return null;
  }

  // Format 3: Direct / VidFast flat payload { event | type, currentTime, duration, tmdbId }
  const directBody = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const msgId = toFiniteNumber(directBody.tmdbId ?? directBody.id);
  if (msgId && msgId !== expectedTmdbId) return null;

  const eventType = normalizeEventName(directBody.event ?? payload.event ?? payload.type);
  if (!eventType) return null;

  return {
    eventType,
    currentTime: toFiniteNumber(directBody.currentTime ?? directBody.time),
    duration: toFiniteNumber(directBody.duration),
    season: toFiniteNumber(directBody.season),
    episode: toFiniteNumber(directBody.episode),
  };
}
