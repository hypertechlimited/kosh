import React, { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

export interface TooltipProps {
  text: string;
  label?: string;
  className?: string;
}

/**
 * Accessible contextual tooltip triggered by hover, focus, or tap.
 * Dismisses on Escape or outside pointer click to work cleanly across mobile, tablet, and desktop.
 */
export const Tooltip: React.FC<TooltipProps> = ({
  text,
  label = 'More info',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="w-6 h-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink-primary focus-visible:outline-2 focus-visible:outline-accent-ring transition-colors"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-60 max-w-[calc(100vw-2rem)] p-2.5 rounded-md border border-border-hairline bg-surface-panel text-xs leading-relaxed text-ink-secondary shadow-sm z-50 pointer-events-none"
        >
          {text}
        </span>
      )}
    </span>
  );
};
