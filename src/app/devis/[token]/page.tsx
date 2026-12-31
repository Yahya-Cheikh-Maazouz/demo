import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, CircleCheck, CircleX, Clock, Link2Off, PenLine, Printer } from "lucide-react";
import { CallSchool } from "@/components/call-school";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Alert } from "@/components/ui/alert";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { BillingDocumentSkeleton, BillingDocumentView } from "@/features/administratif/devis/document-view";
import { LinkSignature, NoteOpened } from "@/features/administratif/devis/link-signature";
import { PRINT_CSS, staffDocumentHref } from "@/features/administratif/devis/meta";
import { QuotePdfLink } from "@/features/administratif/devis/quote-parts";
import { RequireTenant } from "@/features/auth/tenant-gate";
import { SIGNATURE_ANCHOR } from "@/features/contrats/document/meta";
import { RefreshOnReturn } from "@/features/eleves/refresh-on-return";
import { getQuoteByLink, type QuoteLinkView } from "@/lib/api/devis";
import { formatDate, formatTime } from "@/lib/format";
import { isDemoSigned } from "@/lib/quote-rules";
import { getTenant } from "@/lib/tenant";

/** The address is the only key: it is neither indexed nor passed on to another site. */
export const metadata: Metadata = { title: "Devis à signer", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Where this quote stands, for the person who holds the link. */
function State({ view }: { view: Extract<QuoteLinkView, { open: true }> }) {
  const { document: doc, signed } = view;
  if (doc.status === "signe") {
    return (
      <Alert tone="success" icon={CircleCheck} title={`Devis accepté${isDemoSigned(doc) ? " • démonstration" : ""}`}>
        {doc.signature && `Accord enregistré le ${formatDate(doc.signature.signedAt)} à ${formatTime(doc.signature.signedAt)}. `}Cette version ne change plus : gardez-en une copie. Votre auto-école prépare la suite.
      </Alert>
    );
  }
  if (doc.status === "refuse") return <Alert tone="danger" icon={CircleX} title="Devis refusé">{doc.refusal && `Refusé le ${formatDate(doc.refusal.at)}. `}Il ne peut plus être signé. Votre auto-école peut vous en proposer un autre.</Alert>;
  if (doc.status === "expire") return <Alert tone="warning" icon={Clock} title="La validité de ce devis est dépassée">Il ne peut plus être signé : demandez-en un nouveau à votre auto-école.</Alert>;
  if (signed) {
    const waiting = (doc.signers ?? []).filter((s) => !s.signature).map((s) => s.name);
    return <Alert tone="info" icon={Clock} title="Votre signature est enregistrée">Le devis n’est pas encore accepté : il manque la signature de {waiting.join(", ")}.</Alert>;
  }
  return (
    <Alert tone="warning" icon={PenLine} title={`${view.signerName}, ce devis attend votre signature`} action={<ButtonLink href={`#${SIGNATURE_ANCHOR}`} icon={<PenLine className="size-4" aria-hidden />}>Aller à la signature</ButtonLink>}>
      Lisez-le en entier. Lien personnel, sans compte, ouvert jusqu’au {formatDate(view.until)}.
    </Alert>
  );
}

/** The secret link of one signer: this version of this quote, and nothing else of the school's space. */
async function Quote({ params }: Pick<PageProps<"/devis/[token]">, "params">) {
  const { token } = await params;
  const [view, tenant] = await Promise.all([getQuoteByLink(token), getTenant()]);
  if (!view.open) {
    return (
      <Card className="mx-auto max-w-2xl p-5 text-center sm:p-8">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning"><Link2Off className="size-6" aria-hidden /></span>
        <h1 className="mt-4 text-xl font-bold text-ink">Signature impossible avec ce lien</h1>
        <p className="mt-2 text-ink-muted">{view.reason}</p>
        <p className="mt-1 text-ink-muted">Demandez un nouveau lien à votre auto-école, ou signez à l’agence.</p>
        <div className="mt-5 flex justify-center"><CallSchool /></div>
      </Card>
    );
  }
  const { document: doc } = view;
  return (
    <>
      {view.staff && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-card text-sm text-ink-muted print:hidden">
          <span>Vue de l’élève, en démonstration. Une signature donnée ici compte vraiment pour ce devis.</span>
          <Link href={staffDocumentHref(doc.number)} className={buttonStyles({ variant: "secondary" })}><ArrowLeft className="size-4" aria-hidden />Revenir au devis</Link>
        </div>
      )}
      <div className="mb-4 space-y-3 print:hidden">
        <State view={view} />
        <div className="flex flex-wrap gap-2"><QuotePdfLink href={`/devis/${encodeURIComponent(token)}/pdf`} /><PrintButton fileName={`Devis ${doc.number}`} label="Imprimer" icon={<Printer className="size-4" aria-hidden />} variant="secondary" /></div>
      </div>
      <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} />
      {doc.status === "a_signer" && !view.signed && <LinkSignature token={token} version={doc.version ?? 1} signerName={view.signerName} />}
      <NoteOpened token={token} />
      <RefreshOnReturn />
      <div className="mt-6 flex justify-center print:hidden"><CallSchool /></div>
    </>
  );
}

export default function QuoteLinkPage({ params }: PageProps<"/devis/[token]">) {
  return (
    <div data-billing-page className="mx-auto w-full max-w-5xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)] print:p-0">
      <PrintStyle css={PRINT_CSS} />
      <div className="mb-6 flex min-h-14 items-center print:hidden">
        <Suspense fallback={<TenantBrandSkeleton size="lg" />}><TenantBrand size="lg" subtitle="Devis à signer" /></Suspense>
      </div>
      <main id="contenu">
        <RequireTenant fallback={<BillingDocumentSkeleton />}>
          <Suspense fallback={<BillingDocumentSkeleton />}><Quote params={params} /></Suspense>
        </RequireTenant>
      </main>
    </div>
  );
}
