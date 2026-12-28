"use server";

// Server Actions of the training contract (staff): « Créer le contrat », each step of the wizard
// saved as a draft, the hours alert, « Valider le contrat & lancer la signature » /
// « Revenir au brouillon », the
// face-to-face signatures and the remote requests. Every action calls @/lib/api/contrats, which
// checks the rights again (contrats.gerer, contrats.signer, eleves.gerer) and the subscription.
// « Enregistrer et continuer » (intent=continuer, next=<step>) opens the next step once saved.

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import {
  autofillContractCompliance,
  cancelContract,
  chooseContractConclusionMode,
  chooseContractFormula,
  createContract,
  getContract,
  keepContractTexts,
  resolveContractHoursGap,
  revertContractToDraft,
  saveContractControl,
  saveContractEvaluation,
  saveContractFormula,
  saveContractPayment,
  saveContractStudent,
  sendContractForRemoteSignature,
  setContractDiscount,
  signContractInPerson,
  submitContractForSignature,
} from "@/lib/api/contrats";
import { parseEuros, parseQuantity } from "@/lib/billing-amounts";
import { GRID_MAX } from "@/lib/school-grid";
import {
  CONTRACT_PAYMENT_METHODS,
  CONTRACT_SPLITS,
  FOLLOW_UPS,
  GUARDIAN_QUALITIES,
  SIGNATURE_ACKNOWLEDGEMENT,
  UNIT_PRICE_KINDS,
} from "@/lib/contract-rules";
import type {
  ContractConclusionMode,
  ContractDiscountKind,
  ContractFollowUp,
  ContractLineInput,
  ContractPaymentMethod,
  ContractSignatureChannel,
  ContractSignerRole,
  ContractSplit,
  EvaluationSupport,
  FieldSignature,
  GuardianQuality,
  LineUnit,
  NephStatus,
  StudentInput,
  UnitPriceKind,
} from "@/lib/types";
import type { ContractActionState } from "./action-state";
import { CONTRACT_ID_PATTERN, contractHref, isStepId } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const STUDENT_ID = /^[\w-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };
type Outcome = { ok: true; message?: string } | Failure;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function invalid(fieldErrors: Record<string, string>, error = "Vérifiez les champs signalés."): Failure {
  return { ok: false, code: "invalide", error, fieldErrors };
}

/**
 * Common path of the wizard's actions: the contract id, the call, the API's answer by field, then
 * the next step (« Enregistrer et continuer ») or a refresh of the page with a confirmation.
 */
async function run(
  prev: ContractActionState,
  formData: FormData,
  call: (id: string) => Promise<Outcome>,
  success: string,
): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "contractId");
  if (!CONTRACT_ID_PATTERN.test(id)) {
    return { status: "error", code: "introuvable", message: "Contrat introuvable. Rechargez la page.", attempt };
  }
  let result: Outcome;
  try {
    result = await call(id);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!result.ok) {
    // Reread on a page that is out of date: show the contract as it is now.
    if (result.code === "version") refresh();
    return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  }
  const next = read(formData, "next");
  if (read(formData, "intent") === "continuer" && isStepId(next)) redirect(contractHref(id, next));
  refresh();
  return { status: "success", message: result.message ?? success, attempt };
}

/** The mode of conclusion, saved on its own: `rev` counts the choices, an older one never replaces a newer one. */
export async function chooseConclusionModeAction(contractId: string, conclusionMode: ContractConclusionMode, rev: number): Promise<{ ok: boolean; message?: string }> {
  if (!CONTRACT_ID_PATTERN.test(contractId)) return { ok: false, message: "Contrat introuvable. Rechargez la page." };
  const result = await chooseContractConclusionMode(contractId, { conclusionMode, rev });
  if (result.ok || result.code === "perime") refresh();
  return result.ok ? { ok: true } : { ok: false, message: result.error };
}

// ---------------------------------------------------------------------------
// Draft

/** « Créer le contrat » (student file, list, Administratif): the draft, then its first step. */
export async function createContractAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  if (!STUDENT_ID.test(studentId)) {
    return {
      status: "error",
      code: "champs",
      message: "Choisissez l'élève du contrat.",
      fieldErrors: { studentId: "Choisissez l'élève du contrat." },
      attempt,
    };
  }
  let contractId: string;
  try {
    const result = await createContract(studentId);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    contractId = result.data.contract.id;
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(contractHref(contractId, "eleve"));
}

