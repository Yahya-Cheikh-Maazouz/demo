"use client";

import {
  BadgeCheck,
  Ban,
  CalendarPlus,
  CircleCheck,
  CircleX,
  Copy,
  Download,
  Ellipsis,
  FileSignature,
  FileText,
  HandCoins,
  PenLine,
  ReceiptText,
  Send,
  ShieldCheck,
  Signature,
  Unlink,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { contractHref } from "@/features/contrats/meta";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import type { PaymentMethod } from "@/lib/types";
import { INITIAL_OPERATION_STATE, type OperationState } from "./action-state";
import { documentOperationAction } from "./actions";
import { enrolFromQuoteHref, newQuoteHref, quoteSendHref, quoteSignHref, staffDocumentHref, type ActionTarget } from "./meta";

type Item =
  /** `primary`: the next step of the document. */
  | { kind: "op"; op: string; label: string; icon: LucideIcon; tone?: "danger"; primary?: true }
  /** `file`: downloaded, not a page. */
  | { kind: "link"; href: string; label: string; icon: LucideIcon; primary?: true; file?: true }
  | { kind: "dialog"; dialog: "payer" | ConfirmKind; label: string; icon: LucideIcon; tone?: "danger"; primary?: true };

/**
 * The actions offered for a document in its status (the API refuses the others anyway). While the
 * school's space is read-only, only the links are left.
 */
function itemsFor(doc: ActionTarget, withOpen: boolean, readOnly: boolean): Item[] {
  const items: Item[] = [];
  if (withOpen && doc.kind === "devis") {
    // A draft without its evaluation has no document to print yet.
    if (!doc.evaluationMissing) items.push({ kind: "link", href: `${staffDocumentHref(doc.number)}/pdf`, label: "Télécharger", icon: Download, file: true });
  } else if (withOpen) items.push({ kind: "link", href: `${staffDocumentHref(doc.number)}?imprimer=1`, label: "Télécharger", icon: Download });
  if (withOpen) items.push({ kind: "link", href: staffDocumentHref(doc.number), label: "Ouvrir", icon: FileText });
  if (doc.origin === "paiement") return items;
  if (readOnly) {
    const linked = doc.invoiceNumber ?? doc.creditNoteNumber;
    if (linked) items.push({ kind: "link", href: staffDocumentHref(linked), label: `Voir ${linked.startsWith("AV") ? "l'avoir" : "la facture"} ${linked}`, icon: ReceiptText });
    return items;
  }

  if (doc.kind === "devis") {
    const duplicate: Item = { kind: "op", op: "dupliquer", label: "Dupliquer", icon: Copy };
    // Once sent or partly signed, taking it back cancels the link and the signatures: asked first.
    const modify: Item = doc.started
      ? { kind: "dialog", dialog: "modifier", label: "Modifier…", icon: PenLine }
      : { kind: "op", op: "modifier", label: "Modifier", icon: PenLine };
    if (doc.status === "brouillon") items.push({ kind: "link", href: newQuoteHref({ devis: doc.number }), label: "Reprendre le brouillon", icon: PenLine, primary: true });
    if (doc.status === "a_signer") {
      items.push({ kind: "link", href: quoteSignHref(doc.number), label: "Signer sur place", icon: Signature, primary: true });
      items.push({ kind: "link", href: quoteSendHref(doc.number), label: "Envoyer pour signature", icon: Send });
      if (doc.linkOpen) items.push({ kind: "op", op: "envoyer", label: "Prolonger le lien", icon: CalendarPlus }, { kind: "op", op: "revoquer", label: "Révoquer le lien", icon: Unlink });
    }
    if (doc.status === "signe") {
      items.push(
        doc.contract
          ? { kind: "link", href: contractHref(doc.contract.id, "eleve"), label: `Ouvrir le contrat ${doc.contract.reference}`, icon: FileSignature, primary: true }
          : doc.enrolled
            ? { kind: "op", op: "contrat", label: "Valider et préparer le contrat", icon: FileSignature, primary: true }
            : { kind: "link", href: enrolFromQuoteHref(doc.number), label: "Inscrire puis préparer le contrat", icon: UserPlus, primary: true },
      );
      if (doc.sealed) items.push({ kind: "op", op: "verifier", label: "Vérifier le scellé", icon: ShieldCheck });
    }
    if (doc.cpfPending && (doc.status === "a_signer" || doc.status === "signe")) items.push({ kind: "op", op: "valider_cpf", label: "Enregistrer la validation CPF", icon: BadgeCheck });
    if (doc.status === "a_signer" || doc.status === "expire") items.push(modify);
    items.push(duplicate);
    if (doc.status === "a_signer") {
      items.push({ kind: "dialog", dialog: "signer", label: "Déclarer signé sur papier…", icon: CircleCheck });
      items.push({ kind: "dialog", dialog: "refuser", label: "Déclarer refusé…", icon: CircleX, tone: "danger" });
    }
    // The billing opens with the contract signed by everybody: never offered before.
    if (doc.billable && !doc.invoiceNumber) items.push({ kind: "op", op: "facturer", label: "Transformer en facture", icon: ReceiptText });
    if (doc.invoiceNumber) items.push({ kind: "link", href: staffDocumentHref(doc.invoiceNumber), label: `Voir la facture ${doc.invoiceNumber}`, icon: ReceiptText });
  } else if (doc.kind === "facture") {
    if (doc.status !== "annulee" && doc.enrolled) items.push({ kind: "op", op: "envoyer", label: doc.sentAt ? "Renvoyer à l'élève" : "Envoyer à l'élève", icon: Send });
    if (doc.status === "a_payer") items.push({ kind: "dialog", dialog: "payer", label: "Enregistrer un règlement…", icon: HandCoins });
    if (doc.status !== "annulee") items.push({ kind: "dialog", dialog: "annuler", label: "Annuler la facture…", icon: Ban, tone: "danger" });
    if (doc.creditNoteNumber) items.push({ kind: "link", href: staffDocumentHref(doc.creditNoteNumber), label: `Voir l'avoir ${doc.creditNoteNumber}`, icon: FileText });
  } else if (doc.invoiceNumber) {
    items.push({ kind: "link", href: staffDocumentHref(doc.invoiceNumber), label: `Voir la facture ${doc.invoiceNumber}`, icon: ReceiptText });
  }
  return items;
}

function Feedback({ state, className }: { state: OperationState; className?: string }) {
  if (state.status === "idle" || !state.message || state.code === "champs") return null;
  return (
    <Alert tone={state.status === "success" ? "success" : "danger"} role={state.status === "success" ? "status" : "alert"} className={className}>
      {state.message}
    </Alert>
  );
}

type DocumentActionsProps = {
  doc: ActionTarget;
  /**
   * "menu": the "…" button of a row of the list (Télécharger and Ouvrir included).
   * "bar": the buttons of the document page.
   */
  variant: "menu" | "bar";
  /** The school's space is read-only (unpaid subscription): links only. */
  readOnly?: boolean;
};

/**
 * Actions on a quote or an invoice: take a quote back, have it signed, prepare the contract of a signed one, check its seal,
 * convert it into an invoice once the contract is signed, record a payment, cancel an invoice by a
 * credit note. In the list, the result shows under the row (the component returns the menu and
 * the message as siblings: the row is a grid, or a flex row with `flex-wrap`).
 */
export function DocumentActions({ doc, variant, readOnly = false }: DocumentActionsProps) {
  const [state, formAction] = useActionState(documentOperationAction, INITIAL_OPERATION_STATE);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"payer" | ConfirmKind | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const items = itemsFor(doc, variant === "menu", readOnly);
  // The next step of a signed quote shows in its row, not only in the menu.
  const prepare = items.some((i) => i.kind === "op" && i.op === "contrat");

  // Close the menu on a click outside or Escape (focus back on its button).
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // A finished operation closes the menu (the list is refreshed with the new status) and shows
  // its result; the dialogs report theirs through onDone.
  const [feedback, setFeedback] = useState<OperationState>(state);
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    setFeedback(state);
    if (state.status !== "idle") setOpen(false);
  }

  const run = (item: Item, close: () => void): ReactNode => {
    const base = cn(
      "flex min-h-(--button-height) w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold transition-colors",
      item.kind !== "link" && item.tone === "danger" ? "text-danger hover:bg-danger-soft" : "text-ink hover:bg-subtle",
    );
    const Icon = item.icon;
    if (item.kind === "link" && item.file) {
      return (
        <a href={item.href} download className={base} onClick={close}>
          <Icon className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          {item.label}
        </a>
      );
    }
    if (item.kind === "link") {
      return (
        <Link href={item.href} className={base} onClick={close}>
          <Icon className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          {item.label}
        </Link>
      );
    }
    if (item.kind === "dialog") {
      return (
        <button
          type="button"
          className={base}
          onClick={() => {
            close();
            setDialog(item.dialog);
          }}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          {item.label}
        </button>
      );
    }
    return (
      <SubmitButton
        name="op"
        value={item.op}
        variant="ghost"
        className={cn(base, "h-auto justify-start whitespace-normal")}
        icon={<Icon className="size-4 shrink-0" aria-hidden />}
      >
        {item.label}
      </SubmitButton>
    );
  };

  const dialogs = (
    <>
      {dialog === "payer" && <PayDialog onClose={() => setDialog(null)} onDone={setFeedback} invoices={[{ number: doc.number, left: doc.left ?? doc.totals.totalTtc }]} />}
      {dialog && dialog !== "payer" && <ConfirmDialog kind={dialog} onClose={() => setDialog(null)} onDone={setFeedback} number={doc.number} />}
    </>
  );

  if (variant === "bar") {
    if (items.length === 0) return dialogs;
    return (
      <>
        <form action={formAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="number" value={doc.number} />
          {items.map((item) => {
            const Icon = item.icon;
            const key = item.kind === "op" ? item.op : item.kind === "dialog" ? item.dialog : item.href;
            const variantOf = item.kind !== "link" && item.tone === "danger" ? "danger-ghost" : item.primary ? "primary" : "secondary";
            if (item.kind === "op") {
              return (
                <SubmitButton key={key} name="op" value={item.op} variant={variantOf} icon={<Icon className="size-4" aria-hidden />}>
                  {item.label}
                </SubmitButton>
              );
            }
            if (item.kind === "dialog") {
              return (
                <Button key={key} variant={variantOf} onClick={() => setDialog(item.dialog)} icon={<Icon className="size-4" aria-hidden />}>
                  {item.label}
                </Button>
              );
            }
            return (
              <ButtonLink key={key} href={item.href} variant={variantOf} icon={<Icon className="size-4" aria-hidden />}>
                {item.label}
              </ButtonLink>
            );
          })}
        </form>
        <Feedback state={feedback} className="basis-full" />
        {dialogs}
      </>
    );
  }

  return (
    <>
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`Actions sur ${doc.kind === "devis" ? "le devis" : doc.kind === "facture" ? "la facture" : "l'avoir"} ${doc.number}`}
          onClick={() => setOpen((o) => !o)}
          className="az-btn-icon text-ink-muted transition-colors hover:bg-subtle hover:text-ink aria-expanded:bg-subtle"
        >
          <Ellipsis className="size-5" aria-hidden />
        </button>
        <div
          ref={panelRef}
          id={panelId}
          hidden={!open}
          className="absolute top-full right-0 z-20 mt-1 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-raised"
        >
          <form action={formAction}>
            <input type="hidden" name="number" value={doc.number} />
            <ul>
              {items.map((item) => (
                <li key={item.kind === "op" ? item.op : item.kind === "dialog" ? item.dialog : item.href}>{run(item, () => setOpen(false))}</li>
              ))}
            </ul>
          </form>
        </div>
      </div>
      {prepare && (
        <form action={formAction} className="order-last col-span-full basis-full">
          <input type="hidden" name="number" value={doc.number} />
          <SubmitButton name="op" value="contrat" variant="secondary" icon={<FileSignature className="size-4" aria-hidden />}>
            Valider et préparer le contrat
          </SubmitButton>
        </form>
      )}
      <Feedback state={feedback} className="order-last col-span-full basis-full" />
      {dialogs}
    </>
  );
}

