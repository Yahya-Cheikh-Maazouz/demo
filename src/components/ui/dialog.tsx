"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

type DialogProps = {
  open: boolean;
  anchor?: HTMLElement;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Action buttons. Stacked full-width on mobile, right-aligned on desktop. */
  footer?: ReactNode;
  /** "drawer": full-height panel on the right from `lg` (details next to a calendar). */
  variant?: "modal" | "drawer";
  /**
   * A long form: the title stays visible, the page behind does not scroll. The form ends with its
   * actions in `PINNED_ACTIONS`, so that they stay visible too.
   */
  pinned?: boolean;
  className?: string;
};

/** Action bar of a `pinned` dialog, the last element of its form. */
export const PINNED_ACTIONS =
  "sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:[&>[data-ui-button]]:flex-1";

/**
 * Modal built on the native <dialog>: focus trap, Escape and inert background come for free.
 * Bottom sheet on mobile, centered panel from `sm` (or a right-hand drawer from `lg`).
 *
 * Initial focus: the element marked `data-autofocus` (e.g. the first field of a form), else the
 * browser's choice. The browser takes the first focusable area, and a body taller than the screen
 * is one (an unnamed scroller): the title then takes the focus (WAI-ARIA dialog pattern). React's
 * `autoFocus` cannot do it: it runs before showModal(), while the dialog is still hidden.
 */
export function Dialog({ open, anchor, onClose, title, description, children, footer, variant = "modal", pinned = false, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      const preferred = dialog.querySelector<HTMLElement>("[data-autofocus]");
      if (preferred) preferred.focus();
      else if (document.activeElement === bodyRef.current || document.activeElement === dialog) titleRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
    if (!open || !anchor) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const maxTop = document.documentElement.clientHeight - dialog.offsetHeight - 8;
      const maxLeft = document.documentElement.clientWidth - dialog.offsetWidth - 8;
      const below = rect.bottom + 4;
      const top = below <= maxTop ? below : rect.top - dialog.offsetHeight - 4;
      dialog.style.top = `${Math.max(8, Math.min(top, maxTop))}px`;
      dialog.style.left = `${Math.max(8, Math.min(rect.left, maxLeft))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(dialog);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      dialog.style.removeProperty("top");
      dialog.style.removeProperty("left");
    };
  }, [open, anchor]);

  // Next.js keeps the previous page mounted but hidden (<Activity>) after a navigation. A modal
  // left open there would stay in the top layer and make the new page inert. The layout cleanup
  // runs synchronously while the page is hidden or unmounted: close it right away, and reset the
  // caller's state a tick later. React's StrictMode (dev) also runs this cleanup and remounts at
  // once: the remount cancels the reset, and the [open] effect above opens the dialog again.
  const pendingReset = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    if (pendingReset.current) {
      clearTimeout(pendingReset.current);
      pendingReset.current = null;
    }
    const dialog = ref.current;
    return () => {
      if (!dialog?.open) return;
      dialog.close();
      pendingReset.current = setTimeout(() => {
        pendingReset.current = null;
        onCloseRef.current();
      }, 0);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      data-pinned={pinned || undefined}
      onCancel={(event) => {
        // React propagates `cancel` along the component tree (the DOM event does not bubble): a
        // confirmation opened from inside another dialog would close its parent too on Escape.
        event.stopPropagation();
        event.preventDefault();
        if (event.target === event.currentTarget) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "m-0 mt-auto w-full max-w-none rounded-t-3xl bg-surface p-0 text-ink shadow-raised",
        variant === "modal"
          ? "sm:m-auto sm:max-w-lg sm:rounded-3xl"
          : "sm:m-auto sm:max-w-lg sm:rounded-3xl lg:my-0 lg:mr-0 lg:ml-auto lg:h-dvh lg:max-h-dvh lg:w-[32rem] lg:max-w-none lg:rounded-r-none",
        "backdrop:bg-ink/50 backdrop:backdrop-blur-[2px]",
        "open:animate-[dialog-in_200ms_ease-out]",
        anchor && "inset-auto m-0! max-w-[calc(100%-1rem)] rounded-2xl",
        className,
      )}
    >
      <div
        ref={bodyRef}
        className={cn(
          "overflow-y-auto px-5",
          // Room for the pinned title and actions when the focus scrolls to a field.
          pinned ? "max-h-[92dvh] scroll-pt-16 scroll-pb-20 overscroll-contain" : "max-h-[85dvh] pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]",
          variant === "drawer" && "lg:flex lg:h-full lg:max-h-none lg:flex-col",
        )}
      >
        <div className={cn("flex items-start justify-between gap-4", pinned && "sticky top-0 z-20 -mx-5 border-b border-line bg-surface px-5 pt-4 pb-3")}>
          <div className="min-w-0">
            <h2 ref={titleRef} id={titleId} tabIndex={-1} className="rounded-md text-lg font-bold text-ink">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 text-sm text-ink-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-subtle hover:text-ink"
            aria-label="Fermer"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children && <div className={cn("mt-4 staff:lg:mt-3", variant === "drawer" && "lg:flex-1")}>{children}</div>}
        {footer && <div className="mt-6 staff:lg:mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </dialog>
  );
}
