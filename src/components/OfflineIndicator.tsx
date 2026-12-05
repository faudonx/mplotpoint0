import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[12900] flex items-center gap-2 rounded-full bg-surface-elevated border border-amber-400/35 px-3.5 py-2 text-xs font-medium text-white shadow-[0_12px_30px_rgba(0,0,0,0.65)] animate-slideDown"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline — Cached browsing active</span>
    </div>
  );
}
