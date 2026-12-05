import { useState, useRef, useEffect, type ReactNode } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
}

interface StylizedSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  prefix?: ReactNode;
  menuTitle?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  minMenuWidth?: string;
  menuFooter?: string;
}

export function StylizedSelect({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  menuTitle,
  align = 'right',
  size = 'sm',
  minMenuWidth = 'min-w-[184px]',
  menuFooter,
}: StylizedSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  const heightClass = size === 'sm' ? 'min-h-[36px] px-2.5 sm:px-3 text-xs' : 'min-h-[44px] px-4 text-sm';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`${heightClass} rounded-full border transition-colors flex items-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap select-none ${
          isOpen
            ? 'bg-surface-elevated border-accent text-white'
            : 'bg-surface-elevated border-white/10 text-white hover:border-white/25'
        }`}
      >
        {prefix && <span className="text-text-secondary flex items-center gap-1.5">{prefix}</span>}
        <span className="font-bold text-white">{selectedOption?.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-text-secondary transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute top-full mt-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${minMenuWidth} max-h-[280px] overflow-y-auto bg-surface-elevated border border-white/15 rounded-xl p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.8)] z-50 animate-slideDown`}
        >
          {menuTitle && (
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary border-b border-white/[0.06] mb-1">
              {menuTitle}
            </div>
          )}

          <div className="flex flex-col gap-0.5">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                  }}
                  className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-accent/15 text-white font-semibold'
                      : 'text-text-secondary hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-accent text-white' : 'bg-white/[0.06] text-transparent'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </span>

                  {opt.badge && (
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        isSelected
                          ? 'bg-accent/25 text-accent'
                          : 'bg-white/[0.06] text-text-secondary'
                      }`}
                    >
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {menuFooter && (
            <div className="px-2.5 pt-2 pb-1 mt-1 text-[11px] leading-snug text-text-secondary border-t border-white/[0.06]">
              {menuFooter}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
