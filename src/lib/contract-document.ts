// View-model of the training contract document (A4, model « Contrat_enseignement_conduite_V1 »):
// everything the document shows, in the order of the model, already worded and formatted (fr-FR,
// Europe/Paris, EUR), so the document component of the gestion, élève and parent spaces stays
// dumb. Pure: safe on the client and the server. Never call it with a date computed during render:
// pass the `now` the API returned.

import { formatVatRate } from "@/lib/billing-amounts";
import { formatGridScore } from "@/lib/school-grid";
import {
  CONTRACT_PAYMENT_METHOD_LABELS,
  CONTRACT_STATUS_LABELS,
  EVALUATION_SUPPORT_LABELS,
  FOLLOW_UP_LABELS,
  GUARDIAN_QUALITY_LABELS,
  NEPH_STATUS_LABELS,
  SIGNATURE_MENTION,
  SPLIT_LABELS,
  affiConditions,
  categoryLabel,
  offsetLabel,
  quantityLabel,
  trackTitle,
} from "@/lib/contract-rules";
import { formatCurrency, formatDateShort, formatHours, formatTime, formatUtc } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import { addressLines } from "@/lib/student-contact";
import type {
  BillingTotals,
  ContractAmendment,
  ContractInstalment,
  ContractLine,
  ContractPayment,
  ContractRubric,
  ContractSeal,
  ContractSigner,
  FieldSignature,
  PaymentMethod,
  PostalAddress,
  EvaluationBilan,
  TrainingContract,
} from "@/lib/types";

/** What the document needs: a contract as the staff reads it, or as the student / parent does (ClientContract). */
export type ContractDocumentSource = Omit<TrainingContract, "completeness" | "steps" | "createdBy" | "evaluationMode">;

/** Written in a draft wherever the contract still lacks something. */
export const TO_COMPLETE = "À compléter";

/** A row of a two-column table: label, then one or more lines. `rubric`: where it is completed. */
export type DocumentRow = { label: string; lines: string[]; emphasis?: boolean; rubric?: ContractRubric["id"] };

export type DocumentBox = { title: string; lines: string[]; rubric?: ContractRubric["id"] };

export type DocumentLineRow = {
  code: string;
  label: string;
  /** « 1 forfait », « 30 heures ». */
  quantity: string;
  unitPriceHt: string;
  vatRate: string;
  totalTtc: string;
  driving: boolean;
};

export type DocumentTotalRow = { label: string; value: string; emphasis: boolean };

export type DocumentInstalmentRow = {
  /** « 1 / 3 ». */
  instalment: string;
  /** « Payée », « Programmée », « En retard », « Remplacée », « Prévue » (never the colour alone). */
  status: string;
  statusKind: "payee" | "programmee" | "en_retard" | "remplacee" | "prevue";
  /** « 496,67 € TTC ». */
  amount: string;
  /** « À la signature (23/11/2026) » then the mode or the payment. */
  lines: string[];
};

export type DocumentSignatureColumn = {
  heading: string;
  name: string;
  lines: string[];
  /** « Mention : « Lu et approuvé » » once signed. */
  mention: string | null;
  /** « Signé le 23/11/2026 à 10:14 (heure de Paris) · face à face », null while waiting. */
  signedAt: string | null;
  drawing: FieldSignature | null;
  pending: boolean;
};

export type DocumentCertification = {
  title: string;
  sha256: string;
  /** « Tablette de l'accueil · IP 203.0.113.42 ». */
  device: string;
  sealedAt: string;
  verified: boolean;
  /** « Empreinte vérifiée : le contenu est celui qui a été signé. » / « Empreinte non conforme… ». */
  verification: string;
};

export type DocumentAmendment = {
  reference: string;
  title: string;
  status: string;
  reason: string;
  rows: DocumentLineRow[];
  totals: DocumentTotalRow[];
  /** "echeancier": the new schedule of what is left to pay. */
  scheduleTitle: string;
  schedule: DocumentInstalmentRow[];
  signatures: DocumentSignatureColumn[];
  certification: DocumentCertification | null;
};

