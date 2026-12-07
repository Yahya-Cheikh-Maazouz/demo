import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/back-link";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { BilanDocument, BilanDocumentSkeleton } from "@/features/evaluation/bilan-document";
import { getStartingEvaluationBilan } from "@/lib/api/evaluation";
import { getTenant } from "@/lib/tenant";

export const metadata: Metadata = {
  title: "Fiche d'évaluation de départ",
};

// The student shell (side bar, top bar, tab bar) is outside this route: hide it when printing,
// only while this page is displayed. The sheet's own <header> is kept.
const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-evaluation-bilan]){background:none}
body:has([data-evaluation-bilan]) :is(aside,header,nav):not([data-evaluation-bilan] *){display:none!important}
body:has([data-evaluation-bilan]) main{max-width:none!important;padding:0!important}
}`;

type Props = PageProps<"/eleve/evaluation/bilan">;

/** The sheet once the student signed it; 404 before (the API returns nothing). */
async function BilanContent({ print }: { print: Promise<boolean> }) {
  const [bilan, tenant, autoPrint] = await Promise.all([getStartingEvaluationBilan(), getTenant(), print]);
  if (!bilan) notFound();
  const fileName = `Fiche d'évaluation de départ - ${bilan.student.firstName} ${bilan.student.lastName}`;
  return (
    <>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4 print:hidden">
        <PrintButton fileName={fileName} label="Générer la fiche PDF" className="w-full sm:w-auto" />
        <p className="text-sm text-ink-muted">Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&apos;impression.</p>
      </div>
      <BilanDocument bilan={bilan} schoolName={tenant?.name ?? bilan.school.legalName} initials={tenant?.logoInitials ?? ""} />
      {autoPrint && <AutoPrint fileName={fileName} />}
    </>
  );
}

/**
 * Printable evaluation sheet of the student (« Générer la fiche PDF », article R. 213-3 du Code de
 * la route), available once they signed it: the basis of the quote and of the training contract.
 * The button (or ?imprimer=1, from the evaluation page) opens the print dialog; the button and
 * the app shell are hidden on paper.
 */
export default function EvaluationBilanPage({ searchParams }: Props) {
  const print = searchParams.then((s) => s.imprimer === "1");
  return (
    <div data-evaluation-bilan className="w-full">
      <style>{PRINT_CSS}</style>
      <BackLink href="/eleve/evaluation">Évaluation de départ</BackLink>
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-11 w-full rounded-xl sm:w-64" />
            <BilanDocumentSkeleton />
          </>
        }
      >
        <BilanContent print={print} />
      </Suspense>
    </div>
  );
}
