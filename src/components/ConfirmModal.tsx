import { useEffect } from 'react';
import { AlertTriangle, CheckCircle, XCircle, HelpCircle } from 'lucide-react';

export function ConfirmModal({ isOpen, title, message, type, onConfirm, onCancel }: any) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const getIcon = () => {
    switch (type) {
      case 'warning':
        return <AlertTriangle className="w-10 h-10 text-[#ffa500] mb-3 mx-auto" />;
      case 'success':
        return <CheckCircle className="w-10 h-10 text-[#4caf50] mb-3 mx-auto" />;
      case 'error':
        return <XCircle className="w-10 h-10 text-[#ff6b6b] mb-3 mx-auto" />;
      default:
        return <HelpCircle className="w-10 h-10 text-accent mb-3 mx-auto" />;
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-[12000] animate-fadeIn p-4"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="bg-modal-bg border border-white/10 rounded-2xl p-7 max-w-[390px] w-full text-center animate-scaleIn shadow-2xl">
        {getIcon()}
        <h3 className="font-display text-xl font-bold mb-2">{title}</h3>
        <p className="text-text-secondary text-sm mb-6 leading-relaxed">{message}</p>
        <div className="flex gap-3 justify-center">
          <button
            type="button"
            className="px-6 py-2.5 rounded-full border border-white/15 bg-transparent text-white text-sm font-semibold cursor-pointer transition-colors hover:bg-white/5"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="px-6 py-2.5 rounded-full bg-accent text-white text-sm font-semibold cursor-pointer transition-opacity hover:opacity-95"
            onClick={onConfirm}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
