import type { Metadata } from "next";
import { FileSignature, FileUp, FolderCheck, FolderOpen } from "lucide-react";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StudentQuoteBanner } from "@/features/administratif/devis/student-documents";
import { ContractEntriesSkeleton, StudentContracts } from "@/features/contrats/document/client-contracts";
import { DossierProgress, DossierProgressSkeleton } from "@/features/documents/dossier-progress";
import { RequiredDocumentList, RequiredDocumentListSkeleton } from "@/features/documents/required-documents";
import { SchoolDocuments, SchoolDocumentsSkeleton } from "@/features/documents/school-documents";
import { EvaluationBilanEntry, EvaluationBilanEntrySkeleton } from "@/features/evaluation/bilan-entry";
import { AffiEntry } from "@/features/parcours/student-training-cards";

export const metadata: Metadata = {
  title: "Mes documents",
};

const icon = "size-5";

/**
 * Student documents: the quote to sign, the training contract (to sign or signed), the pieces of the registration file
 * to send, and the documents issued by the school. Mobile: contract, progress, pieces to send,
 * school documents. Desktop: the pieces on the left and one aligned vertical rail for the three
 * secondary cards.
 */
export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Mon dossier"
        title="Mes documents"
        description="Signez votre devis et votre contrat, envoyez les pièces de votre dossier et retrouvez les documents de votre auto-école."
      />

      <Suspense>
        <StudentQuoteBanner />
      </Suspense>

      <div className="grid items-start gap-4 lg:gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:h-full lg:min-w-0 lg:flex-col lg:gap-2">
          <Card className="order-1 min-w-0">
            <CardHeader
              title="Mon contrat de formation"
              description="À lire et signer quand l'auto-école vous l'envoie."
              icon={<FileSignature className={icon} aria-hidden />}
            />
            <Suspense fallback={<ContractEntriesSkeleton />}>
              <StudentContracts />
            </Suspense>
          </Card>

          <Card className="order-2 min-w-0">
            <CardHeader
              title="Mon dossier"
              description="Pièces demandées pour votre permis."
              icon={<FolderCheck className={icon} aria-hidden />}
            />
            <Suspense fallback={<DossierProgressSkeleton />}>
              <DossierProgress />
            </Suspense>
          </Card>

          <Card className="order-4 min-w-0 lg:flex-1">
            <CardHeader
              title={
                <>
                  Documents de <span className="whitespace-nowrap">l&apos;auto-école</span>
                </>
              }
              description="Fiche d'évaluation et attestations."
              icon={<FolderOpen className={icon} aria-hidden />}
            />
            <Suspense fallback={<EvaluationBilanEntrySkeleton />}>
              <EvaluationBilanEntry />
            </Suspense>
            <Suspense>
              <AffiEntry />
            </Suspense>
            <Suspense fallback={<SchoolDocumentsSkeleton />}>
              <SchoolDocuments />
            </Suspense>
          </Card>
        </div>

        <Card id="pieces" className="order-3 min-w-0 scroll-mt-24 lg:col-start-1 lg:row-start-1">
          <CardHeader
            title="Pièces à fournir"
            description="Votre auto-école les transmet à l'ANTS pour votre demande de permis."
            icon={<FileUp className={icon} aria-hidden />}
          />
          <Suspense fallback={<RequiredDocumentListSkeleton />}>
            <RequiredDocumentList />
          </Suspense>
        </Card>
      </div>
    </>
  );
}
