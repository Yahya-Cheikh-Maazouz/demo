import { redirect } from "next/navigation";

// Only a redirect: nothing to validate for instant navigation (the nav links to the tab itself).
export const instant = false;

/** The module opens on its "Devis / Factures" tab while the contracts tab is being built. */
export default function AdministratifPage() {
  redirect("/gestion/administratif/devis-factures");
}
