import { Suspense, type ReactNode } from "react";
import { TenantBrandSkeleton } from "@/components/tenant-brand";
import { AuthBrand } from "@/features/auth/auth-brand";
import { AuthHelp, AuthHelpSkeleton } from "@/features/auth/auth-help";
import { BrandPanel } from "@/features/auth/brand-panel";

/**
 * Sign-in pages. Mobile: one column, school brand on top, form below.
 * From lg: split screen, form on the left and the auto-école's brand panel on the right.
 * Each page wraps its content in <RequireTenant> for unknown subdomains.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]">
      <div className="relative flex min-h-dvh flex-col overflow-hidden bg-surface px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-8 lg:px-10 xl:px-14 2xl:px-20">
        <div aria-hidden className="pointer-events-none absolute -top-56 -left-48 size-[30rem] rounded-full bg-brand-soft/60 blur-3xl" />
        <header className="relative mx-auto flex min-h-16 w-full max-w-[30rem] items-center">
          <Suspense fallback={<TenantBrandSkeleton size="lg" />}>
            <AuthBrand />
          </Suspense>
        </header>

        <main id="contenu" className="relative flex flex-1 flex-col pt-7 pb-8 sm:justify-center sm:py-10 lg:py-7">
          <div className="mx-auto w-full max-w-[30rem]">{children}</div>
        </main>

        <footer className="relative mx-auto w-full max-w-[30rem]">
          <Suspense fallback={<AuthHelpSkeleton />}>
            <AuthHelp />
          </Suspense>
        </footer>
      </div>

      <BrandPanel />
    </div>
  );
}
