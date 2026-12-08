import type { Metadata } from "next";
import { FileSignature, FileUp, FolderCheck, FolderOpen } from "lucide-react";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ContractEntriesSkeleton, StudentContracts } from "@/features/contrats/document/client-contracts";
import { DossierProgress, DossierProgressSkeleton } from "@/features/documents/dossier-progress";
import { RequiredDocumentList, RequiredDocumentListSkeleton } from "@/features/documents/required-documents";
import { SchoolDocuments, SchoolDocumentsSkeleton } from "@/features/documents/school-documents";
import { EvaluationBilanEntry, EvaluationBilanEntrySkeleton } from "@/features/evaluation/bilan-entry";

export const metadata: Metadata = {
  title: "Mes documents",
};

const icon = "size-5";

/**
 * Student documents: the training contract (to sign or signed), the pieces of the registration file
 * to send, and the documents issued by the school. Mobile: contract, progress, pieces to send,
 * school documents. Desktop: the pieces on 2/3, and on the right column the contract, the progress
 * and the school documents (rows `auto auto 1fr`, so the long list on the left does not stretch
 * the gaps between the right cards).
 */
export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Mon dossier"
        title="Mes documents"
        description="Signez votre contrat, envoyez les pièces de votre dossier et retrouvez les documents de votre auto-école."
      />

      <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-3 lg:grid-rows-[auto_auto_1fr]">
        <Card className="min-w-0 lg:col-start-3 lg:row-start-1 lg:self-start">
          <CardHeader
            title="Mon contrat de formation"
            description="À lire et signer quand l'auto-école vous l'envoie."
            icon={<FileSignature className={icon} aria-hidden />}
          />
          <Suspense fallback={<ContractEntriesSkeleton />}>
            <StudentContracts />
          </Suspense>
        </Card>

        <Card className="min-w-0 lg:col-start-3 lg:row-start-2 lg:self-start">
          <CardHeader
            title="Mon dossier"
            description="Pièces demandées pour votre permis."
            icon={<FolderCheck className={icon} aria-hidden />}
          />
          <Suspense fallback={<DossierProgressSkeleton />}>
            <DossierProgress />
          </Suspense>
        </Card>

        <Card className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:self-start">
          <CardHeader
            title="Pièces à fournir"
            description="Votre auto-école les transmet à l'ANTS pour votre demande de permis."
            icon={<FileUp className={icon} aria-hidden />}
          />
          <Suspense fallback={<RequiredDocumentListSkeleton />}>
            <RequiredDocumentList />
          </Suspense>
        </Card>

        <Card className="min-w-0 lg:col-start-3 lg:row-start-3 lg:self-start">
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
          <Suspense fallback={<SchoolDocumentsSkeleton />}>
            <SchoolDocuments />
          </Suspense>
        </Card>
      </div>
    </>
  );
}
