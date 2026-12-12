import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { SETTINGS_SECTIONS, SECTION_PERMISSIONS, type SettingsSection } from "./settings-sections";
import { SettingsSectionNavLinks } from "./settings-section-nav-links";

/** Permission-aware links between the independently opened settings editors. */
export async function SettingsSectionNav({ active }: { active: SettingsSection }) {
  const user = await getStaffUser();
  const availableSections = SETTINGS_SECTIONS.filter((section) => can(user, SECTION_PERMISSIONS[section]));

  return (
    <div className="sticky top-[var(--staff-bar-height)] z-30 -mx-4 border-y border-line bg-canvas px-4 sm:-mx-6 sm:px-6 lg:-mx-6 lg:px-6">
      <SettingsSectionNavLinks active={active} sections={availableSections} />
    </div>
  );
}
