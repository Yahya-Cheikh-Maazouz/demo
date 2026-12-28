"use client";

// Editor of a quote: eight short sections on the left, the quote as it will be printed on the right
// (one or the other below `xl`). Everything is one draft, read by the same rules as the server.

import { CircleAlert, CircleCheck, Eye, FilePlus2, PenLine, Printer, RotateCcw, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PrintButton } from "@/components/ui/print-button";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { catalogueOf, emptyQuoteDraft, QUOTE_SECTIONS, quoteDetailsOf, quoteSignersOf, readQuoteDraft, type QuoteCheck, type QuoteReading, type QuoteSection } from "@/lib/quote-rules";
import type { BillingFormOptions, ClientBillingDocument, QuoteDraft } from "@/lib/types";
import { BillingDocumentView } from "./document-view";
import { LIST_PATH, newQuoteHref, PRINT_CSS } from "./meta";
import { saveQuoteAction, type QuoteIntent } from "./quote-actions";
import {
  CheckSection,
  EvaluationSection,
  FormulaSection,
  FundingSection,
  OptionsSection,
  ScheduleSection,
  StudentSection,
  VolumeSection,
  type EvaluationCopy,
  type FileFollowUp,
  type SectionProps,
} from "./quote-sections";

type QuoteEditorProps = {
  options: BillingFormOptions;
  /** The draft being resumed, else null. */
  number: string | null;
  initial: QuoteDraft;
  /** Why the editor opens filled in (the evaluation, a formula). */
  notice?: string;
  schoolName: string;
  initials: string;
  /** Only the manager grants a discount. */
  canDiscount: boolean;
  canEditIdentity: boolean;
  canEvaluate: boolean;
};

type Message = { tone: "success" | "info" | "danger"; text: string };

/** The quote as it would be printed now. */
function previewOf(draft: QuoteDraft, reading: QuoteReading, options: BillingFormOptions, number: string | null): ClientBillingDocument {
  const issuedOn = /^\d{4}-\d{2}-\d{2}$/.test(draft.issuedOn) ? draft.issuedOn : options.today;
  const validityDays = Math.min(365, Math.max(1, Number.parseInt(draft.validity, 10) || options.defaultQuoteValidityDays));
  const noon = (day: string) => `${day}T12:00:00Z`;
  return {
    id: "apercu",
    kind: "devis",
    number: number ?? "attribué à la création",
    title: draft.title || "Titre du devis",
    issuedAt: noon(issuedOn),
    client: {
      kind: draft.clientKind,
      refId: null,
      name: draft.name || "Nom de l'élève",
      address: draft.address,
      email: draft.email || null,
      phone: draft.phone || null,
      birthDate: /^\d{4}-\d{2}-\d{2}$/.test(draft.birthDate) ? draft.birthDate : null,
      licence: draft.licence || null,
    },
    lines: reading.lines.map((l) => ({ ...l, label: l.label || "Ligne sans désignation" })),
    totals: reading.totals,
    note: draft.note || null,
    status: "brouillon",
    validityDays,
    validUntil: noon(addDays(issuedOn, validityDays)),
    sentAt: null,
    signature: null,
    quoteNumber: null,
    invoiceNumber: null,
    creditNoteNumber: null,
    cancellation: null,
    payment: null,
    issuer: options.issuer,
    quote: quoteDetailsOf(draft, reading, catalogueOf(options).find((f) => f.id === draft.formulaId), options.issuer, options.terms),
    signers: quoteSignersOf(draft, options.today).map((s) => ({ ...s, name: s.name || "Nom à renseigner", signature: null })),
  };
}

