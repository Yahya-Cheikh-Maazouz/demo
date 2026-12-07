import { Skeleton } from "@/components/ui/skeleton";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { SETTINGS_PERMISSIONS } from "@/components/gestion/staff-shell";
import { PageHeader } from "@/components/ui/page-header";
import { CatalogueSection } from "@/features/administratif/catalogue/catalogue-section";
import { ComplianceSection } from "@/features/reglages/conformite-section";
import { IdentitySection } from "@/features/reglages/identite-section";
import { MeetingPlacesSection } from "@/features/reglages/lieux-section";
import { PermissionsSection } from "@/features/reglages/permissions-section";
import { RulesSection } from "@/features/reglages/regles-section";
import { SettingsSummary, SettingsSummarySkeleton } from "@/features/reglages/settings-summary";
import { ContractDefaultsSection } from "@/features/reglages/tarifs-section";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Réglages" };

/** Shown only to the people who cannot open any section of the settings. */
async function NoSettingsAccess() {
  const user = await getStaffUser();
  return SETTINGS_PERMISSIONS.some((p) => can(user, p)) ? null : <AccessDenied what="aux réglages de l'auto-école" />;
}

/**
 * Settings of the school, one independent section per subject; each one checks its own right and
 * renders nothing without it. Other modules add their section here (e.g. "Notifications et
 * échéances"). Anchors: #regles, #lieux, #identite, #conformite, #tarifs-hors-forfait, #formules,
 * #droits (the contracts link to #identite and #conformite to complete a missing mention).
 */
export default function SettingsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Mon auto-école"
        title="Réglages"
        description="Ce que vous saisissez ici une fois est repris partout : réservations, devis, factures et contrats de formation."
      />
      <div className="space-y-4">
        <Suspense fallback={null}>
          <NoSettingsAccess />
        </Suspense>
        <Suspense fallback={<SettingsSummarySkeleton />}>
          <SettingsSummary />
        </Suspense>
        <div className="grid items-start gap-3 xl:grid-cols-2 xl:[&>details[open]]:col-span-full">
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <RulesSection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <MeetingPlacesSection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <IdentitySection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <ComplianceSection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <ContractDefaultsSection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <CatalogueSection />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-12 rounded-2xl" />}>
            <PermissionsSection />
          </Suspense>
        </div>
      </div>
    </>
  );
}
