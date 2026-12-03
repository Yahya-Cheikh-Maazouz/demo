import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, FlaskConical, Settings } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { BordereauDocument, BordereauDocumentSkeleton, BordereauPage } from "@/features/planning/rdvpermis/bordereau-document";
import { rdvPermisHref } from "@/features/planning/rdvpermis/href";
import { PrintSlipButton } from "@/features/planning/rdvpermis/print-slip-button";
import { getStaffUser } from "@/lib/api/gestion";
import { getRdvPermisBlankSlip, getRdvPermisSlip } from "@/lib/api/rdvpermis";
import { dayKey, formatDateLong, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { BLANK_SLIP_ID } from "@/lib/rdvpermis-types";

export const metadata: Metadata = { title: "Bordereau de convocation" };

/**
 * The slip with its toolbar (never printed), or the refusal; notFound() when it does not exist
 * (any more). « vierge »: the blank slip, always available, without student data.
 */
async function Slip({ id }: { id: Promise<string> }) {
  const [user, slipId] = await Promise.all([getStaffUser(), id]);
  const blank = slipId === BLANK_SLIP_ID;
  if (!can(user, "planning.rdvpermis") || (!blank && !can(user, "eleves.voir"))) return <AccessDenied what="aux bordereaux RdvPermis" />;
  const slip = blank ? await getRdvPermisBlankSlip() : await getRdvPermisSlip(slipId);
  if (!slip) notFound();

  const fileName = slip.convocation ? `Bordereau ${dayKey(slip.convocation)} ${slip.centreName}` : "Bordereau d'examen vierge";
  return (
    <>
      <div className="mb-6 space-y-4 print:hidden">
        <p className="text-base text-ink-muted">
          {slip.convocation ? (
            <>
              {slip.centreName} · {formatDateLong(slip.convocation)} à {formatTime(slip.convocation)} · Permis {slip.permis} ·{" "}
              {slip.candidates.length} candidat{slip.candidates.length > 1 ? "s" : ""}. Trois exemplaires A4 : un par page.
            </>
          ) : (
            <>
              Bordereau vierge, trois exemplaires A4 : le cartouche de l&apos;établissement vient de Réglages → Identité. Remplissez le reste à la
              main ou{" "}
              <Link href={rdvPermisHref("reserver")} className="font-semibold text-brand underline-offset-2 hover:underline">
                partez d&apos;une séance validée dans « Réserver »
              </Link>
              .
            </>
          )}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <PrintSlipButton fileName={fileName} />
          <p className="text-sm text-ink-subtle">Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&apos;impression.</p>
        </div>
        {!slip.blank && (
          <Alert tone="info" icon={FlaskConical} title="Brouillon de préparation (mode démonstration)">
            Le centre et l&apos;horaire viennent des créneaux fictifs : aucune convocation officielle n&apos;a été transmise. Les colonnes Indice, HC
            et Résultat restent à remplir le jour de l&apos;examen.
          </Alert>
        )}
        {!slip.identityComplete && (
          <Alert
            tone="warning"
            title="Identité de l'auto-école incomplète"
            action={
              <ButtonLink href="/gestion/reglages#identite" variant="secondary" icon={<Settings className="size-4" aria-hidden />}>
                Compléter dans Réglages
              </ButtonLink>
            }
          >
            Raison sociale, n° d&apos;agrément, adresse ou SIRET manquent dans le cartouche de l&apos;établissement.
          </Alert>
        )}
      </div>
      <BordereauDocument slip={slip} />
    </>
  );
}

/**
 * Exam convocation slip (planning P8): 3 A4 copies with our establishment box (Réglages → Identité).
 * /bordereau/vierge: the blank one; otherwise prefilled from the validated RdvPermis places.
 */
export default function BordereauPrintPage({ params }: PageProps<"/gestion/planning/bordereau/[id]">) {
  const id = params.then((p) => p.id);
  return (
    <BordereauPage>
      <div className="print:hidden">
        <Link
          href={rdvPermisHref("bordereaux")}
          className="-ml-2 mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Bordereaux
        </Link>
        <p className="eyebrow mb-2">Planning · RdvPermis</p>
        <h1 className="mb-2 text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-4xl">Bordereau de convocation</h1>
      </div>
      <Suspense
        fallback={
          <>
            <LoadingLabel>Chargement du bordereau…</LoadingLabel>
            <Skeleton className="mb-4 h-6 w-full max-w-xl rounded-lg" />
            <Skeleton className="mb-6 h-11 w-36 rounded-xl" />
            <BordereauDocumentSkeleton />
          </>
        }
      >
        <Slip id={id} />
      </Suspense>
    </BordereauPage>
  );
}
