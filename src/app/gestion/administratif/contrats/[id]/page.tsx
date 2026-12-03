import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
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
      <Link
        href={CONTRACTS_PATH}
        className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-ink-muted hover:bg-subtle hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Contrats
      </Link>
      <Suspense fallback={<WizardSkeleton />}>
        <Content {...props} />
      </Suspense>
    </>
  );
}