/**
 * Step 1: completes the student's file from the contract (birth place, NEPH or its status,
 * address, legal guardian). The guardian's phone and e-mail already in the file are kept when the
 * form does not show them (they are masked there).
 */
export async function saveStudentStepAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      const patch: Partial<StudentInput> = { birthPlace: read(formData, "birthPlace") || null };
      if (read(formData, "nephShown") === "1") {
        const status = read(formData, "nephStatus") as NephStatus;
        const neph = read(formData, "neph").replace(/\s/g, "");
        patch.neph = neph || null;
        if (status === "demande_en_cours" || status === "a_demander") patch.nephStatus = status;
      }
      if (read(formData, "addressShown") === "1") {
        patch.address = {
          line1: read(formData, "address.line1"),
          postalCode: read(formData, "address.postalCode"),
          city: read(formData, "address.city"),
        };
      }
      if (read(formData, "guardianShown") === "1") {
        const detail = await getContract(id);
        if (!detail) return { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
        const current = detail.profile.legalGuardian;
        const quality = read(formData, "legalGuardian.quality") as GuardianQuality;
        const same = read(formData, "legalGuardian.sameAddress") === "1";
        patch.legalGuardian = {
          name: read(formData, "legalGuardian.name"),
          // Masked in the form when the file has them: kept as they are.
          phone: formData.has("legalGuardian.phone") ? read(formData, "legalGuardian.phone") : (current?.phone ?? ""),
          email: formData.has("legalGuardian.email") ? read(formData, "legalGuardian.email") : (current?.email ?? ""),
          quality: GUARDIAN_QUALITIES.includes(quality) ? quality : null,
          sameAddressAsStudent: same,
          address: same
            ? null
            : {
                line1: read(formData, "legalGuardian.address.line1"),
                postalCode: read(formData, "legalGuardian.address.postalCode"),
                city: read(formData, "legalGuardian.address.city"),
              },
        };
      }
      return saveContractStudent(id, patch);
    },
    "Dossier de l'élève mis à jour.",
  );
}

/** Step 2: the evaluation (attached, or typed from a paper sheet), the planned start and the duration. */
export async function saveEvaluationStepAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      const fieldErrors: Record<string, string> = {};
      const mode = read(formData, "mode");
      const startDate = read(formData, "startDate");
      const durationRaw = read(formData, "durationMonths");
      const durationMonths = /^\d{1,2}$/.test(durationRaw) ? Number(durationRaw) : NaN;
      if (!DAY.test(startDate)) fieldErrors.startDate = "Indiquez la date de début prévue.";
      if (!Number.isInteger(durationMonths)) fieldErrors.durationMonths = "Durée en mois, de 1 à 36.";
      if (mode !== "auto" && mode !== "bureau") fieldErrors["evaluation.mode"] = "Choisissez la source de l'évaluation.";
      let hours = NaN;
      let practicalPoints: number | null = null;
      if (mode === "bureau") {
        hours = parseQuantity(read(formData, "evaluation.hours")) ?? NaN;
        if (!Number.isFinite(hours)) fieldErrors["evaluation.hours"] = "Heures évaluées, par exemple 28 ou 28,5.";
        const points = read(formData, "evaluation.practicalPoints");
        if (points) {
          practicalPoints = /^\d{1,2}([.,]\d)?$/.test(points) ? Number(points.replace(",", ".")) : NaN;
          if (Number.isNaN(practicalPoints)) fieldErrors["evaluation.practicalPoints"] = `Score entre 0 et ${GRID_MAX}, par exemple 17,3, ou laissez vide.`;
        }
        if (!DAY.test(read(formData, "evaluation.date"))) fieldErrors["evaluation.date"] = "Indiquez la date de l'évaluation.";
      }
      if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
      return saveContractEvaluation(id, {
        evaluation: mode === "bureau" ? { mode: "bureau", date: read(formData, "evaluation.date"), hours, practicalPoints } : { mode: "auto" },
        startDate,
        durationMonths,
      });
    },
    "Évaluation et durée enregistrées.",
  );
}

