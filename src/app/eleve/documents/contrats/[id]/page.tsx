import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClientContractView, ClientContractViewSkeleton } from "@/features/contrats/document/client-contract-view";
import { ContractBackLink, ContractPage } from "@/features/contrats/document/contract-page";
import { CONTRACT_ID_PATTERN } from "@/features/contrats/meta";
import { getMyContract, getNow } from "@/lib/api/eleve";

export const metadata: Metadata = { title: "Contrat de formation" };

type Props = PageProps<"/eleve/documents/contrats/[id]">;

async function Content({ id, print }: { id: Promise<string>; print: Promise<boolean> }) {
  const contractId = await id;
  if (!CONTRACT_ID_PATTERN.test(contractId)) notFound();
  // The API returns only the student's own contracts, never a draft.
  const [contract, now] = await Promise.all([getMyContract(contractId), getNow()]);
  if (!contract) notFound();
  return <ClientContractView contract={contract} nowIso={now} child={null} print={await print} />;
}

/** The student's training contract (C11) and, when the school asked for it, its remote signature (C9). */
export default function StudentContractPage({ params, searchParams }: Props) {
  const id = params.then((p) => p.id);
  const print = searchParams.then((s) => s.imprimer === "1");
  return (
    <ContractPage>
      <ContractBackLink href="/eleve/documents">Mes documents</ContractBackLink>
      <Suspense fallback={<ClientContractViewSkeleton />}>
        <Content id={id} print={print} />
      </Suspense>
    </ContractPage>
  );
}