export type ContractDocumentModel = {
  /** « Brouillon » or « Annulé »: never on a contract sent for signature (print it as a watermark). */
  watermark: string | null;
  legalHeader: string;
  title: string;
  subtitle: string;
  logoUrl: string | null;
  summary: { establishment: string[]; reference: string; status: string; validity: string[] };
  /** Identity lines under the summary (address, approval, SIRET, guarantee, mediator). */
  schoolLines: string[];
  article1: { title: string; school: { title: string; rows: DocumentRow[] }; candidate: { title: string; rows: DocumentRow[] } };
  article2: { title: string; paragraph: string; boxes: DocumentBox[]; forecast: string };
  article3: { title: string; rows: DocumentLineRow[]; unitPrices: string; totals: DocumentTotalRow[] };
  article4: { title: string; rows: DocumentInstalmentRow[]; note: string };
  article5: { title: string; cancellation: { title: string; text: string }; validity: { title: string; text: string } };
  article6: { title: string; text: string };
  specialConditions: { title: string; text: string } | null;
  signatures: { title: string; columns: DocumentSignatureColumn[] };
  certification: DocumentCertification | null;
  /** The validated evaluation sheet printed after the contract; null without one. */
  annex: { sheet: EvaluationBilan; schoolName: string } | null;
  amendments: DocumentAmendment[];
};

// ---------------------------------------------------------------------------
// Formatting helpers

const day = (key: string) => formatDateShort(parisDateTime(key, 12).toISOString());
const euros = (cents: number) => formatCurrency(cents / 100);
const address = addressLines;
const at = (iso: string) => `${formatDateShort(iso)} à ${formatTime(iso)}`;

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  carte: "Carte bancaire",
  klarna: "Klarna",
  especes: "Espèces",
  cheque: "Chèque",
  virement: "Virement",
};

const INSTALMENT_STATUS: Record<DocumentInstalmentRow["statusKind"], string> = {
  payee: "Payée",
  programmee: "Programmée",
  en_retard: "En retard",
  remplacee: "Remplacée (avenant)",
  prevue: "Prévue",
};

function lineRows(lines: ContractLine[], codeOf: (line: ContractLine, index: number) => string): DocumentLineRow[] {
  return lines.map((line, i) => ({
    code: codeOf(line, i),
    label: line.label,
    quantity: quantityLabel(line.quantity, line.unit),
    unitPriceHt: euros(line.unitPriceHt),
    vatRate: formatVatRate(line.vatRate),
    totalTtc: euros(line.totalTtc),
    driving: line.driving,
  }));
}

function totalRows(totals: BillingTotals): DocumentTotalRow[] {
  return [
    { label: "Total hors taxes (HT)", value: euros(totals.totalHt), emphasis: false },
    ...totals.vatByRate.map((v) => ({ label: `TVA (${formatVatRate(v.rate)})`, value: euros(v.vat), emphasis: false })),
    { label: "Total général TTC", value: euros(totals.totalTtc), emphasis: true },
  ];
}

function instalmentRows(payment: ContractPayment): DocumentInstalmentRow[] {
  const count = payment.instalments.length;
  const mode =
    payment.followUp === "prelevement_auto"
      ? "Prélèvement automatique (Stripe Connect)"
      : [payment.method ? CONTRACT_PAYMENT_METHOD_LABELS[payment.method] : null, payment.followUp ? FOLLOW_UP_LABELS[payment.followUp].toLowerCase() : null]
          .filter(Boolean)
          .join(" · ");
  return payment.instalments.map((i: ContractInstalment) => {
    const statusKind: DocumentInstalmentRow["statusKind"] = i.status ?? "prevue";
    const when = offsetLabel(i.offsetDays);
    const lines = [when ? `${when} (${day(i.dueDate)})` : `Le ${day(i.dueDate)}`];
    if (i.status === "payee") {
      lines.push(
        [`Payée le ${i.paidAt ? formatDateShort(i.paidAt) : day(i.dueDate)}`, i.paidMethod ? PAYMENT_METHOD_LABELS[i.paidMethod] : null, i.invoiceNumber ? `facture ${i.invoiceNumber}` : null]
          .filter(Boolean)
          .join(" · "),
      );
    } else if (mode) lines.push(mode);
    return { instalment: `${i.index} / ${count}`, status: INSTALMENT_STATUS[statusKind], statusKind, amount: `${euros(i.amount)} TTC`, lines };
  });
}