const PAY_METHODS: PaymentMethod[] = ["virement", "cheque", "especes", "carte"];

/** Closes the dialog and hands its result to the actions once the operation succeeded. */
function useDone(state: OperationState, onClose: () => void, onDone: (state: OperationState) => void) {
  const callbacks = useRef({ onClose, onDone });
  useEffect(() => {
    callbacks.current = { onClose, onDone };
  });
  useEffect(() => {
    if (state.status !== "success") return;
    callbacks.current.onDone(state);
    callbacks.current.onClose();
  }, [state]);
}

type OpenInvoice = { number: string; title?: string; left: number };

/** A payment received outside the application, whole or partial. Mount it only while open. */
export function PayDialog({ invoices, onClose, onDone, children }: { onClose: () => void; onDone: (state: OperationState) => void; invoices: OpenInvoice[]; children?: ReactNode }) {
  const [state, formAction] = useActionState(documentOperationAction, INITIAL_OPERATION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const [number, setNumber] = useState(invoices[0].number);
  const [method, setMethod] = useState<PaymentMethod>("virement");
  // The invoice is refreshed under the dialog: what was typed stays, the amount left follows.
  const { left } = invoices.find((i) => i.number === number) ?? invoices[0];
  const [typed, setTyped] = useState<string | null>(null);
  const amount = typed ?? (left / 100).toFixed(2).replace(".", ",");
  useFocusAfterError(formRef, state);
  useDone(state, onClose, onDone);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      title={invoices.length === 1 ? `Règlement de la facture ${number}` : "Enregistrer un règlement"}
      description="Pour un règlement reçu hors de l'application (virement, chèque…). Les paiements en ligne et ceux de la caisse sont enregistrés automatiquement."
    >
      <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-4" noValidate>
        <input type="hidden" name="op" value="payer" />
        {state.status === "error" && state.code !== "champs" && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}
        {invoices.length === 1 ? (
          <input type="hidden" name="number" value={number} />
        ) : (
          <Field label="Facture à régler" required>
            {({ id, describedBy }) => (
              <select id={id} name="number" value={number} onChange={(e) => { setNumber(e.target.value); setTyped(null); }} aria-describedby={describedBy} className={inputStyles}>
                {invoices.map((i) => <option key={i.number} value={i.number}>{`${i.title ?? i.number} · reste ${formatCurrency(i.left / 100)}`}</option>)}
              </select>
            )}
          </Field>
        )}
        <Field label="Montant reçu (€)" required error={errors?.amount} hint={`Reste à payer : ${formatCurrency(left / 100)}. Un montant inférieur est un règlement partiel.`}>
          {({ id, describedBy, invalid }) => (
            <input id={id} name="amount" inputMode="decimal" autoComplete="off" required value={amount} onChange={(e) => setTyped(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles} />
          )}
        </Field>
        <fieldset aria-describedby={errors?.method ? "payer-erreur" : undefined}>
          <legend className="mb-2 text-sm font-semibold text-ink">
            Moyen de paiement <span className="text-danger" aria-hidden>*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {PAY_METHODS.map((value) => {
              const meta = PAYMENT_METHOD_META[value];
              return (
                <label
                  key={value}
                  className="flex min-h-(--button-height) cursor-pointer items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold has-checked:border-brand has-checked:bg-brand-soft"
                >
                  <input type="radio" name="method" value={value} checked={method === value} onChange={() => setMethod(value)} className="size-4 accent-brand" />
                  <meta.icon className="size-4 text-ink-subtle" aria-hidden />
                  {meta.label}
                </label>
              );
            })}
          </div>
          {errors?.method && (
            <p id="payer-erreur" className="mt-1.5 text-sm font-medium text-danger">
              {errors.method}
            </p>
          )}
        </fieldset>
        {children}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
          <SubmitButton pendingLabel="Enregistrement…">Enregistrer le règlement</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

type ConfirmKind = "annuler" | "refuser" | "signer" | "modifier";

const CONFIRM: Record<ConfirmKind, { title: string; description: string; keep: string; submit: string; pending: string; danger?: true; reason?: { label: string; hint: string; required: boolean } }> = {
  annuler: {
    title: "Annuler la facture",
    description:
      "Une facture émise ne se supprime pas et ne se modifie pas. Son annulation émet un avoir du même montant, numéroté à la suite des avoirs, qui la référence, et l'ouvre. La facture reste dans la liste, marquée « Annulée ».",
    keep: "Garder la facture",
    submit: "Annuler et émettre l'avoir",
    pending: "Annulation…",
    danger: true,
    reason: { label: "Motif de l'annulation", hint: "Imprimé sur l'avoir. Exemple : facture émise en double.", required: true },
  },
  refuser: {
    title: "Déclarer refusé le devis",
    description: "Le devis ne pourra plus être signé et son lien est fermé. Pour une nouvelle proposition, dupliquez-le.",
    keep: "Garder le devis",
    submit: "Déclarer refusé",
    pending: "Enregistrement…",
    danger: true,
    reason: { label: "Motif du refus (facultatif)", hint: "Imprimé sur le devis. Exemple : le client préfère une autre formule.", required: false },
  },
  signer: {
    title: "Déclarer signé le devis",
    description:
      "À utiliser seulement si vous avez l'original papier signé par tous les signataires. Votre nom et la date sont enregistrés. Aucune signature électronique ni aucun scellé ne sont créés : l'original papier fait foi.",
    keep: "Fermer",
    submit: "J'ai l'original signé",
    pending: "Enregistrement…",
  },
  modifier: {
    title: "Modifier le devis",
    description: "Le devis redevient un brouillon : le lien envoyé est fermé et les signatures déjà données sont annulées. Il faudra le créer puis le faire signer de nouveau.",
    keep: "Fermer",
    submit: "Modifier le devis",
    pending: "Ouverture…",
  },
};

/** An operation confirmed first, with its reason when it is printed. */
export function ConfirmDialog({ kind, onClose, onDone, number }: { kind: ConfirmKind; onClose: () => void; onDone: (state: OperationState) => void; number: string }) {
  const [state, formAction] = useActionState(documentOperationAction, INITIAL_OPERATION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  const text = CONFIRM[kind];
  useFocusAfterError(formRef, state);
  useDone(state, onClose, onDone);
  return (
    <Dialog open onClose={onClose} title={`${text.title} ${number}`} description={text.description}>
      <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-4" noValidate>
        <input type="hidden" name="number" value={number} />
        <input type="hidden" name="op" value={kind} />
        {state.status === "error" && state.code !== "champs" && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}
        {text.reason && (
          <Field label={text.reason.label} required={text.reason.required} error={state.status === "error" ? state.fieldErrors?.reason : undefined} hint={text.reason.hint}>
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="reason"
                rows={3}
                required={text.reason!.required}
                maxLength={300}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={cn(inputStyles, "h-auto min-h-24 py-3")}
              />
            )}
          </Field>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            {text.keep}
          </Button>
          <SubmitButton variant={text.danger ? "danger" : "primary"} pendingLabel={text.pending}>
            {text.submit}
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
