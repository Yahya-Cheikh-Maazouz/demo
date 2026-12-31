import { Download, Printer } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/back-link";
import { buttonStyles } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { Skeleton } from "@/components/ui/skeleton";
import { BilanDocument, BilanDocumentSkeleton } from "@/features/evaluation/bilan-document";
import { SheetTracker } from "@/features/evaluation/sheet-tracker";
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

/** The sheet once the student signed it; 404 before (the API returns nothing). */
async function BilanContent() {
  const [bilan, tenant] = await Promise.all([getStartingEvaluationBilan(), getTenant()]);
  if (!bilan) notFound();
  return (
    <>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row print:hidden">
        <a data-ui-button="" href="/eleve/evaluation/bilan/pdf" className={buttonStyles()}>
          <Download className="size-4" aria-hidden />
          Télécharger ma fiche (PDF)
        </a>
        <PrintButton
          fileName={`Fiche d'évaluation de départ - ${bilan.student.firstName} ${bilan.student.lastName}`}
          label="Imprimer"
          variant="secondary"
          icon={<Printer className="size-4" aria-hidden />}
        />
      </div>
      <BilanDocument bilan={bilan} schoolName={tenant?.name ?? bilan.school.legalName} initials={tenant?.logoInitials ?? ""} />
      <SheetTracker />
    </>
  );
}

/**
 * Printable evaluation sheet of the student (« Générer la fiche PDF », article R. 213-3 du Code de
 * la route), available once they signed it: the basis of the quote and of the training contract.
 * « Télécharger » gives the file (./pdf/route.ts), « Imprimer » opens the print dialog; the buttons
 * and the app shell are hidden on paper.
 */
export default function EvaluationBilanPage() {
  return (
    <div data-evaluation-bilan className="w-full">
      <PrintStyle css={PRINT_CSS} />
      <BackLink href="/eleve/evaluation">Évaluation de départ</BackLink>
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-(--button-height) w-full rounded-xl sm:w-64" />
            <BilanDocumentSkeleton />
          </>
        }
      >
        <BilanContent />
      </Suspense>
    </div>
  );
}
