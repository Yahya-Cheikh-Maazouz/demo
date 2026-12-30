import type { Metadata } from "next";
import { FilePlus2, ReceiptText } from "lucide-react";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BillingOverview, DocumentList, DocumentListSkeleton, QuoteOverview } from "@/features/administratif/devis/document-list";
import { LIST_PATH, newQuoteHref, parseListParams } from "@/features/administratif/devis/meta";
import { RefreshOnReturn } from "@/features/eleves/refresh-on-return";
import { AdministratifHeader } from "@/features/administratif/header";
import { getBillingList, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Devis et factures" };

type SearchParams = PageProps<"/gestion/administratif/devis-factures">["searchParams"];

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "administratif.gerer")) return <AccessDenied what="aux devis et factures" />;
  const [list, readOnly] = await Promise.all([getBillingList(parseListParams(await searchParams)), isReadOnly()]);
  return (
    <>
      <QuoteOverview list={list} readOnly={readOnly} />
      {list.summary && <BillingOverview summary={list.summary} />}
      <DocumentList list={list} readOnly={readOnly} />
      <RefreshOnReturn />
    </>
  );
}

/** Nothing while the space is read-only: the subscription banner says why. */
async function CreateActions() {
  const [user, readOnly] = await Promise.all([getStaffUser(), isReadOnly()]);
  if (!can(user, "administratif.gerer") || readOnly) return null;
  return (
    <>
      <ButtonLink href={newQuoteHref()} icon={<FilePlus2 className="size-4" aria-hidden />}>
        Nouveau devis
      </ButtonLink>
      <ButtonLink href={`${LIST_PATH}/nouveau?type=facture`} variant="secondary" icon={<ReceiptText className="size-4" aria-hidden />}>
        Nouvelle facture
      </ButtonLink>
    </>
  );
}

/** "Devis / Factures" tab: the documents of a period, with filters, export and the "…" menu. */
export default function QuotesInvoicesPage({ searchParams }: PageProps<"/gestion/administratif/devis-factures">) {
  return (
    <>
      <AdministratifHeader
        active="devis-factures"
        actions={
          <Suspense
            fallback={
              <>
                <Skeleton className="h-(--button-height) w-40 rounded-xl" />
                <Skeleton className="h-(--button-height) w-44 rounded-xl" />
              </>
            }
          >
            <CreateActions />
          </Suspense>
        }
      />
      <Suspense fallback={<DocumentListSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
