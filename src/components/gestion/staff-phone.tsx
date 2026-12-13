"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, Clock3, FolderOpen, History, Phone, PhoneCall, PhoneOff, X } from "lucide-react";

export type IncomingCallPreview = {
  id: string;
  name: string;
  initials: string;
  phone: string;
  permit: string;
  nextLesson: string | null;
  dueLabel: string | null;
  dueTone: boolean;
};

/** Header shortcut showing the incoming-call preview used in the client reference. */
export function StaffPhone({ student }: { student: IncomingCallPreview | null }) {
  const [open, setOpen] = useState(false);
  const [callState, setCallState] = useState<"incoming" | "connected" | "declined">("incoming");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const tel = student?.phone.replace(/[^\d+]/g, "") ?? "";
  const statusLabel = callState === "connected" ? "Aperçu d’appel · connecté" : callState === "declined" ? "Appel refusé · aperçu" : "Appel entrant · aperçu";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Ouvrir l’aperçu d’appel entrant"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Aperçu d’appel entrant"
        onClick={() => {
          if (!open) setCallState("incoming");
          setOpen((value) => !value);
        }}
        className="relative flex size-11 items-center justify-center rounded-xl border-0 bg-transparent p-0 text-ink-muted shadow-none transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20"
      >
        <Phone className="size-6 text-brand" strokeWidth={1.9} aria-hidden />
        <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full border border-canvas bg-[#12A66A]" />
      </button>

      {open && (
        <section
          role="dialog"
          aria-label="Aperçu d’appel entrant"
          className="absolute top-full right-0 z-50 mt-2 w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-[#D8E6DF] bg-white shadow-[0_20px_60px_-18px_rgba(18,40,34,0.3)]"
        >
          <header className="flex items-center justify-between gap-3 border-b border-[#D6F3E2] bg-[#ECFDF3] px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="relative flex size-2.5 shrink-0">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#12A66A]/40 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2.5 rounded-full bg-[#12A66A]" />
              </span>
              <span className="truncate text-sm font-bold text-ink">{student ? statusLabel : "Aucun appel entrant"}</span>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-white/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35">
              <X className="size-4" aria-hidden />
            </button>
          </header>

          {student ? (
            <>
              <div className="space-y-3 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand text-base font-bold text-on-brand ring-4 ring-[#E7F5EC]">
                    {student.initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-[15px] font-bold text-ink">{student.name}</h2>
                      <span className="rounded-full bg-[#E7F5EC] px-2 py-0.5 text-[10px] font-semibold text-[#087443]">Élève</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">{student.permit} · Dossier élève</p>
                    <a href={`tel:${tel}`} className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-brand">
                      <Phone className="size-3.5" aria-hidden />{student.phone}
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2" aria-label="Résumé de l’élève">
                  <div className="min-w-0 rounded-xl bg-[#F3F5F4] px-2.5 py-2.5">
                    <span className="block truncate text-[10px] font-semibold text-ink-muted">Prochain RDV</span>
                    <span className="mt-1 block text-xs font-bold leading-snug text-ink">{student.nextLesson ?? "Aucun planifié"}</span>
                  </div>
                  <div className={`min-w-0 rounded-xl px-2.5 py-2.5 ${student.dueTone ? "bg-[#FFF0F0]" : "bg-[#F3F5F4]"}`}>
                    <span className={`block truncate text-[10px] font-semibold ${student.dueTone ? "text-[#A53E43]" : "text-ink-muted"}`}>Règlement</span>
                    <span className={`mt-1 block text-xs font-bold leading-snug ${student.dueTone ? "text-[#A53E43]" : "text-ink"}`}>{student.dueLabel ?? "À jour"}</span>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[#F3F5F4] px-2.5 py-2.5">
                    <span className="block truncate text-[10px] font-semibold text-ink-muted">Dernier appel</span>
                    <span className="mt-1 block text-xs font-bold leading-snug text-ink">Non renseigné</span>
                  </div>
                </div>

                {callState === "incoming" ? (
                  <div className="grid grid-cols-[0.9fr_1.25fr] gap-2">
                    <button type="button" onClick={() => setCallState("declined")} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E9C7C8] bg-white px-3 text-sm font-semibold text-[#A53E43] transition-colors hover:bg-[#FFF4F4] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#A53E43]/15">
                      <PhoneOff className="size-4" aria-hidden />Refuser
                    </button>
                    <button type="button" onClick={() => setCallState("connected")} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#087C70] px-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#066B61] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#087C70]/25">
                      <PhoneCall className="size-4" aria-hidden />Décrocher
                    </button>
                  </div>
                ) : callState === "connected" ? (
                  <div className="grid grid-cols-[1.2fr_1fr] gap-2">
                    <a href={`tel:${tel}`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#087C70] px-3 text-sm font-bold text-white hover:bg-[#066B61] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#087C70]/25">
                      <PhoneCall className="size-4" aria-hidden />Appeler le numéro
                    </a>
                    <button type="button" onClick={() => setCallState("incoming")} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink-muted hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15">
                      Terminer l’aperçu
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FFF4F4] px-3 py-2.5 text-xs font-medium text-[#A53E43]">
                    Appel refusé dans l’aperçu
                    <button type="button" onClick={() => setCallState("incoming")} className="font-bold underline underline-offset-2">Rétablir</button>
                  </div>
                )}
              </div>

              <footer className="grid grid-cols-3 border-t border-line bg-white px-1.5 py-1.5">
                <a href={`tel:${tel}`} className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-brand">
                  <Clock3 className="size-3.5" aria-hidden />Rappel
                </a>
                <Link href={`/gestion/eleves/${student.id}`} onClick={() => setOpen(false)} className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-brand">
                  <FolderOpen className="size-3.5" aria-hidden />Dossier
                </Link>
                <Link href={`/gestion/eleves/${student.id}?onglet=historique`} onClick={() => setOpen(false)} className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-brand">
                  <History className="size-3.5" aria-hidden />Historique
                </Link>
              </footer>
            </>
          ) : (
            <p className="flex items-center gap-2.5 px-4 py-5 text-sm text-ink-muted"><Bell className="size-4 text-brand" aria-hidden />Aucun élève avec un numéro disponible.</p>
          )}
        </section>
      )}
    </div>
  );
}