/** Step 2: retains a catalogue formula (its lines are copied) or the custom formula. */
export async function chooseFormulaAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      const formulaId = read(formData, "formulaId");
      if (formulaId !== "personnalisee" && !CONTRACT_ID_PATTERN.test(formulaId)) {
        return { ok: false, code: "introuvable", error: "Formule introuvable. Rechargez la page." };
      }
      return chooseContractFormula(id, formulaId === "personnalisee" ? null : formulaId);
    },
    "Formule retenue : ses prestations sont copiées dans le contrat.",
  );
}

type LinePayload = { label?: unknown; quantity?: unknown; unit?: unknown; unitPriceHt?: unknown; vatRate?: unknown; driving?: unknown };
type FormulaPayload = {
  name?: unknown;
  lines?: unknown;
  unitPrices?: unknown;
  cancellationRule?: { noticeHours?: unknown; text?: unknown };
};

const asText = (value: unknown) => (typeof value === "string" ? value : "");

/** Step 2: lines, unit prices outside the package, cancellation rule (and the custom formula's name). */
export async function saveFormulaStepAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      let payload: FormulaPayload;
      try {
        payload = JSON.parse(read(formData, "payload") || "{}") as FormulaPayload;
      } catch {
        return { ok: false, code: "invalide", error: "Formulaire illisible. Rechargez la page." };
      }
      const fieldErrors: Record<string, string> = {};
      const rawLines = Array.isArray(payload.lines) ? (payload.lines as LinePayload[]).slice(0, 40) : [];
      const lines: ContractLineInput[] = rawLines.map((line, i) => {
        const quantity = parseQuantity(asText(line.quantity));
        const unitPriceHt = parseEuros(asText(line.unitPriceHt));
        if (quantity === null || quantity <= 0) fieldErrors[`lines.${i}.quantity`] = "Quantité positive, par exemple 1 ou 20.";
        if (unitPriceHt === null || unitPriceHt < 0) fieldErrors[`lines.${i}.unitPriceHt`] = "Prix HT en euros, par exemple 45,00.";
        return {
          label: asText(line.label).trim(),
          quantity: quantity ?? 0,
          unit: asText(line.unit) as LineUnit,
          unitPriceHt: unitPriceHt ?? 0,
          vatRate: Number(asText(line.vatRate)),
          driving: line.driving === true,
        };
      });
      const rawPrices = Array.isArray(payload.unitPrices) ? (payload.unitPrices as Array<{ kind?: unknown; priceTtc?: unknown }>) : [];
      const unitPrices: Array<{ kind: UnitPriceKind; priceTtc: number }> = [];
      for (const item of rawPrices) {
        const kind = asText(item.kind) as UnitPriceKind;
        if (!UNIT_PRICE_KINDS.includes(kind)) continue;
        const price = parseEuros(asText(item.priceTtc));
        if (price === null || price < 0) fieldErrors[`unitPrices.${kind}`] = "Prix TTC en euros, par exemple 60,00.";
        else unitPrices.push({ kind, priceTtc: price });
      }
      const noticeRaw = asText(payload.cancellationRule?.noticeHours).trim();
      const noticeHours = /^\d{1,3}$/.test(noticeRaw) ? Number(noticeRaw) : NaN;
      if (!Number.isInteger(noticeHours)) fieldErrors["cancellationRule.noticeHours"] = "Délai en heures, par exemple 48.";
      if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
      return saveContractFormula(id, {
        ...(typeof payload.name === "string" ? { name: payload.name } : {}),
        lines,
        unitPrices,
        cancellationRule: { noticeHours, text: asText(payload.cancellationRule?.text) },
      });
    },
    "Prestations et tarifs enregistrés.",
  );
}

/** The hours alert: « Ajouter un complément » or « Garder la formule » (acknowledgement ticked). */
export async function resolveHoursGapAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const decision = read(formData, "decision");
  return run(
    prev,
    formData,
    async (id) => {
      if (decision !== "complement" && decision !== "garder") return { ok: false, code: "invalide", error: "Choisissez : ajouter un complément ou garder la formule." };
      if (decision === "garder" && read(formData, "ack") !== "1") {
        return invalid({ ack: "Cochez la case pour confirmer que vous gardez la formule malgré l'écart." }, "Confirmez d'abord l'écart d'heures.");
      }
      return resolveContractHoursGap(id, decision);
    },
    decision === "complement" ? "Complément d'heures ajouté aux prestations." : "Formule gardée : l'écart est confirmé et rappelé au contrôle.",
  );
}

