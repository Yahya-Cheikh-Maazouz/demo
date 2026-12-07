import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/back-link";
import { CONTRACTS_PATH } from "@/features/contrats/meta";
import { ContractWizard, WizardSkeleton } from "@/features/contrats/wizard/contract-wizard";

export const metadata: Metadata = { title: "Contrat d'enseignement" };

type Props = PageProps<"/gestion/administratif/contrats/[id]">;

async function Content({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const step = typeof query.etape === "string" ? query.etape : undefined;
  return <ContractWizard id={id} stepParam={step} />;
}

/** The 6-step wizard of a training contract (C3–C9), one step per `?etape=`. */
export default function ContractWizardPage(props: Props) {
  return (
    <>
      <BackLink href={CONTRACTS_PATH}>Contrats</BackLink>
      <Suspense fallback={<WizardSkeleton />}>
        <Content {...props} />
      </Suspense>
    </>
  );
}
