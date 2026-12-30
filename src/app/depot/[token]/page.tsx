import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, CircleCheck, Link2Off } from "lucide-react";
import { CallSchool } from "@/components/call-school";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RequireTenant } from "@/features/auth/tenant-gate";
import { depositDocumentAction } from "@/features/documents/actions";
import { RequiredDocumentItem, RequiredDocumentListSkeleton } from "@/features/documents/required-documents";
import { getDeposit } from "@/lib/api/depot";
import { formatDate } from "@/lib/format";

/** The address is the only key: it is neither indexed nor passed on to another site. */
export const metadata: Metadata = { title: "Dépôt de pièces", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * The secret link of a request for documents: the student sees what this request asks for and sends
 * it, without an account. The files already received are never shown here.
 */
async function Deposit({ params }: Pick<PageProps<"/depot/[token]">, "params">) {
  const { token } = await params;
  const view = await getDeposit(token);
  if (!view.open) {
    return (
      <Card className="p-5 text-center sm:p-8">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning"><Link2Off className="size-6" aria-hidden /></span>
        <h1 className="mt-4 text-xl font-bold text-ink">Dépôt impossible avec ce lien</h1>
        <p className="mt-2 text-ink-muted">{view.reason}</p>
        <p className="mt-1 text-ink-muted">Demandez un nouveau lien à votre auto-école, ou apportez vos pièces à l’agence.</p>
        <div className="mt-5 flex justify-center"><CallSchool /></div>
      </Card>
    );
  }
  const { documents } = view;
  const left = documents.filter((d) => d.status === "manquant" || d.status === "refuse").length;
  return (
    <>
      {view.staffHref && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-card text-sm text-ink-muted">
          <span>Vous voyez la page de l’élève. Un fichier déposé ici arrive vraiment dans son dossier.</span>
          <Link href={view.staffHref} className={buttonStyles({ variant: "secondary" })}><ArrowLeft className="size-4" aria-hidden />Revenir au dossier</Link>
        </div>
      )}
      <h1 className="text-2xl font-bold tracking-tight text-ink">Bonjour {view.firstName}, déposez vos pièces</h1>
      <p className="mt-1.5 text-ink-muted">Pour votre dossier de permis. Lien personnel, sans compte, ouvert jusqu’au <time dateTime={view.until}>{formatDate(view.until)}</time>.</p>
      {left === 0 && <Alert tone="success" icon={CircleCheck} title="Toutes les pièces demandées sont arrivées" className="mt-4">Votre auto-école les contrôle et vous prévient si l’une d’elles est à refaire.</Alert>}
      <Card className="mt-4">
        <h2 className="px-5 pt-4 text-base font-bold text-ink">{documents.length} pièce{documents.length > 1 ? "s" : ""} demandée{documents.length > 1 ? "s" : ""}{left > 0 && left < documents.length && ` · ${left} encore attendue${left > 1 ? "s" : ""}`}</h2>
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {documents.map((document) => <RequiredDocumentItem key={document.id} document={document} action={depositDocumentAction.bind(null, token)} />)}
        </ul>
      </Card>
      <p className="mt-4 text-center text-sm text-ink-muted">Vous préférez passer à l’agence ? Vos pièces y sont acceptées aussi.</p>
      <div className="mt-2 flex justify-center"><CallSchool /></div>
    </>
  );
}

export default function DepositPage({ params }: PageProps<"/depot/[token]">) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <header className="mb-6 flex min-h-14 items-center">
        <Suspense fallback={<TenantBrandSkeleton size="lg" />}><TenantBrand size="lg" subtitle="Dépôt de pièces" /></Suspense>
      </header>
      <main id="contenu">
        <RequireTenant fallback={<RequiredDocumentListSkeleton />}>
          <Suspense fallback={<RequiredDocumentListSkeleton />}><Deposit params={params} /></Suspense>
        </RequireTenant>
      </main>
    </div>
  );
}
