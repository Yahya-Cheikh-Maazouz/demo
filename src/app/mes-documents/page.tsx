import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, LogIn, UserRound } from "lucide-react";
import { TenantBrand, TenantBrandSkeleton } from "@/components/tenant-brand";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SubmitButton } from "@/components/ui/submit-button";
import { logoutForStudent } from "@/features/auth/logout";
import { loginPath, STUDENT_DOCUMENTS } from "@/features/auth/redirect";
import { RequireTenant } from "@/features/auth/tenant-gate";
import { homePathFor } from "@/lib/auth-constants";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Mes documents", robots: { index: false, follow: false } };

/**
 * The link of a request for documents, for a student who has an account: straight to their own
 * documents, after the sign-in when needed. Opened with somebody else's session (the office trying
 * the link), it says so instead of leading to the wrong space.
 */
async function OwnDocuments() {
  const session = await getSession();
  if (!session) redirect(loginPath(STUDENT_DOCUMENTS));
  const { user } = session;
  if (user.role === "eleve") redirect(STUDENT_DOCUMENTS);
  return (
    <Card className="p-5 text-center sm:p-8">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><UserRound className="size-6" aria-hidden /></span>
      <h1 className="mt-4 text-xl font-bold text-ink">Ce lien ouvre le compte de l’élève</h1>
      <p className="mt-2 text-ink-muted">
        La session ouverte dans ce navigateur est celle de <strong className="font-semibold text-ink">{user.firstName} {user.lastName}</strong>. L’élève, lui, arrive sur « Mes documents » dès qu’il est connecté.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <form action={logoutForStudent}>
          <SubmitButton icon={<LogIn className="size-4" aria-hidden />} pendingLabel="Ouverture…">Me connecter comme élève</SubmitButton>
        </form>
        <Link href={homePathFor(user.role)} className={buttonStyles({ variant: "secondary" })}><ArrowLeft className="size-4" aria-hidden />Revenir à mon espace</Link>
      </div>
      <p className="mt-4 text-sm text-ink-muted">Votre session sera fermée. Pour la garder, ouvrez le lien dans une fenêtre privée.</p>
    </Card>
  );
}

export default function OwnDocumentsPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <header className="mb-6 flex min-h-14 items-center">
        <Suspense fallback={<TenantBrandSkeleton size="lg" />}><TenantBrand size="lg" subtitle="Espace élève" /></Suspense>
      </header>
      <main id="contenu">
        <RequireTenant fallback={<Skeleton className="h-64 rounded-2xl" />}>
          <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}><OwnDocuments /></Suspense>
        </RequireTenant>
      </main>
    </div>
  );
}
