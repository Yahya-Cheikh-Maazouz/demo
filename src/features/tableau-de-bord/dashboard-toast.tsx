"use client";

import Link from "next/link";
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarSearch, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";

export type DashboardToastInput = {
  message: string;
  /** « Voir sur le planning »: the planning's day view with the RDV outlined. */
  planningHref?: string;
};

type Toast = DashboardToastInput & { id: number };

const ToastContext = createContext<(toast: DashboardToastInput) => void>(() => {});

/** Shows a confirmation of the dashboard (after a booking or an action of the lesson sheet). */
export const useDashboardToast = () => use(ToastContext);

/** How long a confirmation stays when nobody points at it or focuses it. */
const VISIBLE_MS = 12_000;

/**
 * The dashboard's confirmations (D6): a message floating at the bottom of the screen (above the
 * phone tab bar), with « Voir sur le planning » when the RDV still exists. It stays while the
 * pointer or the focus is on it. When the element that had the focus is gone (the RDV left the
 * day, or was deleted), the focus goes to the message so it is not lost on <body>.
 */
export function DashboardToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [held, setHeld] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const show = useCallback((next: DashboardToastInput) => {
    setToast((previous) => ({ ...next, id: (previous?.id ?? 0) + 1 }));
  }, []);

  // The page refreshes after the action: once it settled, rescue a focus left on <body>.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body) boxRef.current?.focus();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(() => setToast(null), VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [toast, held]);

  return (
    <ToastContext value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 empty:hidden sm:px-6 lg:bottom-6 lg:justify-end lg:px-8"
      >
        {toast && (
          <div
            key={toast.id}
            ref={boxRef}
            tabIndex={-1}
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setToast(null);
            }}
            className="pointer-events-auto w-full max-w-md rounded-2xl shadow-raised outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <Alert
              tone="success"
              title={toast.message}
              action={
                <>
                  {toast.planningHref && (
                    <Link href={toast.planningHref} className={buttonStyles({ variant: "secondary", size: "sm" })}>
                      <CalendarSearch className="size-4" aria-hidden />
                      Voir sur le planning
                    </Link>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setToast(null)} icon={<X className="size-4" aria-hidden />}>
                    Fermer<span className="sr-only"> le message</span>
                  </Button>
                </>
              }
            />
          </div>
        )}
      </div>
    </ToastContext>
  );
}
