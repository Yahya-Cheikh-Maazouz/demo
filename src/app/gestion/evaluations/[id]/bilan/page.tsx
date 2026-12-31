import { Download, Printer } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { buttonStyles } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { Skeleton } from "@/components/ui/skeleton";
import { BilanDocument, BilanDocumentSkeleton } from "@/features/evaluation/bilan-document";
import { SHEET_PRINT_CSS, studentEvaluationHref } from "@/features/evaluation/staff/meta";
import { getStudentEvaluationBilan } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";

export const metadata: Metadata = {
  title: "Fiche d'évaluation de départ",
};

const ID = /^[\w-]{1,64}$/;

type Params = PageProps<"/gestion/evaluations/[id]/bilan">["params"];

async function EvaluationBackLink({ params }: { params: Params }) {
  const { id } = await params;
  return (
    <BackLink href={ID.test(id) ? studentEvaluationHref(id) : "/gestion/evaluations"}>{ID.test(id) ? "Dossier de l'élève" : "Évaluations de départ"}</BackLink>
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
      <div className="mb-6 flex flex-col gap-2 sm:flex-row print:hidden">
        <a data-ui-button="" href={`/gestion/evaluations/${id}/bilan/pdf`} className={buttonStyles()}>
          <Download className="size-4" aria-hidden />
          Télécharger la fiche (PDF)
        </a>
        <PrintButton
          fileName={`Fiche d'évaluation de départ - ${studentName}`}
          label="Imprimer la fiche"
          variant="secondary"
          icon={<Printer className="size-4" aria-hidden />}
        />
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
    <div data-evaluation-bilan className="w-full">
      <PrintStyle css={SHEET_PRINT_CSS} />
      <Suspense fallback={<Skeleton className="mb-4 h-(--button-height) w-48" />}>
        <EvaluationBackLink params={params} />
      </Suspense>
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-(--button-height) w-full rounded-xl sm:w-64" />
            <BilanDocumentSkeleton />
          </>
        }
      >
        <BilanContent params={params} />
      </Suspense>
    </div>
  );
}
