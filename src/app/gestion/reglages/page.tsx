import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { SETTINGS_PERMISSIONS } from "@/components/gestion/staff-shell";
import { PageHeader } from "@/components/ui/page-header";
import { CatalogueSection, CatalogueSectionSkeleton } from "@/features/administratif/catalogue/catalogue-section";
import { ComplianceSection, ComplianceSectionSkeleton } from "@/features/reglages/conformite-section";
import { IdentitySection, IdentitySectionSkeleton } from "@/features/reglages/identite-section";
import { MeetingPlacesSection, MeetingPlacesSectionSkeleton } from "@/features/reglages/lieux-section";
import { PermissionsSection, PermissionsSectionSkeleton } from "@/features/reglages/permissions-section";
import { RulesSection, RulesSectionSkeleton } from "@/features/reglages/regles-section";
import { SettingsSummary, SettingsSummarySkeleton } from "@/features/reglages/settings-summary";
import { ContractDefaultsSection, ContractDefaultsSectionSkeleton } from "@/features/reglages/tarifs-section";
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
      <div className="space-y-8">
        <Suspense fallback={null}>
          <NoSettingsAccess />
        </Suspense>
        <Suspense fallback={<SettingsSummarySkeleton />}>
          <SettingsSummary />
        </Suspense>
        <Suspense fallback={<RulesSectionSkeleton />}>
          <RulesSection />
        </Suspense>
        <Suspense fallback={<MeetingPlacesSectionSkeleton />}>
          <MeetingPlacesSection />
        </Suspense>
        <Suspense fallback={<IdentitySectionSkeleton />}>
          <IdentitySection />
        </Suspense>
        <Suspense fallback={<ComplianceSectionSkeleton />}>
          <ComplianceSection />
        </Suspense>
        <Suspense fallback={<ContractDefaultsSectionSkeleton />}>
          <ContractDefaultsSection />
        </Suspense>
        <Suspense fallback={<CatalogueSectionSkeleton />}>
          <CatalogueSection />
        </Suspense>
        <Suspense fallback={<PermissionsSectionSkeleton />}>
          <PermissionsSection />
        </Suspense>
      </div>
    </>
  );
}
