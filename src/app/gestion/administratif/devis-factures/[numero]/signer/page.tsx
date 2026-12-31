import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PrintStyle } from "@/components/ui/print-style";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { BillingDocumentSkeleton, BillingDocumentView } from "@/features/administratif/devis/document-view";
import { DOCUMENT_NUMBER_PATTERN, PRINT_CSS, STATUS_META, staffDocumentHref } from "@/features/administratif/devis/meta";
import { QuoteOnSite } from "@/features/administratif/devis/quote-on-site";
import { getBillingDocument, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Signer le devis sur place" };

type Props = PageProps<"/gestion/administratif/devis-factures/[numero]/signer">;

async function Back({ params }: { params: Props["params"] }) {
  const { numero } = await params;
  return <BackLink href={staffDocumentHref(numero)}>Devis {numero}</BackLink>;
}

async function Content({ params }: { params: Props["params"] }) {
  const { numero } = await params;
  const user = await getStaffUser();
  if (!can(user, "administratif.gerer")) return <AccessDenied what="aux devis et factures" />;
  if (!DOCUMENT_NUMBER_PATTERN.test(numero)) notFound();
  const [doc, readOnly, tenant] = await Promise.all([getBillingDocument(numero), isReadOnly(), getTenant()]);
  if (doc?.kind !== "devis") notFound();
  if (readOnly) return <ReadOnlyNotice>L&apos;abonnement de l&apos;auto-école est impayé : aucun devis ne peut être signé.</ReadOnlyNotice>;
  if (doc.status === "refuse") redirect(staffDocumentHref(numero));
  if (doc.status !== "a_signer") {
    return (
      <Alert tone={doc.status === "signe" ? "success" : "warning"} title={`Ce devis n'est pas à signer : ${STATUS_META[doc.status].label.toLowerCase()}`} action={<ButtonLink href={staffDocumentHref(numero)}>Ouvrir le devis</ButtonLink>}>
        Les signatures et les actions possibles sont sur sa page.
      </Alert>
    );
  }
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} preview />
      <div className="lg:sticky lg:top-[calc(var(--staff-bar-height)+0.75rem)]">
        {/* A quote older than the list of signers: its client signs. */}
        <QuoteOnSite number={doc.number} version={doc.version ?? 1} signers={doc.signers ?? [{ role: "eleve", name: doc.client.name, phone: null, signature: null }]} />
      </div>
    </div>
  );
}

export default function SignQuotePage({ params }: Props) {
  return (
    <div data-billing-page className="az-acte">
      <PrintStyle css={PRINT_CSS} />
      <Suspense>
        <Back params={params} />
      </Suspense>
      <PageHeader eyebrow="Administratif" title="Signer sur place" />
      <Suspense fallback={<BillingDocumentSkeleton />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