/** « Privilège gérant »: grants a discount, or removes it (« Aucune remise »). */
export async function setDiscountAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const kind = read(formData, "discount");
  return run(prev, formData, (id) => setContractDiscount(id, kind === "aucune" ? null : (kind as ContractDiscountKind)), kind === "aucune" ? "Aucune remise sur ce contrat." : "Remise ajoutée à l'article 3.");
}

/** Step 3: fractionnement, moyen, règle de suivi, and the schedule (typed, or « Recalculer »). */
export async function savePaymentStepAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const recalculate = read(formData, "intent") === "recalculer";
  return run(
    prev,
    formData,
    async (id) => {
      const fieldErrors: Record<string, string> = {};
      const split = Number(read(formData, "split")) as ContractSplit;
      const method = read(formData, "method") as ContractPaymentMethod;
      const followUp = read(formData, "followUp") as ContractFollowUp;
      if (!CONTRACT_SPLITS.includes(split)) fieldErrors["payment.split"] = "Choisissez le fractionnement.";
      if (!CONTRACT_PAYMENT_METHODS.includes(method)) fieldErrors["payment.method"] = "Choisissez le moyen de paiement.";
      if (!FOLLOW_UPS.includes(followUp)) fieldErrors["payment.followUp"] = "Choisissez la règle de suivi.";
      let instalments: Array<{ dueDate: string; amount: number }> | undefined;
      if (!recalculate && read(formData, "edited") === "1") {
        let rows: Array<{ dueDate?: unknown; amount?: unknown }> = [];
        try {
          const parsed = JSON.parse(read(formData, "instalments") || "[]");
          rows = Array.isArray(parsed) ? parsed.slice(0, 4) : [];
        } catch {
          rows = [];
        }
        instalments = rows.map((row, i) => {
          const dueDate = asText(row.dueDate);
          const amount = parseEuros(asText(row.amount));
          if (!DAY.test(dueDate)) fieldErrors[`payment.instalments.${i}.dueDate`] = "Indiquez la date de l'échéance.";
          if (amount === null || amount <= 0) fieldErrors[`payment.instalments.${i}.amount`] = "Montant en euros, par exemple 496,67.";
          return { dueDate, amount: amount ?? 0 };
        });
      }
      if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
      return saveContractPayment(id, { split, method, followUp, ...(instalments ? { instalments } : {}) });
    },
    recalculate ? "Échéancier recalculé." : "Règlement et échéancier enregistrés.",
  );
}

/** Step 4: mode of conclusion (decides the 14-day withdrawal) and special conditions. */
export async function saveControlStepAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      const support = read(formData, "support") as EvaluationSupport;
      const saved = await saveContractControl(id, {
        specialConditions: read(formData, "specialConditions"),
        compliance: {
          place: read(formData, "place"),
          support: support || null,
          evaluator: read(formData, "evaluator"),
          evaluatorLicence: read(formData, "evaluatorLicence"),
          evaluatorLicenceDate: read(formData, "evaluatorLicenceDate") || null,
          theory: read(formData, "theory"),
          practice: read(formData, "practice"),
          examRegistration: read(formData, "examRegistration"),
          rulesAnnexed: read(formData, "rulesAnnexed") === "1",
        },
      });
      const intent = read(formData, "intent");
      // What is typed is saved first: neither button works on an older text.
      if (saved.ok && intent === "modele") {
        const kept = await keepContractTexts(id);
        return kept.ok ? { ok: true, message: "Textes gardés comme modèle pour les prochains contrats." } : kept;
      }
      if (saved.ok && intent === "completer") {
        const filled = await autofillContractCompliance(id);
        if (!filled.ok) return filled;
        const { filled: count, missing } = filled.data;
        const done = count === 0 ? "Aucun champ vide à compléter depuis vos réglages." : `${count} champ${count > 1 ? "s complétés" : " complété"}.`;
        return { ok: true, message: `${done}${missing.length > 0 ? ` Sans source, à saisir : ${missing.join(", ")}.` : ""}` };
      }
      return saved;
    },
    "Conformité enregistrée.",
  );
}

