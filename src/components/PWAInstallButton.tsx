import { useState, useEffect } from 'react';
import { Download, Smartphone, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu' | 'footer';
  onActionDone?: () => void;
}

export function PWAInstallButton({ variant = 'header', onActionDone }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showIOSGuide]);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onActionDone?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonNode =
    variant === 'menu' ? (
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center justify-between px-3 min-h-[44px] rounded-lg text-sm font-medium text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2.5">
          {isIOS ? (
            <Smartphone className="w-4 h-4 text-accent shrink-0" />
          ) : (
            <Download className="w-4 h-4 text-accent shrink-0" />
          )}
          <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
        </span>
        <span className="text-xs text-accent font-semibold">App</span>
      </button>
    ) : variant === 'footer' ? (
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-accent transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
      >
        <Download className="w-3.5 h-3.5 text-accent" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleClick}
        aria-label={isIOS ? 'Install app on iOS' : 'Install MPlotPoint app'}
        className="hidden sm:inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-full bg-surface border border-white/15 hover:border-accent text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-accent" />
        <span>{isIOS ? 'Install' : 'Install App'}</span>
      </button>
    );

  return (
    <>
      {buttonNode}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[12500] flex items-center justify-center bg-black/85 p-4 animate-fadeIn"
          onClick={(e) => e.target === e.currentTarget && setShowIOSGuide(false)}
        >
          <div className="w-full max-w-sm rounded-2xl bg-modal-bg border border-white/10 p-6 shadow-2xl relative animate-scaleIn">
            <button
              type="button"
              aria-label="Close installation guide"
              onClick={() => setShowIOSGuide(false)}
              className="absolute top-3 right-3 text-text-secondary hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center text-accent mb-3">
              <Smartphone className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-white mb-1.5">
              Install MPlotPoint on iOS
            </h3>
            <p className="text-xs text-text-secondary leading-relaxed mb-4">
              Add MPlotPoint to your iPhone or iPad home screen for full-screen playback.
            </p>

            <ol className="space-y-3 text-sm text-text-secondary mb-5">
              <li className="flex items-start gap-2.5">
                <Share className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>
                  Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlusSquare className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-full bg-accent text-white text-sm font-bold hover:opacity-95 transition-opacity cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