export function QuoteEditor({ options, number: resumed, initial, notice, schoolName, initials, canDiscount, canEditIdentity, canEvaluate }: QuoteEditorProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [number, setNumber] = useState(resumed);
  const [section, setSection] = useState<QuoteSection>("formule");
  const [view, setView] = useState<"saisie" | "apercu">("saisie");
  /** The errors show under the fields once a creation was asked. */
  const [strict, setStrict] = useState(false);
  const [message, setMessage] = useState<Message | null>(notice ? { tone: "info", text: notice } : null);
  const [resetting, setResetting] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [intent, setIntent] = useState<QuoteIntent | null>(null);
  const [pending, startTransition] = useTransition();
  /** Paper reports joined since the page was opened, by student. */
  const [copies, setCopies] = useState<Record<string, EvaluationCopy>>({});
  /** Housing and reminders changed in the file since the page was opened, by student. */
  const [followUps, setFollowUps] = useState<Record<string, FileFollowUp>>({});
  const file = options.clients.find((c) => c.kind === "eleve" && c.id === draft.clientRef)?.file;
  const copy = copies[draft.clientRef] ?? file?.evaluationCopy ?? null;
  const followUp = followUps[draft.clientRef] ?? file ?? null;
  // One id for the whole edit: a second click, or a retry after a lost answer, gives the same quote.
  const requestId = useRef<string | null>(null);

  const reading = useMemo(() => readQuoteDraft(draft, { today: options.today, identityComplete: options.identityComplete, formulas: options.formulas }), [draft, options]);
  const open = reading.checks.filter((c) => c.blocking || !draft.confirmed.includes(c.key));
  const blocking = open.filter((c) => c.blocking).length;
  const dirty = draft !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // A link of the app (side bar included) does not unload the page: asked in a dialog.
    const hold = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaving(link.pathname + link.search + link.hash);
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", hold, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", hold, true);
    };
  }, [dirty]);

  function show(next: QuoteSection, field?: string) {
    flushSync(() => {
      setSection(next);
      setView("saisie");
    });
    if (!field) return;
    const control = document.getElementById(field);
    control?.scrollIntoView({ block: "center" });
    control?.focus({ preventScroll: true });
  }
  function goTo(check: QuoteCheck) {
    setStrict(true);
    show(check.section, check.field);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const asked = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as QuoteIntent | undefined;
    if (!asked || pending) return;
    setMessage(null);
    if (asked !== "brouillon" && asked !== "evaluation" && !reading.ready) {
      setStrict(true);
      show("controle", "devis-controle");
      setMessage({ tone: "danger", text: blocking > 0 ? `${blocking} point${blocking > 1 ? "s" : ""} à corriger avant de créer le devis.` : "Confirmez les points signalés avant de créer le devis." });
      return;
    }
    requestId.current ??= crypto.randomUUID();
    setIntent(asked);
    const sent = draft;
    startTransition(async () => {
      const result = await saveQuoteAction({ number, draft: sent, intent: asked, requestId: requestId.current! });
      // Nothing comes back when the next page opens.
      if (!result) return;
      if (!result.ok) {
        setMessage({ tone: "danger", text: result.message });
        const check = result.field && reading.checks.find((c) => c.field === result.field);
        if (check) goTo(check);
        return;
      }
      setSaved(sent);
      setNumber(result.number);
      // A reload opens this draft again, not an empty quote.
      window.history.replaceState(null, "", newQuoteHref({ devis: result.number }));
      setMessage({ tone: "success", text: `Brouillon ${result.number} enregistré.` });
    });
  }

  const props: SectionProps = {
    draft,
    // A refusal is about what was typed before: the next change drops it.
    setDraft: (next) => {
      setDraft(next);
      setMessage((m) => (m?.tone === "danger" ? null : m));
    },
    reading,
    options,
    errorOf: (field) => (strict ? reading.checks.find((c) => c.blocking && c.field === field)?.message : undefined),
    say: (text) => setMessage({ tone: "info", text }),
  };
  const action = (value: QuoteIntent, label: React.ReactNode, icon: React.ReactNode, variant: "primary" | "secondary") => (
    <Button type="submit" name="intent" value={value} variant={variant} loading={pending && intent === value} disabled={pending} icon={icon}>
      {label}
    </Button>
  );
  const index = QUOTE_SECTIONS.findIndex((s) => s.id === section);

  return (
    <form
      onSubmit={submit}
      noValidate
      // Enter in a field must not save nor create.
      onKeyDown={(e) => e.key === "Enter" && (e.target as Element).tagName === "INPUT" && e.preventDefault()}
      className="az-acte space-y-3"
      data-billing-page
    >
      <style>{PRINT_CSS}</style>
      <header className="print:hidden flex flex-wrap items-center gap-3 rounded-2xl border border-line az-profil px-3 py-2.5 sm:px-4">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-extrabold text-on-brand">
          {initials}
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-bold text-ink">
            {schoolName} · <span className="text-brand">Moteur de devis unique</span>
          </p>
          <p className="text-xs text-ink-muted">Un seul modèle, adapté à chaque dossier</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PrintButton fileName={["Devis", number ?? "aperçu", draft.name.trim()].filter(Boolean).join(" - ")} label="Imprimer l'aperçu" variant="secondary" icon={<Printer className="size-4" aria-hidden />} />
          <ButtonLink href={LIST_PATH} variant="secondary">
            Tous les devis
          </ButtonLink>
          <Button variant="secondary" onClick={() => setResetting(true)} disabled={pending} icon={<RotateCcw className="size-4" aria-hidden />}>
            Réinitialiser
          </Button>
        </div>
      </header>

      <div role="group" aria-label="Affichage" className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 xl:hidden print:hidden">
        {(["saisie", "apercu"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={cn("min-h-(--button-height) rounded-lg text-sm font-semibold", view === key ? "bg-surface text-brand shadow-sm" : "text-ink-muted")}>
            {key === "saisie" ? "Saisie" : "Aperçu du devis"}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] print:block">
        <div className={cn("min-w-0 space-y-3 print:hidden", view !== "saisie" && "max-xl:hidden")}>
          <nav aria-label="Rubriques du devis">
            <ol className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              {QUOTE_SECTIONS.map(({ id, label }, i) => {
                const left = id === "controle" ? open : open.filter((c) => c.section === id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-current={section === id ? "step" : undefined}
                      onClick={() => {
                        setMessage(null);
                        show(id);
                      }}
                      className={cn("flex h-full min-h-10 w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-xs leading-tight font-semibold", section === id ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink-muted hover:bg-subtle")}
                    >
                      <span className="min-w-0 flex-1">
                        {i + 1}. {label}
                      </span>
                      {left.length > 0 && (
                        <span className={cn("shrink-0 rounded-full px-1.5 tabular-nums", left.some((c) => c.blocking) ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
                          {left.length}
                          <span className="sr-only"> à régler</span>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <section aria-labelledby="devis-rubrique" className="rounded-2xl border border-line bg-surface p-3 shadow-card sm:p-4">
            <h2 id="devis-rubrique" className="mb-3 text-base font-bold text-ink">
              {index + 1}. {QUOTE_SECTIONS[index].label}
            </h2>
            {section === "formule" && <FormulaSection {...props} />}
            {section === "eleve" && <StudentSection {...props} followUp={followUp} canEditFile={canEvaluate} onFollowUp={(next) => setFollowUps((all) => ({ ...all, [draft.clientRef]: next }))} />}
            {section === "evaluation" && <EvaluationSection {...props} canEvaluate={canEvaluate} busy={pending} copy={copy} onCopy={(file) => setCopies((all) => ({ ...all, [draft.clientRef]: file }))} />}
            {section === "options" && <OptionsSection {...props} />}
            {section === "echeancier" && <ScheduleSection {...props} />}
            {section === "volume" && <VolumeSection {...props} />}
            {section === "financement" && <FundingSection {...props} canDiscount={canDiscount} />}
            {section === "controle" && <CheckSection {...props} goTo={goTo} canEditIdentity={canEditIdentity} />}
            <div className="mt-4 flex justify-between gap-2 border-t border-line pt-3">
              {index > 0 ? (
                <Button variant="secondary" onClick={() => show(QUOTE_SECTIONS[index - 1].id)}>
                  Précédent
                </Button>
              ) : (
                <span />
              )}
              {index < QUOTE_SECTIONS.length - 1 && (
                <Button onClick={() => show(QUOTE_SECTIONS[index + 1].id)}>
                  <span>
                    Suivant<span className="max-sm:sr-only"> : {QUOTE_SECTIONS[index + 1].label}</span>
                  </span>
                </Button>
              )}
            </div>
          </section>
        </div>
        <div role="region" aria-label="Aperçu du devis" className={cn("min-w-0 rounded-2xl bg-[#e7ecef] p-2 sm:p-3 print:block! print:rounded-none print:bg-transparent print:p-0", view !== "apercu" && "max-xl:hidden")}>
          {/* On paper only: nobody takes this page for the quote itself. */}
          <p className="mb-2 hidden text-center text-xs font-bold text-ink print:block">Aperçu avant création : ce document n&apos;est pas un devis et ne se signe pas.</p>
          <p className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold text-ink-muted print:hidden">
            <Eye className="size-3.5" aria-hidden />
            Aperçu à jour de votre saisie
          </p>
          <div className="xl:[zoom:0.72]">
            <BillingDocumentView doc={previewOf(draft, reading, options, number)} schoolName={schoolName} initials={initials} preview />
          </div>
        </div>
      </div>

      {/* Its message shows here too: the button just pressed is in this bar, wherever the page is scrolled. */}
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 space-y-2 lg:bottom-3 print:hidden">
        {message && <Alert tone={message.tone} role={message.tone === "danger" ? "alert" : "status"} title={message.text} />}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line bg-surface/95 px-4 py-2.5 shadow-raised backdrop-blur">
          <div className="max-sm:flex max-sm:w-full max-sm:items-center max-sm:justify-between">
            <p className="text-xl leading-tight font-extrabold text-ink tabular-nums">
              <span className="sr-only">Total TTC : </span>
              {formatCurrency(toEuros(reading.totals.totalTtc))}
            </p>
            <button
              type="button"
              onClick={() => show("controle", "devis-controle")}
              className={cn("flex min-h-6 items-center gap-1 text-[13px] font-semibold hover:underline", open.length === 0 ? "text-success" : blocking > 0 ? "text-danger" : "text-warning")}
            >
              {open.length === 0 ? <CircleCheck className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
              {open.length === 0 ? "Prêt à créer" : `${open.length} point${open.length > 1 ? "s" : ""} à régler`}
            </button>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
            {action("brouillon", "Brouillon", <Save className="size-4" aria-hidden />, "secondary")}
            {action("creer", "Créer le devis", <FilePlus2 className="size-4" aria-hidden />, draft.clientKind === "eleve" ? "secondary" : "primary")}
            {action("signer", "Signer sur place", <PenLine className="size-4" aria-hidden />, "secondary")}
            {draft.clientKind === "eleve" && action("envoyer", <span>Envoyer<span className="max-sm:sr-only"> pour signature</span></span>, <Send className="size-4" aria-hidden />, "primary")}
          </div>
        </div>
      </div>

      <Dialog
        open={resetting}
        onClose={() => setResetting(false)}
        title="Réinitialiser le devis ?"
        description={number ? `La saisie est vidée. Le brouillon ${number} garde son contenu tant que vous ne l'enregistrez pas de nouveau.` : "Toute la saisie est effacée : élève, prestations, échéances et confirmations."}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetting(false)}>
              Garder ma saisie
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setDraft(emptyQuoteDraft(options.today, options.defaultQuoteValidityDays));
                setStrict(false);
                setSection("formule");
                setMessage(null);
                setResetting(false);
              }}
            >
              Tout effacer
            </Button>
          </>
        }
      />
      <Dialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title="Quitter le devis sans enregistrer ?"
        description="Vos dernières modifications ne sont pas dans un brouillon. Restez, puis choisissez « Brouillon » pour les garder."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeaving(null)}>
              Rester sur le devis
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setSaved(draft);
                router.push(leaving!);
              }}
            >
              Quitter sans enregistrer
            </Button>
          </>
        }
      />
    </form>
  );
}
