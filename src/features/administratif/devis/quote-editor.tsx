"use client";

// Editor of a quote: seven short sections on the left, the quote as it will be printed on the right
// at the same time (under them on a phone). Everything is one draft, read by the same rules as the server.
// The person first, then their evaluation: without it, no price, no preview and nothing to save.

import { CircleAlert, CircleCheck, ClipboardCheck, Eye, FilePlus2, Info, PenLine, Printer, RotateCcw, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { evaluationForQuoteHref } from "@/features/evaluation/staff/meta";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { catalogueOf, emptyQuoteDraft, QUOTE_SECTIONS, quoteDetailsOf, quoteFor, quoteSignersOf, readQuoteDraft, refit, withTotal, type QuoteCheck, type QuoteReading, type QuoteSection } from "@/lib/quote-rules";
import type { BillingClientChoice, BillingFormOptions, ClientBillingDocument, QuoteDraft, QuoteStudentFile } from "@/lib/types";
import { BillingDocumentView } from "./document-view";
import { LIST_PATH, newQuoteHref, PRINT_CSS } from "./meta";
import { saveQuoteAction, type QuoteIntent } from "./quote-actions";
import {
  CheckSection,
  confirmId,
  EvaluationSection,
  FormulaSection,
  FundingSection,
  OptionsSection,
  ScheduleSection,
  StudentSection,
  type SectionProps,
} from "./quote-sections";

type QuoteEditorProps = {
  options: BillingFormOptions;
  /** The draft being resumed, else null. */
  number: string | null;
  initial: QuoteDraft;
  /** What changed in the draft since it was saved. */
  notice?: string;
  /** The formula of a shortcut: taken when the evaluation leads to it. */
  wanted?: string;
  schoolName: string;
  initials: string;
  /** Only the manager grants a discount. */
  canDiscount: boolean;
  canEditIdentity: boolean;
  canEvaluate: boolean;
  canPlan: boolean;
};

type Message = { tone: "success" | "info" | "danger"; text: string };
const MESSAGE_META = { success: { icon: CircleCheck, className: "text-success" }, info: { icon: Info, className: "text-brand" }, danger: { icon: CircleAlert, className: "text-danger" } };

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

/** Why a new quote opens with a formula, or without the one asked for. */
function proposalOf(draft: QuoteDraft, reading: QuoteReading, options: BillingFormOptions, wanted?: string): Message | null {
  const asked = catalogueOf(options).find((f) => f.id === wanted);
  if (draft.formulaId && reading.evaluation) {
    const instead = asked && asked.id !== draft.formulaId ? ` « ${asked.name} » n'est pas reprise.` : "";
    return { tone: "info", text: `Formule proposée d'après l'évaluation (${formatHours(reading.evaluation.hours)}) : « ${draft.title} ».${instead}` };
  }
  return asked ? { tone: "info", text: `« ${asked.name} » : la formule se choisit après l'élève et son évaluation.` } : null;
}

export function QuoteEditor({ options: given, number: resumed, initial, notice, wanted, schoolName, initials, canDiscount, canEditIdentity, canEvaluate, canPlan }: QuoteEditorProps) {
  const router = useRouter();
  /** Saved in the students' files since the page was opened: reading it again would drop what is typed. */
  const [files, setFiles] = useState<Record<string, Partial<QuoteStudentFile>>>({});
  const options = useMemo(() => ({ ...given, clients: given.clients.map((c) => (c.kind === "eleve" && c.file && files[c.id] ? { ...c, file: { ...c.file, ...files[c.id] } } : c)) }), [given, files]);
  const read = (value: QuoteDraft) => readQuoteDraft(value, options);
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [number, setNumber] = useState(resumed);
  const [section, setSection] = useState<QuoteSection>("eleve");
  /** The errors show under the fields once a creation was asked. */
  const [strict, setStrict] = useState(false);
  const [message, setMessage] = useState<Message | null>(() => (notice ? { tone: "info", text: notice } : resumed ? null : proposalOf(initial, read(initial), options, wanted)));
  /** Another quote is asked for: this person's, or an empty one. */
  const [starting, setStarting] = useState<{ choice: BillingClientChoice | null } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [intent, setIntent] = useState<QuoteIntent | null>(null);
  const [pending, startTransition] = useTransition();
  // One id for the whole edit: a second click, or a retry after a lost answer, gives the same quote.
  const requestId = useRef<string | null>(null);
  /** The draft as it is now, for an answer that comes after another change. */
  const latest = useRef(initial);

  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = form.current!;
    const observer = new ResizeObserver(() => element.style.setProperty("--form-height", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const reading = useMemo(() => readQuoteDraft(draft, options), [draft, options]);
  const open = reading.checks.filter((c) => c.blocking || !draft.confirmed.includes(c.key));
  const blocking = open.filter((c) => c.blocking).length;
  const dirty = draft !== saved;
  const locked = reading.evaluation === null;
  const named = draft.clientRef !== "" || draft.name.trim().length >= 2;
  const reachable = (id: QuoteSection) => id === "eleve" || (id === "evaluation" ? named : !locked);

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

  /** Opens a section on a control, or on its title. */
  function show(next: QuoteSection, field = "devis-rubrique") {
    flushSync(() => setSection(next));
    const target = document.getElementById(field) ?? document.getElementById("devis-rubrique")!;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: target.id === "devis-rubrique" ? "nearest" : "center" });
    target.focus({ preventScroll: true });
  }
  /** Another section: what was said about the previous one leaves. */
  function go(next: QuoteSection) {
    setMessage(null);
    show(next);
  }
  function goTo(check: QuoteCheck) {
    setStrict(true);
    show(check.section, check.field);
  }

  /** What is typed. The instalments whose dates were chosen by hand follow the total. */
  function change(next: QuoteDraft): QuoteDraft {
    const total = read(next).totals.totalTtc;
    const follows = next.instalments !== null && next.instalments === draft.instalments && total > 0 && total !== reading.totals.totalTtc;
    const kept = follows ? withTotal(next, total) : next;
    latest.current = kept;
    setDraft(kept);
    setMessage(follows ? { tone: "info", text: "Échéances réparties sur le nouveau total, à vos dates." } : null);
    return kept;
  }
  function setTraining(patch: Partial<QuoteDraft>, savedFor?: string) {
    const before = latest.current;
    // Saved for somebody else than the person chosen meanwhile: it is in their file, not in this quote.
    if (savedFor !== undefined && before.clientRef !== savedFor) return;
    const next = change(refit({ ...before, ...patch }, before, options.formulas));
    if (savedFor !== undefined && before === saved) setSaved(next);
    // The form just left: back to the top, where the evaluation kept is read.
    if (patch.evaluation) show("evaluation");
    if (next.formulaId === before.formulaId) return;
    setMessage(proposalOf(next, read(next), options) ?? { tone: "info", text: `« ${before.title} » ne convient plus : choisissez la formule.` });
  }

  /** The evaluation of a student of the list; it comes back to a new quote for them. */
  function evaluate(student: BillingClientChoice) {
    const href = evaluationForQuoteHref(student.id, null);
    if (dirty) setLeaving(href);
    else router.push(href);
  }

  /** Another quote, from nothing: no price, hours, option nor confirmation of the previous one is left. */
  function start(choice: BillingClientChoice | null) {
    const next = choice ? quoteFor(choice, options, wanted) : emptyQuoteDraft(options.today, options.defaultQuoteValidityDays);
    const proposal = proposalOf(next, read(next), options, wanted);
    latest.current = next;
    setDraft(next);
    setSaved(next);
    setNumber(null);
    requestId.current = null;
    setStrict(false);
    setStarting(null);
    setMessage(number ? { tone: "info", text: `Nouveau devis. Le brouillon ${number} reste dans la liste. ${proposal?.text ?? ""}`.trim() } : proposal);
    window.history.replaceState(null, "", newQuoteHref(choice?.kind === "eleve" ? { eleve: choice.id } : {}));
    show("eleve");
  }

  /** Not ready: the exact point, on its control. */
  function refuse() {
    const first = open.find((c) => c.blocking) ?? open[0];
    setStrict(true);
    if (first.blocking) show(first.section, first.field);
    else show("controle", confirmId(first));
    const others = open.length - 1;
    setMessage({ tone: "danger", text: `${first.message}${others > 0 ? ` Puis ${others} autre${others > 1 ? "s" : ""} point${others > 1 ? "s" : ""} à régler.` : ""}` });
  }

  function submit(asked: QuoteIntent) {
    if (pending) return;
    setMessage(null);
    if (asked !== "brouillon" && !reading.ready) return refuse();
    const id = (requestId.current ??= crypto.randomUUID());
    setIntent(asked);
    const sent = draft;
    startTransition(async () => {
      const result = await saveQuoteAction({ number, draft: sent, intent: asked, requestId: id });
      // Nothing comes back when the next page opens; another quote may have been started meanwhile.
      if (!result || requestId.current !== id) return;
      if (!result.ok) {
        const check = result.field && reading.checks.find((c) => c.field === result.field);
        if (check) goTo(check);
        else if (result.field === "devis-evaluation") show("evaluation", result.field);
        setMessage({ tone: "danger", text: result.message });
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
    setDraft: change,
    reading,
    options,
    errorOf: (field) => (strict ? reading.checks.find((c) => c.blocking && c.field === field)?.message : undefined),
    say: (text) => setMessage({ tone: "info", text }),
    setTraining,
    onFile: (patch) => setFiles((all) => ({ ...all, [draft.clientRef]: { ...all[draft.clientRef], ...patch } })),
  };
  const action = (value: QuoteIntent, label: React.ReactNode, icon: React.ReactNode, variant: "primary" | "secondary") => (
    <Button variant={variant} onClick={() => submit(value)} loading={pending && intent === value} disabled={pending} icon={icon}>
      {label}
    </Button>
  );
  const index = QUOTE_SECTIONS.findIndex((s) => s.id === section);
  const next = QUOTE_SECTIONS.at(index + 1);
  const MessageIcon = MESSAGE_META[message?.tone ?? "info"].icon;
  const messageLine = message && (
    <p role={message.tone === "danger" ? "alert" : "status"} className={cn("flex basis-full items-start gap-2 text-sm font-semibold", message.tone === "info" && "mb-3", MESSAGE_META[message.tone].className)}>
      <MessageIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{message.text}</span>
    </p>
  );
  const toEvaluation = (
    <Button onClick={() => go(named ? "evaluation" : "eleve")} icon={<ClipboardCheck className="size-4" aria-hidden />}>
      {named ? "Voir l'évaluation" : "Choisir l'élève"}
    </Button>
  );

  return (
    <div className="az-acte @container space-y-3" data-billing-page>
      <PrintStyle css={PRINT_CSS} />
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
          {!locked && <PrintButton fileName={["Devis", number ?? "aperçu", draft.name.trim()].filter(Boolean).join(" - ")} label="Imprimer l'aperçu" variant="secondary" icon={<Printer className="size-4" aria-hidden />} />}
          <ButtonLink href={LIST_PATH} variant="secondary">
            Tous les devis
          </ButtonLink>
          <Button variant="secondary" onClick={() => setStarting({ choice: null })} disabled={pending} icon={<RotateCcw className="size-4" aria-hidden />}>
            Réinitialiser
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-4 @[44rem]:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] @[58rem]:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] @[70rem]:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] print:block">
        {/* Stays in sight while the quote scrolls beside it: from its top, or from its bottom when it is taller than the screen. */}
        <div
          ref={form}
          className="min-w-0 space-y-3 @[44rem]:sticky @[44rem]:top-[min(calc(var(--staff-bar-height)+1rem),calc(100dvh-var(--form-height,0px)-6rem))] print:hidden"
        >
          <nav aria-label="Rubriques du devis" className="@container">
            <ol className="grid grid-cols-2 gap-1 @md:grid-cols-4">
              {QUOTE_SECTIONS.map(({ id, label }, i) => {
                const left = !reachable(id) ? [] : id === "controle" ? open : open.filter((c) => c.section === id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-current={section === id ? "step" : undefined}
                      disabled={!reachable(id)}
                      onClick={() => go(id)}
                      className={cn("flex h-full min-h-10 w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-xs leading-tight font-semibold disabled:cursor-not-allowed disabled:opacity-50", section === id ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink-muted hover:bg-subtle")}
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
          <section aria-labelledby="devis-rubrique" className="@container rounded-2xl border border-line bg-surface p-3 shadow-card">
            <h2 id="devis-rubrique" tabIndex={-1} className="mb-3 scroll-mt-[calc(var(--staff-bar-height)+1.5rem)] scroll-mb-[50vh] text-base font-bold text-ink outline-none">
              {index + 1}. {QUOTE_SECTIONS[index].label}
            </h2>
            {message?.tone === "info" && messageLine}
            {section === "eleve" && <StudentSection {...props} canEditFile={canEvaluate} onEvaluate={canEvaluate ? evaluate : undefined} onChoose={(choice) => (dirty || !choice ? setStarting({ choice }) : start(choice))} />}
            {section === "evaluation" && <EvaluationSection {...props} number={number} canEvaluate={canEvaluate} canPlan={canPlan} />}
            {section === "formule" && <FormulaSection {...props} />}
            {section === "options" && <OptionsSection {...props} />}
            {section === "echeancier" && <ScheduleSection {...props} />}
            {section === "financement" && <FundingSection {...props} canDiscount={canDiscount} />}
            {section === "controle" && <CheckSection {...props} goTo={goTo} canEditIdentity={canEditIdentity} />}
            <div className="mt-4 flex justify-between gap-2 border-t border-line pt-3">
              {index > 0 ? (
                <Button variant="secondary" onClick={() => go(QUOTE_SECTIONS[index - 1].id)}>
                  Précédent
                </Button>
              ) : (
                <span />
              )}
              {next && (
                <Button disabled={!reachable(next.id)} onClick={() => go(next.id)}>
                  <span>
                    Suivant<span className="@max-md:sr-only"> : {next.label}</span>
                  </span>
                </Button>
              )}
            </div>
          </section>
        </div>
        <div role="region" aria-label="Aperçu du devis" className="min-w-0 rounded-2xl bg-[#e7ecef] p-2 print:rounded-none print:bg-transparent print:p-0">
          {locked ? (
            <div className="space-y-2 rounded-xl bg-surface px-4 py-10 text-center print:hidden">
              <p className="font-bold text-ink">{named ? "Évaluation de départ requise" : "Choisissez d'abord l'élève"}</p>
              <p className="mx-auto max-w-md text-sm text-ink-muted">Le devis et son prix s&apos;affichent ici dès que l&apos;évaluation de départ est faite : c&apos;est elle qui décide des heures.</p>
            </div>
          ) : (
            <>
              {/* On paper only: nobody takes this page for the quote itself. */}
              <p className="mb-2 hidden text-center text-xs font-bold text-ink print:block">Aperçu avant création : ce document n&apos;est pas un devis et ne se signe pas.</p>
              <p className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold text-ink-muted print:hidden">
                <Eye className="size-3.5" aria-hidden />
                Aperçu à jour de votre saisie
              </p>
              <div className="@[44rem]:[zoom:0.74] @[58rem]:[zoom:0.8] @[70rem]:[zoom:0.85] print:[zoom:1]!">
                <BillingDocumentView doc={previewOf(draft, reading, options, number)} schoolName={schoolName} initials={initials} preview />
              </div>
            </>
          )}
        </div>
      </div>

      {/* The bar only takes the answer to its own buttons; what explains the quote is written in the form, never over it. */}
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 lg:bottom-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line bg-surface/95 px-4 py-2.5 shadow-raised backdrop-blur">
          {message?.tone !== "info" && messageLine}
          {locked ? (
            <>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-warning">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                {named ? "Évaluation de départ requise : aucun prix avant." : "Choisissez l'élève, puis son évaluation."}
              </p>
              {toEvaluation}
            </>
          ) : (
            <>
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
                {action("creer", "Créer le devis", <FilePlus2 className="size-4" aria-hidden />, "secondary")}
                {action("signer", "Signer sur place", <PenLine className="size-4" aria-hidden />, "secondary")}
                {action("envoyer", <span>Envoyer<span className="max-sm:sr-only"> pour signature</span></span>, <Send className="size-4" aria-hidden />, "primary")}
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog
        open={starting !== null}
        onClose={() => setStarting(null)}
        title={starting?.choice ? `Faire le devis de ${starting.choice.name} ?` : "Réinitialiser le devis ?"}
        description={`${number ? `Un nouveau devis commence. Le brouillon ${number} reste dans la liste, tel qu'il a été enregistré.` : "Toute la saisie est effacée : prestations, échéances et confirmations."} Rien n'est repris d'un élève à l'autre.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStarting(null)}>
              Garder ce devis
            </Button>
            <Button variant="danger" onClick={() => starting && start(starting.choice)}>
              {starting?.choice ? "Changer d'élève" : "Tout effacer"}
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
    </div>
  );
}