/** « Valider le contrat & lancer la signature »: the content is frozen, then the signatures step opens. */
export async function submitForSignatureAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  formData.set("intent", "continuer");
  formData.set("next", "signatures");
  return run(
    prev,
    formData,
    (id) =>
      submitContractForSignature(id, {
        reread: read(formData, "reread") === "1",
        version: read(formData, "version"),
        channel: read(formData, "channel") as ContractSignatureChannel,
      }),
    "Le contrat est prêt à être signé.",
  );
}

/** « Revenir au brouillon »: the signatures already given are cleared. */
export async function revertToDraftAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  formData.set("intent", "continuer");
  formData.set("next", "validation");
  return run(prev, formData, (id) => revertContractToDraft(id), "Le contrat est revenu au brouillon.");
}

/** Abandons a draft (or a contract to sign): kept in the list as « Annulé ». */
export async function cancelContractAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(
    prev,
    formData,
    async (id) => {
      const reason = read(formData, "reason").replace(/\s+/g, " ");
      if (reason.length < 3 || reason.length > 300) return invalid({ reason: "Indiquez le motif (3 à 300 caractères) : il reste au journal du contrat." });
      return cancelContract(id, reason);
    },
    "Contrat annulé.",
  );
}

// ---------------------------------------------------------------------------
// Signatures

const ROLES: ContractSignerRole[] = ["etablissement", "eleve", "representant_legal"];

/** The drawing posted by the pad: { format: "strokes", strokes } (the API checks the points). */
function readDrawing(raw: string): Extract<FieldSignature, { format: "strokes" }> | null {
  try {
    const value = JSON.parse(raw) as { format?: unknown; strokes?: unknown };
    if (value?.format !== "strokes" || !Array.isArray(value.strokes)) return null;
    return { format: "strokes", strokes: value.strokes as Array<Array<[number, number]>> };
  } catch {
    return null;
  }
}

/** A face-to-face signature on this device (the school's needs contrats.signer). At the last one the API seals the contract. */
export async function signInPersonAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "contractId");
  const role = read(formData, "role") as ContractSignerRole;
  const amendmentId = read(formData, "amendmentId") || null;
  if (!CONTRACT_ID_PATTERN.test(id) || !ROLES.includes(role) || (amendmentId !== null && !CONTRACT_ID_PATTERN.test(amendmentId))) {
    return { status: "error", code: "introuvable", message: "Signature impossible sur ce contrat. Rechargez la page.", attempt };
  }
  const drawing = readDrawing(read(formData, "signature"));
  if (!drawing || drawing.strokes.length === 0) {
    return { status: "error", code: "signature_invalide", message: "Tracez la signature dans le cadre avant de valider.", fieldErrors: { signature: "Tracez la signature dans le cadre." }, attempt };
  }
  if (read(formData, "acknowledged") !== "1") {
    return {
      status: "error",
      code: "acquittement",
      message: `Cochez « ${SIGNATURE_ACKNOWLEDGEMENT} »`,
      fieldErrors: { acknowledged: "Cochez « Lu et approuvé » pour confirmer avoir lu le contrat." },
      attempt,
    };
  }
  let sealed = false;
  try {
    const result = await signContractInPerson(
      id,
      { role, signature: drawing, acknowledged: true, device: read(formData, "device").slice(0, 80) || undefined },
      amendmentId,
    );
    if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    sealed = result.data.sealed;
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  refresh();
  return {
    status: "success",
    message: sealed ? "Dernière signature reçue : le contrat est signé et verrouillé." : "Signature enregistrée et horodatée.",
    attempt,
  };
}

/** « Créer le lien de signature » of the student (their space) and / or the legal guardian (parent space). Nothing is sent from here. */
export async function sendRemoteSignatureAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const roles = formData
    .getAll("role")
    .filter((r): r is "eleve" | "representant_legal" => r === "eleve" || r === "representant_legal");
  return run(
    prev,
    formData,
    async (id) => {
      if (roles.length === 0) return { ok: false, code: "invalide", error: "Choisissez pour qui créer le lien de signature." };
      const amendmentId = read(formData, "amendmentId") || null;
      return sendContractForRemoteSignature(id, roles, amendmentId);
    },
    roles.length > 1 ? "Liens créés : transmettez à chacun le sien, par e-mail ou SMS." : "Lien créé : transmettez-le par e-mail ou SMS.",
  );
}
