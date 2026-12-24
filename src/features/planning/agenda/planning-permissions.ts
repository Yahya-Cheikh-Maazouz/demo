import { can } from "@/lib/permissions";
import type { User } from "@/lib/types";

/**
 * What the signed-in staff member may do on the planning, computed once by the page from their
 * effective rights (role defaults set in Réglages, then per-person overrides). The API re-checks
 * every right: this only decides what the UI offers.
 */
export type PlanningPermissions = {
  /** « Consulter l'agenda, les fiches et les indicateurs du planning ». */
  canView: boolean;
  /** « Créer un rendez-vous simple ou une série » (also needs eleves.voir to pick a student). */
  canCreate: boolean;
  /** « Modifier, déplacer, replanifier et remplacer un moniteur ». */
  canEdit: boolean;
  /** « Transférer des élèves » to another instructor: the gérant (same rule in src/lib/api/transfers.ts). */
  canTransfer: boolean;
  /** « Annuler une séance ». */
  canCancel: boolean;
  /** « Supprimer une séance créée par erreur ». */
  canDelete: boolean;
  /** « Déclarer une séance effectuée et signée ou une absence ». */
  canPresence: boolean;
  /** « Créer, modifier et désactiver une règle d'indisponibilité ». */
  canUnavailability: boolean;
  /** « Autoriser une exception financière ou de trajet ». */
  canException: boolean;
  /** « Accéder aux fonctions RdvPermis en mode démonstration et imprimer ». */
  canRdvPermis: boolean;
  /** « Exporter un rendez-vous ou préparer un rappel SMS ». */
  canExport: boolean;
  /** Student file link, NEPH, phone (eleves.voir). */
  canSeeStudents: boolean;
  /** « Livret pédagogique (REMC) » link: the pedagogical file is read from the student file (eleves.voir). */
  canSeeLivret: boolean;
  /** « Encaisser » link to the cash register (caisse.encaisser). */
  canCollect: boolean;
  /** Accept or refuse the proof of a late cancellation (eleves.gerer). */
  canReviewProofs: boolean;
};

export function planningPermissions(user: Pick<User, "permissions">): PlanningPermissions {
  const canSeeStudents = can(user, "eleves.voir");
  return {
    canView: can(user, "planning.voir"),
    canCreate: can(user, "planning.gerer") && canSeeStudents,
    canEdit: can(user, "planning.modifier"),
    canTransfer: can(user, "planning.modifier") && can(user, "equipe.gerer"),
    canCancel: can(user, "planning.annuler"),
    canDelete: can(user, "planning.supprimer"),
    canPresence: can(user, "planning.presence"),
    canUnavailability: can(user, "planning.indisponibilites"),
    canException: can(user, "planning.exception"),
    canRdvPermis: can(user, "planning.rdvpermis"),
    canExport: can(user, "planning.exporter"),
    canSeeStudents,
    canSeeLivret: canSeeStudents,
    canCollect: can(user, "caisse.encaisser"),
    canReviewProofs: can(user, "eleves.gerer"),
  };
}
