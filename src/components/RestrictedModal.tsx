import { useEffect } from 'react';
import { Lock, X } from 'lucide-react';

export function RestrictedModal({ isOpen, message, onClose, onLogin }: any) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-center justify-center z-[11500] animate-fadeIn p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-modal-bg border border-white/10 rounded-2xl p-6 sm:p-7 max-w-[380px] w-full text-center animate-scaleIn relative shadow-2xl">
        <button
          type="button"
          aria-label="Close modal"
          onClick={onClose}
          className="absolute top-2.5 right-2.5 text-text-secondary hover:text-white min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <Lock className="w-10 h-10 text-accent mx-auto mb-3 mt-2" />
        <h3 className="font-display text-xl font-bold mb-2">Account Required</h3>
        <p className="text-sm text-text-secondary mb-6 leading-relaxed">
          {message || 'Sign in or create a free account to like, comment, and save titles to your watchlist.'}
        </p>
        <button
          type="button"
          className="bg-accent text-white px-7 min-h-[44px] rounded-full font-bold text-sm cursor-pointer transition-opacity duration-150 hover:opacity-95 w-full"
          onClick={onLogin}
        >
          Login / Register
        </button>
      </div>
    </div>
  );
}
