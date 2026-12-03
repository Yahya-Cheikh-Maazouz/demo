import type { Metadata } from "next";
import { Suspense } from "react";
import { AmendmentScreen, AmendmentScreenSkeleton } from "@/features/contrats/avenant/amendment-screen";
import { ContractBackLink } from "@/features/contrats/document/contract-page";
import { CONTRACTS_PATH } from "@/features/contrats/meta";

export const metadata: Metadata = { title: "Avenant au contrat" };

type Props = PageProps<"/gestion/administratif/contrats/[id]/avenant">;

async function Content({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <AmendmentScreen id={id} focus={typeof query.avenant === "string" ? query.avenant : undefined} />;
}

/** « Proposer un avenant » on a signed contract, its draft, its signatures and its seal (C10). */
export default function ContractAmendmentPage(props: Props) {
  return (
    <>
      <ContractBackLink href={CONTRACTS_PATH}>Contrats</ContractBackLink>
      <Suspense fallback={<AmendmentScreenSkeleton />}>
        <Content {...props} />
      </Suspense>
    </>
  );
}
