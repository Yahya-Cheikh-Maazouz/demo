import { ArrowRight, ClipboardCheck, Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { CardBody } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStartingEvaluation } from "@/lib/api/evaluation";
import { formatDate, formatHours } from "@/lib/format";
import type { StartingEvaluation } from "@/lib/types";
import { EVALUATION_STATUS_META } from "./meta";

const linkClass =
  "mt-1 -ml-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft";

/** Badge, sentence and link of the entry, by status (the bilan itself exists once validated). */
function entryOf(evaluation: StartingEvaluation): { badge: string; detail: string; href: string; link: string; download: boolean } {
  switch (evaluation.status) {
    case "a_realiser":
      return {
        badge: "À réaliser",
        detail: "Passez l'évaluation depuis votre espace : votre bilan apparaîtra ici une fois validé par votre auto-école.",
        href: "/eleve/evaluation",
        link: "Passer l'évaluation",
        download: false,
      };
    case "terminee":
      return {
        badge: "En attente de validation",
        detail: evaluation.result
          ? `Évaluation terminée le ${formatDate(evaluation.result.submittedAt)}. Le bilan sera disponible après validation par votre auto-école.`
          : "Le bilan sera disponible après validation par votre auto-école.",
        href: "/eleve/evaluation",
        link: "Voir ma synthèse",
        download: false,
      };
    case "validee":
      return {
        badge: "Signé",
        detail: evaluation.validation
          ? `Signé le ${formatDate(evaluation.validation.validatedAt)} par ${evaluation.validation.validatedBy} · ${formatHours(evaluation.validation.finalHours)} de formation retenues.`
          : "Validé et signé par votre auto-école.",
        href: evaluation.bilanHref ?? "/eleve/evaluation",
        link: evaluation.bilanHref ? "Télécharger" : "Voir mon évaluation",
        download: evaluation.bilanHref !== null,
      };
  }
}

/**
 * « Bilan d'évaluation de départ » at the top of the school's documents: its status, its date and,
 * once validated and signed, the link to the printable bilan. Render inside a <Card> and <Suspense>.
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
            <h3 className="min-w-0 font-semibold text-ink">Bilan d&apos;évaluation de départ</h3>
            <Badge tone={status.tone} icon={status.icon}>
              <span className="sr-only">Statut : </span>
              {entry.badge}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">{entry.detail}</p>
          <Link href={entry.href} className={linkClass}>
            {entry.download ? <Download className="size-4" aria-hidden /> : null}
            {entry.link}
            <span className="sr-only"> : bilan d&apos;évaluation de départ</span>
            {entry.download ? null : <ArrowRight className="size-4" aria-hidden />}
          </Link>
        </div>
      </div>
    </CardBody>
  );
}

export function EvaluationBilanEntrySkeleton() {
  return (
    <CardBody className="border-b border-line">
      <LoadingLabel>Chargement du bilan d&apos;évaluation…</LoadingLabel>
      <div className="flex gap-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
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
