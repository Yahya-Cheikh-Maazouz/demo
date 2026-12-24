import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientContractView, ClientContractViewSkeleton } from "@/features/contrats/document/client-contract-view";
import { ContractBackLink, ContractPage } from "@/features/contrats/document/contract-page";
import { CONTRACT_ID_PATTERN } from "@/features/contrats/meta";
import { childParam, withChild } from "@/features/parent/query";
import { getChildContract, getChildDocuments } from "@/lib/api/parent";

export const metadata: Metadata = { title: "Contrat de formation" };

type Props = PageProps<"/parent/documents/contrats/[id]">;
type Query = Awaited<Props["searchParams"]>;

async function Content({ id, query }: { id: Promise<string>; query: Promise<Query> }) {
  const [contractId, search] = await Promise.all([id, query]);
  if (!CONTRACT_ID_PATTERN.test(contractId)) notFound();
  // The API checks that the child is linked to this parent and that the contract is the child's.
  const found = await getChildContract(childParam(search), contractId);
  if (!found) notFound();
  const documents = await getChildDocuments(found.child.id);
  if (!documents) notFound();
  return (
    <ClientContractView
      contract={found.contract}
      nowIso={documents.now}
      child={{ id: found.child.id, firstName: found.child.firstName }}
      print={search.imprimer === "1"}
    />
  );
}

async function Back({ query }: { query: Promise<Query> }) {
  return <ContractBackLink href={withChild("/parent/documents", childParam(await query))}>Documents</ContractBackLink>;
}

/** The child's training contract (C11) and, when the school asked for it, the guardian's remote signature (C9). */
export default function ParentContractPage({ params, searchParams }: Props) {
  const id = params.then((p) => p.id);
  return (
    <ContractPage>
      <Suspense fallback={<Skeleton className="mb-4 h-(--button-height) w-32 rounded-lg" />}>
        <Back query={searchParams} />
      </Suspense>
      <Suspense fallback={<ClientContractViewSkeleton />}>
        <Content id={id} query={searchParams} />
      </Suspense>
    </ContractPage>
  );
}
