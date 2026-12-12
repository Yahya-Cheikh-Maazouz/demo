import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { SETTINGS_PERMISSIONS } from "@/components/gestion/staff-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogueSection } from "@/features/administratif/catalogue/catalogue-section";
import { ComplianceSection } from "@/features/reglages/conformite-section";
import { IdentitySection } from "@/features/reglages/identite-section";
import { LegacySettingsHashRedirect } from "@/features/reglages/legacy-settings-hash-redirect";
import { MeetingPlacesSection } from "@/features/reglages/lieux-section";
import { PermissionsSection } from "@/features/reglages/permissions-section";
import { RulesSection } from "@/features/reglages/regles-section";
import { SettingsSectionNav } from "@/features/reglages/settings-section-nav";
import { SECTION_PERMISSIONS, SECTION_TITLES, isSettingsSection, type SettingsSection } from "@/features/reglages/settings-sections";
import { SettingsHome } from "@/features/reglages/settings-home";
import { ContractDefaultsSection } from "@/features/reglages/tarifs-section";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Réglages" };

/** Shown only to the people who cannot open any section of the settings. */
async function NoSettingsAccess() {
  const user = await getStaffUser();
  return SETTINGS_PERMISSIONS.some((permission) => can(user, permission)) ? null : <AccessDenied what="aux réglages de l'auto-école" />;
}

function SelectedSettingsSection({ section }: { section: SettingsSection }) {
  switch (section) {
    case "reservations":
      return <RulesSection />;
    case "lieux":
      return <MeetingPlacesSection />;
    case "identite":
      return <IdentitySection />;
    case "conformite":
      return <ComplianceSection />;
    case "tarifs":
      return <ContractDefaultsSection />;
    case "formules":
      return <CatalogueSection />;
    case "droits":
      return <PermissionsSection />;
  }
}

async function GuardedSettingsSection({ section }: { section: SettingsSection }) {
  const user = await getStaffUser();
  if (!can(user, SECTION_PERMISSIONS[section])) return <AccessDenied what="à cette rubrique des réglages" />;
  return <SelectedSettingsSection section={section} />;
}

function SettingsHomeSkeleton() {
  return (
    <div className="grid gap-x-10 gap-y-7 md:grid-cols-2" aria-label="Chargement des réglages">
      {[0, 1, 2, 3].map((group) => (
        <section key={group} className="space-y-3">
          <Skeleton className="h-5 w-36" />
          <div className="space-y-2 border-y border-line py-2">
            <Skeleton className="h-[3.75rem] w-full" />
            <Skeleton className="h-[3.75rem] w-full" />
          </div>
        </section>
      ))}
    </div>
  );
}

/** Keep the existing hash links usable while the sections live in their own query-selected view. */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { section: requestedSection } = await searchParams;
  const section = isSettingsSection(requestedSection) ? requestedSection : null;

  return (
    <>
      <LegacySettingsHashRedirect />
      <Suspense fallback={null}>
        <NoSettingsAccess />
      </Suspense>
      {section ? (
        <>
          <h1 className="sr-only">{SECTION_TITLES[section]}</h1>
          <div data-settings-density className="space-y-3">
            <Suspense fallback={<div className="h-11 border-y border-line" aria-hidden="true" />}>
              <SettingsSectionNav active={section} />
            </Suspense>
            <Suspense fallback={<Skeleton className="h-72 w-full rounded-2xl" />}>
              <GuardedSettingsSection section={section} />
            </Suspense>
          </div>
        </>
      ) : (
        <>
          <PageHeader title="Réglages" description="Choisissez une rubrique pour modifier les règles, documents, tarifs ou accès de l’auto-école." />
          <Suspense fallback={<SettingsHomeSkeleton />}>
            <SettingsHome />
          </Suspense>
        </>
      )}
    </>
  );
}
