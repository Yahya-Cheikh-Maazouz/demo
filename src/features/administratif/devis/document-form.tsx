"use client";

import { FilePlus2, ListPlus, NotebookPen, ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { BillingClientChoice, BillingFormOptions } from "@/lib/types";
import { ClientPicker } from "../client-picker";
import { draftFromLine, LinesEditor, previewTotals, type LineDraft } from "../lines-editor";
import { TotalsSummary } from "../totals";
import { INITIAL_DOCUMENT_FORM_STATE } from "./action-state";
import { createDocumentAction } from "./actions";

type DocumentFormProps = {
  kind: "devis" | "facture";
  options: BillingFormOptions;
  /** Student opened from elsewhere (?eleve=…). */
  preselectedClientId?: string;
  /** Quote opened from a validated starting evaluation (?heures=28&boite=manuelle): one driving-lessons line. */
  evaluationPrefill?: EvaluationPrefill;
  /** Link to the identity settings when it is incomplete (the gérant only). */
  canEditIdentity: boolean;
};

type EvaluationPrefill = { hours: number; gearbox: "manuelle" | "automatique" | null };

/**
 * The driving-lessons line of a quote made from the starting evaluation: the catalogue's lesson
 * line for the gearbox (its price and VAT), with the retained hours. Without any lesson line in the
 * catalogue, the price is left for the staff to type.
 */
function evaluationLine(options: BillingFormOptions, prefill: EvaluationPrefill): LineDraft {
  const gearbox = prefill.gearbox;
  const lessons = [...options.formulas, ...options.pricingFormulas].flatMap((f) => f.lines).filter((l) => /le[cç]on de conduite/i.test(l.label));
  const source = (gearbox ? lessons.find((l) => l.label.toLowerCase().includes(gearbox)) : undefined) ?? lessons[0];
  if (!source) return { key: "evaluation", label: "Leçon de conduite", quantity: String(prefill.hours), unit: "", vat: String(options.defaultVatRate) };
  return draftFromLine({ label: source.label, quantity: prefill.hours, unitPriceHt: source.unitPriceHt, vatRate: source.vatRate }, "evaluation");
}

/**
 * New quote or invoice: the client (a student whose details are filled in, or typed by hand),
 * the date, the lines (formulas of the catalogue and free lines), the validity of a quote and a
 * note. Totals are previewed as you type; the API computes the real amounts.
 */
export function DocumentForm({ kind, options, preselectedClientId, evaluationPrefill, canEditIdentity }: DocumentFormProps) {
  const isQuote = kind === "devis";
  const [state, formAction] = useActionState(createDocumentAction, INITIAL_DOCUMENT_FORM_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const initialClient = options.clients.find((c) => c.kind === "eleve" && c.id === preselectedClientId) ?? null;
  const [client, setClient] = useState<BillingClientChoice | null>(initialClient);
  const [name, setName] = useState(initialClient?.name ?? "");
  const [address, setAddress] = useState(initialClient?.address ?? "");
  const [email, setEmail] = useState(initialClient?.email ?? "");
  const [phone, setPhone] = useState(initialClient?.phone ?? "");
  const [issuedOn, setIssuedOn] = useState(options.today);
  const [title, setTitle] = useState(evaluationPrefill ? `Formation au permis : ${evaluationPrefill.hours} h de conduite` : "");
  const [lines, setLines] = useState<LineDraft[]>(() => (evaluationPrefill ? [evaluationLine(options, evaluationPrefill)] : []));
  const [validity, setValidity] = useState(String(options.defaultQuoteValidityDays));
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [formulaId, setFormulaId] = useState("");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const keySeq = useRef(0);
  const newKey = () => `l${++keySeq.current}`;

  const linesHeadingId = useId();
  const pickerHintId = useId();
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const totals = previewTotals(lines);

  function selectClient(choice: BillingClientChoice | null) {
    setClient(choice);
    if (choice) {
      setName(choice.name);
      setAddress(choice.address);
      setEmail(choice.email ?? "");
      setPhone(choice.phone ?? "");
    }
  }

  function addFormula() {
    const formula = [...options.formulas, ...options.pricingFormulas].find((f) => f.id === formulaId);
    if (!formula) return;
    const added = formula.lines.map((line) => draftFromLine(line, newKey()));
    setLines((current) => [...current, ...added]);
    setFocusKey(added[0]?.key ?? null);
    if (!title.trim()) setTitle(formula.name);
    setFormulaId("");
  }

  const minDate = isQuote ? undefined : (options.lastInvoiceDay ?? undefined);
  const blocked = !options.identityComplete;
  // Only when blocked: SubmitButton also disables the other submit buttons while one is pending.
  const blockedProps = blocked ? { disabled: true } : {};
  const fixedError = state.status === "error" && state.message && state.code !== "champs";

  return (
    <form
      ref={formRef}
      key={state.attempt ?? 0}
      action={formAction}
      noValidate
      aria-describedby={blocked ? "identite-incomplete" : undefined}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="clientKind" value={client ? client.kind : "manuel"} />
      <input type="hidden" name="clientRef" value={client ? client.id : ""} />

      <div className="min-w-0 space-y-6">
        {blocked && (
          <Alert
            tone="warning"
            title="L'identité de l'auto-école est incomplète"
            action={
              canEditIdentity ? (
                <Link href="/gestion/reglages#identite" className={buttonStyles({ variant: "secondary" })}>
                  <Settings className="size-4" aria-hidden />
                  Compléter l&apos;identité
                </Link>
              ) : undefined
            }
          >
            <span id="identite-incomplete">
              Raison sociale, SIRET, agrément et coordonnées sont imprimés sur chaque {isQuote ? "devis" : "facture"}.{" "}
              {canEditIdentity ? "Complétez-les une fois dans les réglages." : "Demandez au gérant de les compléter dans les réglages."}
            </span>
          </Alert>
        )}
        {fixedError && (
          <div ref={alertRef} tabIndex={-1} className="outline-none">
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          </div>
        )}
        {state.status === "error" && state.code === "champs" && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}

        <Card>
          <CardHeader title="Client" description="Choisissez un élève : son nom, son adresse, son e-mail et son téléphone sont repris de son dossier." />
          <CardBody className="space-y-4">
            <ClientPicker clients={options.clients} selected={client} onSelect={selectClient} error={errors?.client} hintId={pickerHintId} />
            <p id={pickerHintId} className="-mt-2 text-sm text-ink-subtle">
              {client ? "Vous pouvez encore corriger ses coordonnées ci-dessous pour ce document." : "Client hors élèves (entreprise, financeur…) : saisissez-le à la main."}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Nom du client"
                name="clientName"
                required
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={errors?.["client.name"]}
                maxLength={120}
                className="sm:col-span-2"
              />
              <Field label="Adresse du client" required error={errors?.["client.address"]} hint="Rue, puis code postal et ville, sur deux lignes." className="sm:col-span-2">
                {({ id, describedBy, invalid }) => (
                  <textarea
                    id={id}
                    name="clientAddress"
                    rows={2}
                    required
                    maxLength={300}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={cn(inputStyles, "h-auto min-h-24 py-3")}
                  />
                )}
              </Field>
              <TextField
                label="E-mail"
                name="clientEmail"
                type="email"
                inputMode="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors?.["client.email"]}
              />
              <TextField
                label="Téléphone"
                name="clientPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={errors?.["client.phone"]}
              />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Détails" description="Ajoutez une formule du catalogue, puis ajustez ou complétez les lignes." />
          <CardBody className="space-y-5">
            {evaluationPrefill && (
              <Alert tone="info" title="Prérempli d'après l'évaluation de départ">
                {evaluationPrefill.hours} h de conduite retenues au bilan signé, au tarif horaire du catalogue. Ajoutez les autres
                prestations (frais de dossier, code…) et vérifiez les prix avant d&apos;enregistrer.
              </Alert>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Date d'émission"
                name="issuedOn"
                type="date"
                required
                value={issuedOn}
                min={minDate}
                max={options.today}
                onChange={(e) => setIssuedOn(e.target.value)}
                error={errors?.issuedOn}
                hint={
                  !isQuote && options.lastInvoiceDay
                    ? `Au plus tôt le ${formatDateShort(`${options.lastInvoiceDay}T12:00:00Z`)}, date de la dernière facture : la numérotation suit l'ordre chronologique.`
                    : undefined
                }
              />
              <TextField
                label="Titre"
                name="title"
                required
                autoComplete="off"
                maxLength={120}
                placeholder="Formule B AAC manuelle 20 h"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                error={errors?.title}
                hint="Imprimé au-dessus des lignes. Repris de la première formule ajoutée."
              />
            </div>

            <div className="rounded-2xl bg-subtle/70 p-4">
              <Field label="Ajouter une formule" hint="Les lignes et les prix viennent du catalogue des formules et des tarifs de l'auto-école (Réglages).">
                {({ id, describedBy }) => (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      id={id}
                      aria-describedby={describedBy}
                      value={formulaId}
                      onChange={(e) => setFormulaId(e.target.value)}
                      className={cn(inputStyles, "min-w-0 sm:flex-1")}
                    >
                      <option value="">Choisir une formule…</option>
                      {[
                        { label: "Formules détaillées", formulas: options.formulas },
                        { label: "Forfaits et packs d'heures (tarifs)", formulas: options.pricingFormulas },
                      ]
                        .filter((group) => group.formulas.length > 0)
                        .map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.formulas.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} · {formatCurrency(toEuros(f.totals.totalTtc))} TTC
                              </option>
                            ))}
                          </optgroup>
                        ))}
                    </select>
                    <Button variant="secondary" size="lg" onClick={addFormula} disabled={!formulaId} icon={<ListPlus className="size-4" aria-hidden />}>
                      Ajouter
                    </Button>
                  </div>
                )}
              </Field>
            </div>

            <div>
              <h3 id={linesHeadingId} className="mb-3 text-sm font-semibold text-ink">
                Lignes du {isQuote ? "devis" : "document"} <span className="font-normal text-ink-subtle">({lines.length})</span>
              </h3>
              {errors?.lines && (
                <p className="mb-3 text-sm font-medium text-danger" role="alert">
                  {errors.lines}
                </p>
              )}
              {lines.length === 0 && (
                <p className="mb-2 rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-ink-muted">
                  Aucune ligne pour l&apos;instant : ajoutez une formule ou une ligne libre.
                </p>
              )}
              <LinesEditor
                lines={lines}
                onChange={(next) => {
                  setLines(next);
                  setFocusKey(null);
                }}
                newKey={newKey}
                defaultVatRate={options.defaultVatRate}
                errors={errors}
                labelledBy={linesHeadingId}
                focusKey={focusKey}
              />
            </div>

            {isQuote && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Validité du devis (jours)"
                  name="validityDays"
                  inputMode="numeric"
                  required
                  value={validity}
                  onChange={(e) => setValidity(e.target.value)}
                  error={errors?.validityDays}
                  hint={`Par défaut ${options.defaultQuoteValidityDays} jours (Réglages). Après, le devis passe « Expiré ».`}
                />
              </div>
            )}

            {showNote || note ? (
              <Field label="Note" error={errors?.note} hint="Imprimée sous les totaux (conditions, précisions…). 1 000 caractères au plus.">
                {({ id, describedBy, invalid }) => (
                  <textarea
                    id={id}
                    name="note"
                    rows={3}
                    maxLength={1000}
                    ref={noteRef}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className={cn(inputStyles, "h-auto min-h-24 py-3")}
                  />
                )}
              </Field>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  setShowNote(true);
                  // Opened to type in it: focus it once rendered.
                  requestAnimationFrame(() => noteRef.current?.focus());
                }} icon={<NotebookPen className="size-4" aria-hidden />} className="-ml-2">
                Ajouter une note
              </Button>
            )}
          </CardBody>
        </Card>
      </div>

      <aside aria-label="Récapitulatif" className="lg:sticky lg:top-8">
        <Card>
          <CardHeader
            title={isQuote ? "Récapitulatif du devis" : "Récapitulatif de la facture"}
            description={`${lines.length} ${lines.length > 1 ? "lignes" : "ligne"} · aperçu calculé ligne par ligne`}
            icon={isQuote ? <FilePlus2 className="size-5" aria-hidden /> : <ReceiptText className="size-5" aria-hidden />}
          />
          <CardBody>
            <TotalsSummary totals={totals} />
            <div className="mt-6 flex flex-col gap-2">
              {isQuote ? (
                <>
                  <SubmitButton name="intent" value="emettre" size="lg" fullWidth {...blockedProps} pendingLabel="Création…">
                    Créer le devis
                  </SubmitButton>
                  <SubmitButton name="intent" value="brouillon" variant="secondary" fullWidth {...blockedProps} pendingLabel="Enregistrement…">
                    Enregistrer en brouillon
                  </SubmitButton>
                  <p className="mt-1 text-sm text-ink-subtle">Le devis reçoit son numéro. Vous pourrez ensuite l&apos;envoyer à l&apos;élève ou le télécharger.</p>
                </>
              ) : (
                <>
                  <SubmitButton name="intent" value="emettre" size="lg" fullWidth {...blockedProps} pendingLabel="Émission…">
                    Émettre la facture
                  </SubmitButton>
                  <p className="mt-1 text-sm text-ink-subtle">
                    Une facture émise reçoit le numéro suivant et ne se modifie plus : en cas d&apos;erreur, elle s&apos;annule par un avoir.
                  </p>
                </>
              )}
            </div>
          </CardBody>
        </Card>
      </aside>
    </form>
  );
}
