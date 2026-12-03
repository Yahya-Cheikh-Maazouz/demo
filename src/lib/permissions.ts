// Permission checks shared by server and client code. The UI hides what a person cannot do;
// the API checks again on every call.

import type { Permission, User } from "@/lib/types";

export function can(user: Pick<User, "permissions">, permission: Permission): boolean {
  return user.permissions.includes(permission);
}

/**
 * The planning rights the gérant configures per role (Réglages → Rôles et permissions → Planning,
 * spec D01–D02), in the spec's order. Gérant and assistante have them all by default (parity).
 * `label`: the spec's wording; `description`: one line of explanation under it.
 * ("planning.forcer" is not part of it: it only remains for the instructors' sync screens.)
 */
export const PLANNING_PERMISSIONS: ReadonlyArray<{ key: Permission; label: string; description: string }> = [
  {
    key: "planning.voir",
    label: "Consulter l'agenda, les fiches et les indicateurs du planning",
    description: "Voir les vues semaine, journée et mois, ouvrir la fiche d'une séance et lire les indicateurs et les alertes.",
  },
  {
    key: "planning.gerer",
    label: "Créer un rendez-vous simple ou une série",
    description: "Réserver depuis « Nouveau RDV », depuis la grille ou depuis la fiche élève, une séance ou une série hebdomadaire.",
  },
  {
    key: "planning.modifier",
    label: "Modifier, déplacer, replanifier et remplacer un moniteur",
    description: "Changer l'horaire, le motif ou le lieu d'un rendez-vous, le glisser-déposer, replanifier une séance « À replanifier ».",
  },
  {
    key: "planning.annuler",
    label: "Annuler une séance",
    description: "Annuler à tout moment, sans délai ni débit d'heures : la séance reste visible dans l'historique.",
  },
  {
    key: "planning.supprimer",
    label: "Supprimer une séance créée par erreur",
    description: "Retirer une séance saisie par erreur de toutes les vues (trace d'audit conservée, heures débitées recréditées).",
  },
  {
    key: "planning.presence",
    label: "Déclarer une séance effectuée et signée ou une absence",
    description: "Marquer « Effectué · signé » ou « Absent » une fois la séance commencée, et corriger une absence.",
  },
  {
    key: "planning.indisponibilites",
    label: "Créer, modifier et désactiver une règle d'indisponibilité",
    description: "Bloquer un moniteur, un véhicule ou l'agence ; les rendez-vous concernés passent « À replanifier ».",
  },
  {
    key: "planning.exception",
    label: "Autoriser une exception financière ou de trajet",
    description: "Réserver une séance de conduite malgré une échéance impayée ou des heures non couvertes.",
  },
  {
    key: "planning.rdvpermis",
    label: "Accéder aux fonctions RdvPermis en mode démonstration et imprimer",
    description: "Ouvrir l'onglet RdvPermis (créneaux fictifs, brouillons locaux) et imprimer les bordereaux.",
  },
  {
    key: "planning.exporter",
    label: "Exporter un rendez-vous ou préparer un rappel SMS",
    description: "Télécharger le fichier agenda (.ics) d'une séance et préparer le texte d'un rappel SMS.",
  },
];

/** Keys of PLANNING_PERMISSIONS: the rights a school configures per role. */
export const CONFIGURABLE_PLANNING_PERMISSIONS: readonly Permission[] = PLANNING_PERMISSIONS.map((p) => p.key);
