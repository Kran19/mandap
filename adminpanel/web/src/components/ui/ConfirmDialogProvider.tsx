'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Trash2, X } from 'lucide-react';

export type DialogTone = 'primary' | 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

export interface AlertOptions {
  title: string;
  message: string;
  okLabel?: string;
  tone?: DialogTone;
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  showAlert: (options: AlertOptions) => Promise<void>;
}

interface ActiveDialog {
  kind: 'confirm' | 'alert';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: DialogTone;
  resolve: (value: boolean) => void;
}

const ConfirmDialogContext = createContext<DialogContextValue | null>(null);

const TONE_STYLES: Record<
  DialogTone,
  { badgeBg: string; iconColor: string; buttonCls: string; accentBar: string }
> = {
  danger: {
    badgeBg: 'bg-red-50 ring-1 ring-red-200/80',
    iconColor: 'text-red-600',
    buttonCls: 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500 text-white shadow-sm shadow-red-600/20',
    accentBar: 'from-red-500 to-rose-600',
  },
  warning: {
    badgeBg: 'bg-amber-50 ring-1 ring-amber-200/80',
    iconColor: 'text-amber-600',
    buttonCls: 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500 text-white shadow-sm shadow-amber-600/20',
    accentBar: 'from-amber-500 to-orange-500',
  },
  primary: {
    badgeBg: 'bg-indigo-50 ring-1 ring-indigo-200/80',
    iconColor: 'text-indigo-600',
    buttonCls: 'bg-indigo-600 hover:bg-indigo-700 focus-visible:ring-indigo-500 text-white shadow-sm shadow-indigo-600/20',
    accentBar: 'from-indigo-500 to-violet-600',
  },
  info: {
    badgeBg: 'bg-blue-50 ring-1 ring-blue-200/80',
    iconColor: 'text-blue-600',
    buttonCls: 'bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500 text-white shadow-sm shadow-blue-600/20',
    accentBar: 'from-blue-500 to-indigo-600',
  },
  success: {
    badgeBg: 'bg-emerald-50 ring-1 ring-emerald-200/80',
    iconColor: 'text-emerald-600',
    buttonCls: 'bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500 text-white shadow-sm shadow-emerald-600/20',
    accentBar: 'from-emerald-500 to-teal-600',
  },
};

function renderToneIcon(tone: DialogTone, title: string) {
  const cls = `h-5 w-5 ${TONE_STYLES[tone].iconColor}`;
  if (tone === 'danger' && /delete|remove|archive/i.test(title)) {
    return <Trash2 className={cls} aria-hidden="true" />;
  }
  if (tone === 'danger') {
    return <ShieldAlert className={cls} aria-hidden="true" />;
  }
  if (tone === 'warning') {
    return <AlertTriangle className={cls} aria-hidden="true" />;
  }
  if (tone === 'success') {
    return <CheckCircle2 className={cls} aria-hidden="true" />;
  }
  return <Info className={cls} aria-hidden="true" />;
}

export function ConfirmDialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  const settle = useCallback((accepted: boolean) => {
    setDialog((current) => {
      if (current) {
        current.resolve(accepted);
      }
      return null;
    });
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setDialog((prev) => {
        if (prev) prev.resolve(false);
        return {
          kind: 'confirm',
          title: options.title,
          message: options.message,
          confirmLabel: options.confirmLabel || 'Confirm',
          cancelLabel: options.cancelLabel || 'Cancel',
          tone: options.tone || 'primary',
          resolve,
        };
      });
    });
  }, []);

  const showAlert = useCallback((options: AlertOptions): Promise<void> => {
    return new Promise<void>((resolve) => {
      setDialog((prev) => {
        if (prev) prev.resolve(false);
        return {
          kind: 'alert',
          title: options.title,
          message: options.message,
          confirmLabel: options.okLabel || 'OK',
          cancelLabel: '',
          tone: options.tone || 'info',
          resolve: () => resolve(),
        };
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    confirmButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, settle]);

  const toneStyle = dialog ? TONE_STYLES[dialog.tone] : TONE_STYLES.primary;

  return (
    <ConfirmDialogContext.Provider value={{ confirm, showAlert }}>
      {children}

      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          aria-describedby="confirm-dialog-message"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              settle(false);
            }
          }}
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/10 animate-in zoom-in-95 fade-in duration-150">
            <div className={`h-1 w-full bg-gradient-to-r ${toneStyle.accentBar}`} />

            <button
              type="button"
              onClick={() => settle(false)}
              aria-label="Close dialog"
              className="absolute right-3.5 top-3.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="px-6 pt-6 pb-5">
              <div className="flex items-start gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${toneStyle.badgeBg}`}
                >
                  {renderToneIcon(dialog.tone, dialog.title)}
                </div>

                <div className="min-w-0 flex-1 pr-5">
                  <h3
                    id="confirm-dialog-title"
                    className="text-base font-semibold tracking-tight text-slate-900"
                  >
                    {dialog.title}
                  </h3>
                  <p
                    id="confirm-dialog-message"
                    className="mt-1.5 text-sm leading-relaxed text-slate-600"
                  >
                    {dialog.message}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/80 px-6 py-3.5">
              {dialog.kind === 'confirm' && (
                <button
                  type="button"
                  onClick={() => settle(false)}
                  className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {dialog.cancelLabel}
                </button>
              )}
              <button
                ref={confirmButtonRef}
                type="button"
                onClick={() => settle(true)}
                className={`rounded-xl px-4 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 transition-all cursor-pointer ${toneStyle.buttonCls}`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) {
    return {
      confirm: async (options: ConfirmOptions) =>
        typeof window !== 'undefined' ? window.confirm(options.message) : false,
      showAlert: async (options: AlertOptions) => {
        if (typeof window !== 'undefined') window.alert(options.message);
      },
    };
  }
  return ctx;
}
