import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PaymentsContent, PaymentsContentSkeleton, PaymentsTitle } from "@/features/parent/payments";
import { ChildPageDescription } from "@/features/parent/child-not-found";
import { childParam } from "@/features/parent/query";
import { ClientDocumentsSkeleton } from "@/features/administratif/devis/client-documents";
import { ParentBillingDocuments, ParentQuoteBanner } from "@/features/administratif/devis/parent-documents";

export const metadata: Metadata = {
  title: "Paiements",
};

type SearchParams = PageProps<"/parent/paiements">["searchParams"];

const DESCRIPTION = "Son solde d'heures, son échéancier et ses factures.";

/** The description, or why the child cannot be shown. */
async function Description({ searchParams }: { searchParams: SearchParams }) {
  return <ChildPageDescription child={childParam(await searchParams)} text={DESCRIPTION} />;
}

async function Title({ searchParams }: { searchParams: SearchParams }) {
  return <PaymentsTitle child={childParam(await searchParams)} />;
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  return <PaymentsContent child={childParam(await searchParams)} />;
}

async function QuoteBanner({ searchParams }: { searchParams: SearchParams }) {
  return <ParentQuoteBanner child={childParam(await searchParams)} />;
}

async function BillingDocuments({ searchParams }: { searchParams: SearchParams }) {
  return <ParentBillingDocuments child={childParam(await searchParams)} className="mt-6 min-w-0 scroll-mt-24" />;
}

/** The child's balance, payment plan (the parent can pay the next instalment) and invoices. */
export default function ParentPaymentsPage({ searchParams }: PageProps<"/parent/paiements">) {
  return (
    <>
      <PageHeader
        eyebrow="Dossier"
        title={
          <Suspense fallback={<Skeleton inline className="h-[1em] w-80 max-w-full rounded-lg" />}>
            <Title searchParams={searchParams} />
          </Suspense>
        }
        description={
          <Suspense fallback={DESCRIPTION}>
            <Description searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <QuoteBanner searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<PaymentsContentSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ClientDocumentsSkeleton className="mt-6" />}>
        <BillingDocuments searchParams={searchParams} />
      </Suspense>
    </>
  );
}