function signatureColumns(signers: ContractSigner[], school: ContractDocumentSource["school"]): DocumentSignatureColumn[] {
  return signers.map((s) => {
    const lines =
      s.role === "etablissement"
        ? [s.title, school.legalName, `Agrément ${school.approvalNumber}`, `${school.address.postalCode} ${school.address.city}`, `SIRET ${school.siret}`].filter(
            (l) => l.trim() !== "" && !/^(Agrément|SIRET)\s*$/.test(l),
          )
        : [s.title];
    const signature = s.signature;
    const channel = signature ? (signature.channel === "distance" ? " · signature à distance" : " · face à face") : "";
    return {
      heading: s.heading,
      name: s.name,
      lines,
      mention: signature ? `Mention : « ${SIGNATURE_MENTION} »` : null,
      signedAt: signature ? `${s.role === "etablissement" ? "Horodaté le" : "Signé le"} ${at(signature.signedAt)} (heure de Paris)${channel}` : null,
      drawing: signature ? signature.drawing : null,
      pending: signature === null,
    };
  });
}

function certificationOf(reference: string, seal: ContractSeal | null): DocumentCertification | null {
  if (!seal) return null;
  return {
    title: `Certification numérique et scellement d'intégrité — ${reference}`,
    sha256: seal.sha256,
    device: `${seal.device} · IP ${seal.ip}`,
    sealedAt: `Scellé le ${at(seal.sealedAt)} (heure de Paris), ${formatUtc(seal.sealedAt)}`,
    verified: seal.verified,
    verification: seal.verified
      ? "Empreinte vérifiée : le contenu est celui qui a été signé."
      : "Empreinte non conforme : le contenu enregistré ne correspond plus à celui qui a été signé.",
  };
}

const AMENDMENT_TITLES: Record<ContractAmendment["kind"], string> = {
  ajout_heures: "Ajout d'heures de conduite",
  echeancier: "Modification de l'échéancier",
  lignes_libres: "Prestations complémentaires",
};

// ---------------------------------------------------------------------------
// Model

