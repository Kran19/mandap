'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface PremiumModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  preventClose?: boolean;
  children: React.ReactNode;
}

export function PremiumModal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-md',
  preventClose = false,
  children,
}: PremiumModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !preventClose) {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, preventClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventClose) {
          onClose();
        }
      }}
    >
      <div
        className={`relative w-full ${maxWidthClass} overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/10 animate-in zoom-in-95 fade-in duration-150 max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/90 to-white px-6 py-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {icon && <div className="shrink-0 mt-0.5">{icon}</div>}
            <div className="min-w-0">
              <h2
                id="premium-modal-title"
                className="text-base font-semibold tracking-tight text-slate-900"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500 break-words">{subtitle}</p>
              )}
            </div>
          </div>
          {!preventClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
