"use client";

// Layout of the wizard: the step on the left, the contract as it stands on the right (its own
// scroll), one or the other behind « Saisie | Aperçu » below `xl`. Around them, `UnsavedGuard`
// asks before a link of the wizard drops changes nobody saved.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

const VIEWS = [
  { key: "saisie", label: "Saisie" },
  { key: "apercu", label: "Aperçu du contrat" },
] as const;

export function WizardPanes({ form, preview }: { form: ReactNode; preview: ReactNode }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("saisie");
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Affichage" className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 xl:hidden">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={view === v.key}
            onClick={() => setView(v.key)}
            className={cn("min-h-(--button-height) rounded-lg text-sm font-semibold", view === v.key ? "bg-surface text-brand shadow-sm" : "text-ink-muted")}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className={cn("min-w-0 space-y-3", view !== "saisie" && "max-xl:hidden")}>{form}</div>
        <div
          role="region"
          aria-label="Aperçu du contrat"
          tabIndex={0}
          // « À compléter » leads to a field of the step.
          onClick={(e) => (e.target as Element).closest("a") && setView("saisie")}
          className={cn(
            "min-w-0 rounded-2xl bg-[#e7ecef] p-2 focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none sm:p-3 xl:sticky xl:top-[calc(var(--staff-bar-height)+0.75rem)] xl:max-h-[calc(100dvh-var(--staff-bar-height)-1.5rem)] xl:overflow-y-auto",
            view !== "apercu" && "max-xl:hidden",
          )}
        >
          {preview}
        </div>
      </div>
    </div>
  );
}

export function UnsavedGuard({
  active,
  saved,
  children,
}: {
  /** The step is edited here. */
  active: boolean;
  /** Changes once the step is saved, or another one opened. */
  saved: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const typed = useRef(false);
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    typed.current = false;
  }, [saved]);

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (typed.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  function onClickCapture(event: MouseEvent) {
    if (!active || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
    // A refused save leaves its error on screen: what was typed is still not in the draft.
    if (!typed.current && !root.current?.querySelector('form [role="alert"]')) return;
    const url = new URL(link.href);
    if (url.origin !== window.location.origin || url.pathname + url.search === window.location.pathname + window.location.search) return;
    event.preventDefault();
    event.stopPropagation();
    setLeaving(url.pathname + url.search + url.hash);
  }

  return (
    <>
      <div
        ref={root}
        className="az-acte space-y-4"
        onInput={(event) => {
          if (!(event.target as Element).closest("dialog")) typed.current = true;
        }}
        onSubmit={() => {
          typed.current = false;
        }}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
      <Dialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title="Quitter l'étape sans enregistrer ?"
        description="Vos dernières modifications de cette étape ne sont pas encore dans le brouillon."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeaving(null)}>
              Rester sur l&apos;étape
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                typed.current = false;
                setLeaving(null);
                router.push(leaving!);
              }}
            >
              Quitter sans enregistrer
            </Button>
          </>
        }
      />
    </>
  );
}
