import type { ReactNode } from "react";
import { BureauFrame } from "@/features/moniteur/bureau/bureau-frame";

/**
 * « Vue Bureau » of the instructor space (PC, client feedback of 23 Nov 2026, M1): the same account
 * and rights as the « Vue Terrain » (/moniteur), a wide layout with the header (M4) and 4 tabs, one
 * sub-route each: Planning & préparation, Mes élèves, Examens blancs, Disponibilités & secrétariat.
 */
export default function BureauLayout({ children }: { children: ReactNode }) {
  return <BureauFrame>{children}</BureauFrame>;
}
