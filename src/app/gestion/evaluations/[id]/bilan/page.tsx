import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { BilanDocument, BilanDocumentSkeleton } from "@/features/evaluation/bilan-document";
import { studentEvaluationHref } from "@/features/evaluation/staff/meta";
import { getStudentEvaluationBilan } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";

export const metadata: Metadata = {
  title: "Fiche d'évaluation de départ",
};

const ID = /^[\w-]{1,64}$/;

// The staff shell (side bar, top bar, tab bar) is outside this route: hide it when printing,
// only while this page is displayed. The sheet's own <header> is kept.
const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-evaluation-bilan]){background:none}
body:has([data-evaluation-bilan]) :is(aside,header,nav):not([data-evaluation-bilan] *){display:none!important}
body:has([data-evaluation-bilan]) main{max-width:none!important;padding:0!important}
}`;

const backClass =
  "-ml-2 mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink print:hidden";

type Params = PageProps<"/gestion/evaluations/[id]/bilan">["params"];

async function BackLink({ params }: { params: Params }) {
  const { id } = await params;
  return (
    <Link href={ID.test(id) ? studentEvaluationHref(id) : "/gestion/evaluations"} className={backClass}>
      <ArrowLeft className="size-4" aria-hidden />
      {ID.test(id) ? "Dossier de l'élève" : "Évaluations de départ"}
    </Link>
  );
}

/**
 * The sheet once the student signed it (validation block pending or filled in); 404 before (the
 * API returns nothing).
 */
async function BilanContent({ params }: { params: Params }) {
  const { id } = await params;
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!ID.test(id)) notFound();
  const [bilan, tenant] = await Promise.all([getStudentEvaluationBilan(id), getTenant()]);
  if (!bilan) notFound();
  const studentName = `${bilan.student.firstName} ${bilan.student.lastName}`;
  return (
    <>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4 print:hidden">
        <PrintButton
          fileName={`Fiche d'évaluation de départ - ${studentName}`}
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
 * Printable evaluation sheet of a student, staff side (« Générer la fiche PDF », the same document
 * as the student's /eleve/evaluation/bilan), from the student's signature on: to print, file, or
 * attach to the quote and the contract.
 */
export default function StaffEvaluationBilanPage({ params }: PageProps<"/gestion/evaluations/[id]/bilan">) {
  return (
    <div data-evaluation-bilan className="mx-auto w-full max-w-4xl">
      <style>{PRINT_CSS}</style>
      <Suspense fallback={<Skeleton className="mb-4 h-11 w-48" />}>
        <BackLink params={params} />
      </Suspense>
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-11 w-full rounded-xl sm:w-64" />
            <BilanDocumentSkeleton />
          </>
        }
      >
        <BilanContent params={params} />
      </Suspense>
    </div>
  );
}
