// The 5 steps of the formation initiale before the AAC / CS (client's PDF, section 2), as the
// student and the staff read them. Pure: computed from what the API returned, never recomputed.

import { CircleCheck, CircleDashed, PenLine, TrendingUp, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { formatDate, formatDuration, formatHours } from "@/lib/format";
import type { AffiReadiness, TrainingTrack } from "@/lib/types";
import { minimumHoursMet } from "./training-meta";

export type StepKey = "heures" | "competences" | "code" | "affi" | "rdv";
export type StepState = "valide" | "en_cours" | "pret" | "a_faire";

export type ParcoursStep = {
  key: StepKey;
  title: string;
  state: StepState;
  detail: string;
  /** Progress bar under the step (the detail says the same in words). */
  progress?: { value: number; max: number };
};

/** Always shown with its text and icon: the tone only follows it. */
export const STEP_STATE_META: Record<StepState, { label: string; tone: Tone; icon: LucideIcon }> = {
  valide: { label: "Validé", tone: "success", icon: CircleCheck },
  en_cours: { label: "En cours", tone: "info", icon: TrendingUp },
  pret: { label: "Prête à signer", tone: "brand", icon: PenLine },
  a_faire: { label: "À faire", tone: "neutral", icon: CircleDashed },
};

/** "eleve": "votre moniteur·rice"; "equipe": the staff of the school, in the third person. */
export type Audience = "eleve" | "equipe";

const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

/**
 * Hours, C1–C4, code (ETG), AFFI, rendez-vous préalable. Once the AFFI is signed, the first three
 * show the prerequisites as they were when the instructor signed.
 */
export function parcoursSteps(track: TrainingTrack, readiness: AffiReadiness, audience: Audience): ParcoursStep[] {
  const base = track.affi ? track.affi.prerequisites : readiness;
  const { hours, competences } = base;
  const you = audience === "eleve";

  const openRoad =
    hours.requiredOpenRoad === null
      ? ""
      : `, dont ${formatDuration(hours.openRoad ?? 0)} sur voies ouvertes à la circulation (${formatHours(hours.requiredOpenRoad)} minimum)`;
  const hoursStep: ParcoursStep = {
    key: "heures",
    title: `Formation pratique : ${formatHours(hours.required)} minimum`,
    state: minimumHoursMet(hours) ? "valide" : hours.done > 0 ? "en_cours" : "a_faire",
    detail: `${formatDuration(hours.done)} de conduite en auto-école sur ${formatHours(hours.required)}${openRoad}.`,
    progress: { value: hours.done, max: hours.required },
  };

  const acquired = competences.filter((c) => c.status === "acquis");
  const left = competences.filter((c) => c.status !== "acquis").map((c) => c.code);
  const competencesStep: ParcoursStep = {
    key: "competences",
    title: "Compétences REMC C1 à C4",
    state:
      competences.length > 0 && left.length === 0
        ? "valide"
        : competences.some((c) => c.progress > 0)
          ? "en_cours"
          : "a_faire",
    detail:
      left.length === 0 && competences.length > 0
        ? "Les 4 compétences sont validées au livret."
        : `${acquired.length} sur 4 validées au livret · reste ${left.join(", ") || "C1 à C4"}.`,
    progress: { value: acquired.length, max: 4 },
  };

  const codeStep: ParcoursStep = {
    key: "code",
    title: "Code de la route (ETG)",
    state: base.codeObtainedAt ? "valide" : "a_faire",
    detail: base.codeObtainedAt
      ? `Obtenu le ${formatDate(base.codeObtainedAt)}.`
      : you
        ? "Pas encore obtenu. Votre auto-école l'indique dès que vous l'avez."
        : "Pas encore obtenu : renseignez la date dans « Modifier la formation » dès que l'élève l'a.",
  };

  const { affi, rdvPrealable } = track;
  const affiStep: ParcoursStep = {
    key: "affi",
    title: "Attestation de fin de formation initiale (AFFI)",
    state: affi ? "valide" : readiness.ready ? "pret" : "a_faire",
    detail: affi
      ? `Délivrée le ${formatDate(affi.validatedAt)} par ${fullName(affi.instructor)}.`
      : readiness.ready
        ? you
          ? "Tout est validé : votre moniteur·rice peut signer votre AFFI à la prochaine leçon."
          : "Tous les prérequis sont validés : le moniteur peut la signer depuis son espace."
        : you
          ? "Délivrée et signée par votre moniteur·rice quand les trois étapes ci-dessus et son bilan de fin de formation sont validés."
          : "Signée par le moniteur depuis son espace, quand les trois étapes ci-dessus et son bilan de fin de formation sont validés.",
  };

  const rdvStep: ParcoursStep = {
    key: "rdv",
    title: "Rendez-vous préalable (2 h)",
    state: rdvPrealable ? "valide" : "a_faire",
    detail: rdvPrealable
      ? `Effectué le ${formatDate(rdvPrealable.date)} avec ${fullName(rdvPrealable.instructor)} et ${rdvPrealable.accompagnateur}.`
      : you
        ? "2 h avec votre moniteur·rice et au moins un de vos accompagnateurs, dans la voiture de l'auto-école, après l'AFFI."
        : "2 h avec le moniteur et au moins un accompagnateur, après l'AFFI. Le moniteur l'enregistre depuis son espace.",
  };

  return [hoursStep, competencesStep, codeStep, affiStep, rdvStep];
}
