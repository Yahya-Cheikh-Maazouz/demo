// The four REMC competences as the student file shows them: short name, sentence, colours.

import type { RemcCode } from "@/lib/types";

export const REMC_LOOK: Record<RemcCode, { name: string; text: string; color: string; soft: string }> = {
  C1: { name: "Maîtriser", text: "Le maniement du véhicule dans un trafic nul ou faible", color: "#1b6f84", soft: "#dcf0f5" },
  C2: { name: "Appréhender", text: "La route et la circulation dans des conditions normales", color: "#b2433b", soft: "#fde3df" },
  C3: { name: "Circuler", text: "Dans des conditions difficiles et partager la route", color: "#257548", soft: "#def3e4" },
  C4: { name: "Pratiquer", text: "Une conduite autonome, sûre et économique", color: "#86660f", soft: "#fbefc9" },
};
export const REMC_CODES = Object.keys(REMC_LOOK) as RemcCode[];