/** Everything the A4 document shows, in the order of the model V1. `nowIso`: the API's `now`. */
export function buildContractDocument(contract: ContractDocumentSource, nowIso: string): ContractDocumentModel {
  void nowIso;
  const { school, student, guardian, training, evaluation, formula, payment } = contract;
  const signed = contract.status === "signe_verrouille";
  const minor = student.isMinor;
  const female = student.gender === "Femme";
  const draft = contract.status === "brouillon";
  const or = (value: string | null | undefined, otherwise = "") => value?.trim() || (draft ? TO_COMPLETE : otherwise);
  const whole = (a: PostalAddress) => Boolean(a.line1.trim() && a.postalCode.trim() && a.city.trim());

  // Summary and identity lines
  const validity = [`${training.durationMonths} mois`];
  if (training.startDate && training.endDate) validity.push(`du ${day(training.startDate)} au ${day(training.endDate)}`);
  else if (draft) validity.push(`début : ${TO_COMPLETE}`);
  const capital = school.shareCapital !== null && school.legalForm ? ` au capital de ${formatCurrency(school.shareCapital, { round: true })}` : "";
  const schoolLines = [
    `${or(school.legalName)}${school.legalForm ? ` (${school.legalForm}${capital})` : ""}${school.tradeName && school.tradeName !== school.legalName ? ` — ${school.tradeName}` : ""} — ${draft && !whole(school.address) ? TO_COMPLETE : `${school.address.line1}, ${school.address.postalCode} ${school.address.city}`}`,
    `Agrément préfectoral : ${or(school.approvalNumber)}${school.approvalValidUntil ? ` (valable jusqu'au ${day(school.approvalValidUntil)})` : ""} — SIRET : ${or(school.siret)} (${or(school.registration)})`,
    `Garantie financière : ${or(school.financialGuarantee.organisation)} — contrat n° ${or(school.financialGuarantee.contractNumber)}`,
    `Assurance responsabilité civile : ${or(school.insurance.company)} — police n° ${or(school.insurance.policyNumber)}`,
    `Médiateur de la consommation : ${or([school.mediator.name, school.mediator.address, school.mediator.website].filter((v) => v.trim()).join(" — "))}`,
  ];

  // Article 1
  const candidateName = `${student.civility ? `${student.civility} ` : ""}${student.firstName} ${student.lastName}`;
  const rubric = "eleve";
  const candidateRows: DocumentRow[] = [
    { label: female ? "Candidate" : "Candidat", lines: [candidateName], emphasis: true },
    {
      label: "Naissance",
      rubric,
      lines: [
        `${day(student.birthDate)}${or(student.birthPlace) && ` à ${or(student.birthPlace)}`}`,
        `${student.age} ans${minor ? (female ? " — mineure" : " — mineur") : ""}`,
      ],
    },
    { label: "NEPH (ANTS)", lines: [student.neph ?? NEPH_STATUS_LABELS[student.nephStatus]], emphasis: student.neph !== null },
    { label: "Adresse", rubric, lines: draft && !whole(student.address) ? [TO_COMPLETE] : address(student.address) },
    { label: "Contact", rubric, lines: [or(student.phone), or(student.email)] },
  ];
  if (minor) {
    candidateRows.push(
      { label: "Représentant légal", rubric: "representant_legal", lines: [or(guardian?.name, "À renseigner")] },
      {
        label: "Qualité / Tél.",
        rubric: "representant_legal",
        lines: [
          guardian?.quality ? `${GUARDIAN_QUALITY_LABELS[guardian.quality]}, représentant légal${training.profile === "AAC" ? " et accompagnateur" : ""}` : or(null, "Qualité à renseigner"),
          or(guardian?.phone),
        ].filter(Boolean),
      },
      { label: "Adresse du représentant", rubric: "representant_legal", lines: guardian?.address ? address(guardian.address) : [or(null, "À renseigner")] },
    );
  }

  // Article 2
  const info = contract.compliance;
  const trackText =
    training.profile === "AAC"
      ? "filière AAC — apprentissage anticipé de la conduite (conduite accompagnée)"
      : training.profile === "CS"
        ? "filière CS — conduite supervisée"
        : "filière traditionnelle";
  const affi = affiConditions(training.profile, training.gearbox);
  const boxes: DocumentBox[] = [
    {
      title: "Évaluation préalable",
      rubric: "evaluation",
      lines: evaluation
        ? [
            `${formatHours(evaluation.hours)} évaluées`,
            `${day(evaluation.date)}${evaluation.practicalScore ? ` — score ${formatGridScore(evaluation.practicalScore.points)}/${evaluation.practicalScore.max}` : ""}`,
            evaluation.estimated ? "Estimation, à confirmer au bilan pratique" : evaluation.sourceLabel,
            ...(info?.support ? [`Moyen : ${EVALUATION_SUPPORT_LABELS[info.support].toLowerCase()}`] : []),
            ...(info?.evaluator ? [`Évaluateur : ${info.evaluator}${info.evaluatorLicence ? `, autorisation d'enseigner n° ${info.evaluatorLicence}${info.evaluatorLicenceDate ? ` du ${day(info.evaluatorLicenceDate)}` : ""}` : ""}`] : []),
            ...(contract.evaluationSheet ? ["Fiche d'évaluation jointe en annexe"] : []),
          ]
        : [or(null, "À reporter")],
    },
    {
      title: "Volume minimal réglementaire",
      lines: [
        `${formatHours(training.legalMinimumHours)} de conduite`,
        `Formation initiale en boîte ${training.gearbox === "automatique" ? "automatique" : "manuelle"}${training.legalMinimumOpenRoadHours ? `, dont ${formatHours(training.legalMinimumOpenRoadHours)} sur voies ouvertes à la circulation` : ""}`,
      ],
    },
  ];
  if (affi) boxes.push({ title: "Attestation de fin de formation initiale (AFFI)", lines: ["Arrêté du 29 juillet 2013", ...affi] });
  const course = [
    info?.theory && `Théorie : ${info.theory}`,
    info?.practice && `Pratique : ${info.practice}`,
    info?.examRegistration && `Inscription aux épreuves : ${info.examRegistration}`,
    info?.rulesAnnexed && "Règlement intérieur remis et annexé",
  ].filter((l): l is string => Boolean(l));
  if (course.length > 0) boxes.push({ title: "Déroulement de la formation", rubric: "controle", lines: course });
  const hoursText = evaluation ? ` (${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(evaluation.hours)} heures)` : "";
  const forecast = [
    `Conformément à l'arrêté du 29 mai 2020, le volume d'heures issu de l'évaluation préalable${hoursText} revêt un caractère prévisionnel.`,
    training.profile === "AAC"
      ? "À l'issue de la formation initiale, l'École délivre l'attestation de fin de formation initiale (AFFI) autorisant le début de la phase de conduite accompagnée avec l'accompagnateur désigné, suivie des deux rendez-vous pédagogiques obligatoires (à 1 000 km puis à 3 000 km)."
      : training.profile === "CS"
        ? "À l'issue de la formation initiale, l'École délivre l'attestation de fin de formation initiale (AFFI) autorisant, après un rendez-vous préalable, la phase de conduite supervisée avec l'accompagnateur désigné."
        : null,
  ]
    .filter(Boolean)
    .join(" ");

  // Article 3
  const unitPrices = contract.unitPrices
    .map((u) => `${u.label} = ${euros(u.priceTtc)} TTC (${euros(u.priceHt)} HT)`)
    .join(" — ");

  // Article 4
  const split = payment.split ? SPLIT_LABELS[payment.split] : "Échéancier à définir";
  const methodText = payment.method === "carte" ? " via Stripe Connect" : payment.method ? ` par ${CONTRACT_PAYMENT_METHOD_LABELS[payment.method].toLowerCase()}` : "";

  // Article 5
  const notice = contract.cancellationRule.noticeHours;
  const withdrawal = contract.withdrawalApplicable;
  const conclusion =
    contract.conclusionMode === "distance" ? "à distance" : contract.conclusionMode === "hors_etablissement" ? "hors établissement" : "dans les locaux de l'auto-école";
  const validityText = [
    `Le contrat est conclu${info?.place ? ` à ${info.place},` : ""} pour une durée de ${training.durationMonths} mois${training.startDate && training.endDate ? `, du ${day(training.startDate)} au ${day(training.endDate)}` : ""}.`,
    "Chaque partie peut le résilier à tout moment par lettre recommandée avec avis de réception ; les prestations payées et non consommées sont remboursées sous 30 jours.",
    draft && contract.conclusionMode === null
      ? `Mode de conclusion : ${TO_COMPLETE} (il décide du délai légal de rétractation de 14 jours).`
      : withdrawal
      ? `Le contrat étant conclu ${conclusion}, le signataire bénéficie d'un délai légal de rétractation de 14 jours (art. L. 221-18 du Code de la consommation).`
      : "Le contrat étant conclu dans les locaux de l'auto-école, il n'ouvre pas de délai légal de rétractation.",
  ].join(" ");

  // Article 6
  const article6 =
    "Conformément aux articles 1366 et 1367 du Code civil, les parties reconnaissent pleine valeur probante à la signature électronique recueillie sur écran tactile à l'issue de chaque leçon de conduite (double signature de l'élève et de l'enseignant, horodatée) ainsi qu'au scellement cryptographique SHA-256 du présent contrat. " +
    `Ces enregistrements horodatés font foi pour le décompte des heures réalisées${affi ? " et la délivrance de l'AFFI" : ""}.`;

  return {
    watermark: draft || contract.status === "annule" ? CONTRACT_STATUS_LABELS[contract.status] : null,
    legalHeader: "République française — Code de la route (art. R. 213-2) — Arrêté du 29 mai 2020",
    title: "Contrat d'enseignement de la conduite",
    subtitle: trackTitle(training.profile),
    logoUrl: school.logoUrl,
    summary: {
      establishment: [school.legalName, school.tradeName && school.tradeName !== school.legalName ? school.tradeName : ""].filter(Boolean),
      reference: contract.reference,
      status: CONTRACT_STATUS_LABELS[contract.status],
      validity,
    },
    schoolLines,
    article1: {
      title: "Article 1 — Désignation des parties contractantes",
      school: {
        title: "1.1 L'établissement d'enseignement (ci-après « l'École »)",
        rows: [
          { label: "Raison sociale", rubric: "auto_ecole", lines: [`${or(school.legalName)}${school.legalForm ? ` (${school.legalForm})` : ""}`], emphasis: true },
          { label: "Représentant", rubric: "auto_ecole", lines: [or(school.representative.name, "À renseigner"), school.representative.role].filter(Boolean) },
          { label: "Adresse", rubric: "auto_ecole", lines: draft && !whole(school.address) ? [TO_COMPLETE] : address(school.address) },
          { label: "Agrément / Tél.", rubric: "auto_ecole", lines: [or(school.approvalNumber), school.phone].filter(Boolean), emphasis: true },
        ],
      },
      candidate: {
        title: minor ? (female ? "1.2 La candidate mineure et son représentant légal" : "1.2 Le candidat mineur et son représentant légal") : female ? "1.2 La candidate" : "1.2 Le candidat",
        rows: candidateRows,
      },
    },
    article2: {
      title: "Article 2 — Objet du contrat, évaluation préalable, programme REMC" + (affi ? " et AFFI" : ""),
      paragraph: `Le présent contrat a pour objet la préparation théorique et pratique du candidat aux épreuves du permis de conduire de la ${categoryLabel(training.gearbox)} dans le cadre de la ${trackText}, conformément au Référentiel pour l'éducation à une mobilité citoyenne (REMC — compétences C1 à C4).`,
      boxes,
      forecast,
    },
    article3: {
      title: `Article 3 — Prestations incluses (${formula ? formula.name : "formule à choisir"}) et décompte financier`,
      rows: formula ? lineRows(formula.lines, (line) => line.code) : [],
      unitPrices: unitPrices ? `Tarifs unitaires hors forfait : ${unitPrices}.` : "",
      totals: formula ? totalRows(formula.totals) : [],
    },
    article4: {
      title: `Article 4 — Modalités financières et échéancier de paiement (${split}${methodText})`,
      rows: instalmentRows(payment),
      note: signed
        ? "Le statut de chaque échéance est donné à la date de consultation du document ; il ne fait pas partie de l'empreinte du contrat."
        : "Les dates suivent la date de signature (première échéance à la signature).",
    },
    article5: {
      title: `Article 5 — Annulation des leçons (moins de ${notice} h), durée de validité, résiliation${withdrawal ? " et rétractation" : ""}`,
      cancellation: { title: "5.1 Règle d'annulation des leçons de conduite", text: contract.cancellationRule.text },
      validity: { title: `5.2 Validité (${training.durationMonths} mois), résiliation${withdrawal ? " et rétractation (14 jours)" : ""}`, text: validityText },
    },
    article6: { title: "Article 6 — Traçabilité numérique et preuve d'émargement tactile (Code civil, art. 1366 et 1367)", text: article6 },
    specialConditions: contract.specialConditions.trim() ? { title: "Conditions particulières", text: contract.specialConditions } : null,
    signatures: { title: "Signatures et certification numérique", columns: signatureColumns(contract.signers, school) },
    certification: certificationOf(contract.reference, contract.seal),
    annex: contract.evaluationSheet && { sheet: contract.evaluationSheet, schoolName: school.tradeName },
    amendments: contract.amendments
      .filter((a) => a.status !== "annule" && a.status !== "brouillon")
      .map((a) => {
        const suffix = a.reference.split("-").at(-1) ?? "A";
        return {
          reference: a.reference,
          title: `Avenant ${a.reference} — ${AMENDMENT_TITLES[a.kind]}`,
          status: CONTRACT_STATUS_LABELS[a.status],
          reason: a.reason,
          rows: lineRows(a.lines, (_, i) => `${suffix}.${i + 1}`),
          totals: a.kind === "echeancier" ? [] : totalRows(a.totals),
          scheduleTitle: a.kind === "echeancier" ? "Nouvel échéancier du reste à payer" : "Échéancier de l'avenant",
          schedule: instalmentRows(a.payment),
          signatures: signatureColumns(a.signers, school),
          certification: certificationOf(a.reference, a.seal),
        };
      }),
  };
}
