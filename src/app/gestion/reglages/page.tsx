import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { SETTINGS_PERMISSIONS } from "@/components/gestion/staff-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogueSection } from "@/features/administratif/catalogue/catalogue-section";
import { ComplianceSection } from "@/features/reglages/conformite-section";
import { IdentitySection, ImageSection } from "@/features/reglages/identite-section";
import { LegacySettingsHashRedirect } from "@/features/reglages/legacy-settings-hash-redirect";
import { MeetingPlacesSection } from "@/features/reglages/lieux-section";
import { MailboxSection } from "@/features/reglages/messagerie-section";
import { PermissionsSection } from "@/features/reglages/permissions-section";
import { RulesSection } from "@/features/reglages/regles-section";
import { SettingsNav } from "@/features/reglages/settings-nav";
import { SECTION_PERMISSIONS, SETTINGS_SECTIONS, settingsSectionOf, type SettingsSection } from "@/features/reglages/settings-sections";
import { ContractDefaultsSection } from "@/features/reglages/tarifs-section";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Réglages" };

function SelectedSettingsSection({ section }: { section: SettingsSection }) {
  switch (section) {
    case "reservations":
      return <RulesSection />;
    case "identite":
      return <IdentitySection />;
    case "messagerie":
      return <MailboxSection />;
    case "conformite":
      return <ComplianceSection />;
    case "facturation":
      return (
        <div className="space-y-3">
          <ContractDefaultsSection />
          <CatalogueSection />
        </div>
      );
    case "image":
      return <ImageSection />;
    case "lieux":
      return <MeetingPlacesSection />;
    case "droits":
      return <PermissionsSection />;
  }
}

/** The section asked for, else the first one the person may open. */
async function SettingsContent({ requested }: { requested: SettingsSection | null }) {
  const user = await getStaffUser();
  if (!SETTINGS_PERMISSIONS.some((permission) => can(user, permission))) return <AccessDenied what="aux réglages de l'auto-école" />;
  const section = requested ?? SETTINGS_SECTIONS.find((s) => can(user, SECTION_PERMISSIONS[s]));
  if (!section) return <AccessDenied what="à cette rubrique des réglages" />;
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(13.5rem,1fr)_minmax(0,3.2fr)] lg:gap-4">
      <SettingsNav active={section} />
      <div data-settings-density className="min-w-0">
        {can(user, SECTION_PERMISSIONS[section]) ? <SelectedSettingsSection section={section} /> : <AccessDenied what="à cette rubrique des réglages" />}
      </div>
    </div>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const requested = settingsSectionOf((await searchParams).section);

  return (
    <div data-white-page className="mx-auto max-w-[1388px] 2xl:px-9">
      <LegacySettingsHashRedirect />
      <PageHeader title="Réglages de l’agence" description="Chaque réglage enregistré s’applique aussitôt au planning, aux documents et à l’espace des élèves." />
      <Suspense
        fallback={
          <div className="grid gap-4 lg:grid-cols-[minmax(13.5rem,1fr)_minmax(0,3.2fr)]" aria-label="Chargement des réglages">
            <Skeleton className="h-96 w-full rounded-2xl" />
            <Skeleton className="h-[32rem] w-full rounded-2xl" />
          </div>
        }
      >
        <SettingsContent requested={requested} />
      </Suspense>
    </div>
  );
}
