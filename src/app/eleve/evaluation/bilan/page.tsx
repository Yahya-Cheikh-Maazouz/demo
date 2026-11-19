import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { BilanDocument, BilanDocumentSkeleton } from "@/features/evaluation/bilan-document";
import { getStartingEvaluationBilan } from "@/lib/api/evaluation";
import { getTenant } from "@/lib/tenant";

export const metadata: Metadata = {
  title: "Bilan d'évaluation de départ",
};

// The student shell (side bar, top bar, tab bar) is outside this route: hide it when printing,
// only while this page is displayed. The bilan's own <header> is kept.
const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-evaluation-bilan]){background:none}
body:has([data-evaluation-bilan]) :is(aside,header,nav):not([data-evaluation-bilan] *){display:none!important}
body:has([data-evaluation-bilan]) main{max-width:none!important;padding:0!important}
}`;

const backClass =
  "-ml-2 mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink print:hidden";

/** The bilan once validated and signed; 404 before (the API returns nothing). */
async function BilanContent() {
  const [bilan, tenant] = await Promise.all([getStartingEvaluationBilan(), getTenant()]);
  if (!bilan) notFound();
  const studentName = `${bilan.student.firstName} ${bilan.student.lastName}`;
  return (
    <>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4 print:hidden">
        <PrintButton
          fileName={`Bilan d'évaluation de départ - ${studentName}`}
          label="Télécharger / imprimer (PDF)"
          className="w-full sm:w-auto"
        />
        <p className="text-sm text-ink-muted">Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&apos;impression.</p>
      </div>
      <BilanDocument bilan={bilan} schoolName={tenant?.name ?? bilan.school.legalName} initials={tenant?.logoInitials ?? ""} />
    </>
  );
}

/**
 * Printable bilan of the student's starting evaluation (article R. 213-3 du Code de la route), the
 * basis of the quote and of the training contract. « Télécharger / imprimer (PDF) » opens the
 * print dialog; the button and the app shell are hidden on paper.
 */
export default function EvaluationBilanPage() {
  return (
    <div data-evaluation-bilan className="mx-auto w-full max-w-4xl">
      <style>{PRINT_CSS}</style>
      <Link href="/eleve/evaluation" className={backClass}>
        <ArrowLeft className="size-4" aria-hidden />
        Évaluation de départ
      </Link>
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-11 w-full rounded-xl sm:w-64" />
            <BilanDocumentSkeleton />
          </>
        }
      >
        <BilanContent />
      </Suspense>
    </div>
  );
}
