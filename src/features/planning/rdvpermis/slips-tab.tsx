// « Bordereaux » (server). First the blank slip, always available to print or save as PDF (the
// client's request: « juste l'intégrer pour le téléchargement »); then one prefilled slip per
// centre, day and licence group of the validated places. Render inside <Suspense>.

import Link from "next/link";
import { FilePen, FileText, Printer } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getRdvPermisSlips } from "@/lib/api/rdvpermis";
import { formatDate, formatDateLong, formatTime } from "@/lib/format";
import { BLANK_SLIP_ID } from "@/lib/rdvpermis-types";
import { rdvPermisHref, slipHref } from "./href";

export async function SlipsTab({ canPrintPrefilled }: { canPrintPrefilled: boolean }) {
  const slips = await getRdvPermisSlips();
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-base font-bold text-ink">Bordereaux</h3>
        <p className="text-xs text-ink-muted">
          Le bordereau de convocation de l&apos;épreuve pratique s&apos;imprime en 3 exemplaires A4 (préfecture, direction départementale, école
          de conduite), avec l&apos;identité de votre auto-école. Remplissez-le à la main ou partez d&apos;une séance validée dans
          «&nbsp;Réserver&nbsp;».
        </p>
      </div>

      <section
        aria-labelledby="bordereau-vierge"
        className="flex flex-col gap-2 rounded-xl border border-brand/25 bg-brand-soft/40 p-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <FilePen className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h4 id="bordereau-vierge" className="text-sm font-semibold text-ink">
              Bordereau d&apos;examen vierge · 3 pages A4
            </h4>
            <p className="text-xs text-ink-muted">
              Cartouche de l&apos;établissement prérempli (Réglages → Identité), 15 lignes de candidats à remplir à la main. À imprimer ou à
              enregistrer en PDF.
            </p>
          </div>
        </div>
        <ButtonLink
          href={slipHref(BLANK_SLIP_ID)}
          size="sm"
          className="shrink-0 lg:h-9"
          icon={<Printer className="size-4" aria-hidden />}
          aria-label="Ouvrir pour imprimer le bordereau d'examen vierge"
        >
          Ouvrir pour imprimer
        </ButtonLink>
      </section>

      <section aria-labelledby="bordereaux-preremplis" className="space-y-2">
        <div>
          <h4 id="bordereaux-preremplis" className="text-sm font-bold text-ink">
            Bordereaux préremplis des séances validées
          </h4>
          <p className="text-xs text-ink-muted">
            Un bordereau par centre et par date : candidats, NEPH, naissances et filière déjà remplis. Brouillons de démonstration (centres
            fictifs).
          </p>
        </div>
        {slips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-center text-sm text-ink-muted">
            Aucune séance validée pour l&apos;instant.{" "}
            <Link href={rdvPermisHref("reserver")} className="font-semibold text-brand underline-offset-2 hover:underline">
              Préparer des places dans « Réserver »
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {slips.map((slip) => (
              <li key={slip.id} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-ink-muted">
                    <FileText className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {slip.centre.name} · {formatDate(slip.convocation)}
                    </p>
                    <p className="text-xs text-ink-muted">
                      <time dateTime={slip.convocation}>{formatDateLong(slip.convocation)}</time>, convocation à {formatTime(slip.convocation)} ·
                      Permis {slip.permis} · {slip.candidates} candidat{slip.candidates > 1 ? "s" : ""} · préfecture : {slip.department.prefecture} ·{" "}
                      {slip.pages} pages A4
                    </p>
                  </div>
                </div>
                {canPrintPrefilled && (
                  <ButtonLink
                    href={slipHref(slip.id)}
                    variant="secondary"
                    size="sm"
                    className="shrink-0 lg:h-9"
                    icon={<Printer className="size-4" aria-hidden />}
                    aria-label={`Ouvrir pour imprimer le bordereau du ${formatDate(slip.convocation)}, ${slip.centre.name}`}
                  >
                    Ouvrir pour imprimer
                  </ButtonLink>
                )}
              </li>
            ))}
          </ul>
        )}
        {!canPrintPrefilled && slips.length > 0 && (
          <p className="text-xs text-ink-muted">
            Les bordereaux préremplis contiennent les NEPH et les naissances des candidats : ils demandent l&apos;accès aux dossiers élèves. Le
            bordereau vierge reste disponible.
          </p>
        )}
      </section>
    </div>
  );
}

export function SlipsTabSkeleton() {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Skeleton className="h-5 w-32 rounded-lg" />
        <Skeleton className="h-8 w-full max-w-2xl rounded-lg" />
      </div>
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-20 rounded-xl" />
    </div>
  );
}
