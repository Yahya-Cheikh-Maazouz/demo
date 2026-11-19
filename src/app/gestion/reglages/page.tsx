import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { SETTINGS_PERMISSIONS } from "@/components/gestion/staff-shell";
import { PageHeader } from "@/components/ui/page-header";
import { CatalogueSection, CatalogueSectionSkeleton } from "@/features/administratif/catalogue/catalogue-section";
import { IdentitySection, IdentitySectionSkeleton } from "@/features/reglages/identite-section";
import { RulesSection, RulesSectionSkeleton } from "@/features/reglages/regles-section";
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
 * échéances").
 */
export default function SettingsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Mon auto-école"
        title="Réglages"
        description="Ce que vous saisissez ici une fois est repris partout : devis, factures, contrats."
      />
      <div className="space-y-8">
        <Suspense fallback={null}>
          <NoSettingsAccess />
        </Suspense>
        <Suspense fallback={<RulesSectionSkeleton />}>
          <RulesSection />
        </Suspense>
        <Suspense fallback={<IdentitySectionSkeleton />}>
          <IdentitySection />
        </Suspense>
        <Suspense fallback={<CatalogueSectionSkeleton />}>
          <CatalogueSection />
        </Suspense>
      </div>
    </>
  );
}
