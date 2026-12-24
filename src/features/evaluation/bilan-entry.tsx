import { ArrowRight, ClipboardCheck, Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { CardBody } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStartingEvaluation } from "@/lib/api/evaluation";
import { formatDate, formatHours } from "@/lib/format";
import type { StartingEvaluation } from "@/lib/types";
import { EVALUATION_STATUS_META, PENDING_SCHOOL_STEP, rangeLabel } from "./meta";

const linkClass =
  "mt-1 -ml-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft";

type Entry = { detail: string; href: string; link: string };

/** Sentence and link of the entry, by status (the sheet itself exists once the student signed it). */
function entryOf(evaluation: StartingEvaluation): Entry {
  const { result, studentSignature, validation, tracking } = evaluation;
  const sheet = evaluation.sheetHref;
  switch (evaluation.status) {
    case "a_realiser":
      return {
        detail: "Passez l'évaluation depuis votre espace : votre fiche apparaîtra ici une fois signée.",
        href: "/eleve/evaluation",
        link: "Passer mon évaluation",
      };
    case "terminee":
      return {
        detail: result
          ? `Estimation du ${formatDate(result.submittedAt)} : ${rangeLabel(result.range)}. Signez votre fiche pour déverrouiller votre contrat.`
          : "Signez votre fiche pour déverrouiller votre contrat.",
        href: "/eleve/evaluation",
        link: "Signer ma fiche",
      };
    case "signee":
      return {
        detail: studentSignature
          ? `Signée le ${formatDate(studentSignature.signedAt)} · contrat déverrouillé. ${PENDING_SCHOOL_STEP}`
          : `Contrat déverrouillé. ${PENDING_SCHOOL_STEP}`,
        href: sheet ?? "/eleve/evaluation",
        link: sheet ? "Voir ma fiche" : "Voir mon évaluation",
      };
    case "validee":
      return {
        detail: `${tracking.sentAt ? `Reçue de votre auto-école le ${formatDate(tracking.sentAt)} · ` : ""}${
          validation
            ? `Validée le ${formatDate(validation.validatedAt)} par ${validation.validatedBy} · ${formatHours(validation.finalHours)} de formation retenues.`
            : "Signée et validée par votre auto-école."
        }`,
        href: sheet ?? "/eleve/evaluation",
        link: sheet ? "Voir ma fiche" : "Voir mon évaluation",
      };
  }
}

/**
 * « Fiche d'évaluation de départ » at the top of the school's documents: its status, its date and,
 * once the student signed it, the links to the sheet and to its PDF file. Render inside a <Card> and <Suspense>.
 */
export async function EvaluationBilanEntry() {
  const evaluation = await getStartingEvaluation();
  const status = EVALUATION_STATUS_META[evaluation.status];
  const entry = entryOf(evaluation);

  return (
    <CardBody className="border-b border-line">
      <div className="flex gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <ClipboardCheck className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 font-semibold text-ink">Fiche d&apos;évaluation de départ</h3>
            <Badge tone={status.tone} icon={status.icon}>
              <span className="sr-only">Statut : </span>
              {status.label}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">{entry.detail}</p>
          <Link href={entry.href} className={linkClass}>
            {entry.link}
            <span className="sr-only"> : fiche d&apos;évaluation de départ</span>
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          {evaluation.sheetHref && (
            <a href={`${evaluation.sheetHref}/pdf`} className={`${linkClass} sm:ml-1`}>
              <Download className="size-4" aria-hidden />
              Télécharger ma fiche (PDF)
            </a>
          )}
        </div>
      </div>
    </CardBody>
  );
}

export function EvaluationBilanEntrySkeleton() {
  return (
    <CardBody className="border-b border-line">
      <LoadingLabel>Chargement de la fiche d&apos;évaluation…</LoadingLabel>
      <div className="flex gap-3">
        <Skeleton className="size-(--button-height) shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="mt-1.5 h-4 w-full" />
          <Skeleton className="mt-1 h-4 w-2/3" />
          <Skeleton className="mt-3.5 h-5 w-24" />
        </div>
      </div>
    </CardBody>
  );
}
