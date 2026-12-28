"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { inviteTeamMember, setMemberStatus, updateMemberAccess } from "@/lib/api/gestion";
import type { Permission } from "@/lib/types";

export type ComptableAccessActionState = {
  message: string;
  error: boolean;
  attempt: number;
  /** Only in the answer that creates the account: never readable again. */
  provisionalPassword?: string;
};

const value = (data: FormData, key: string) => {
  const found = data.get(key);
  return typeof found === "string" ? found.trim() : "";
};
const values = (data: FormData, key: string) => data.getAll(key).filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);

export async function inviteComptableAction(_previous: ComptableAccessActionState, data: FormData): Promise<ComptableAccessActionState> {
  const attempt = _previous.attempt + 1;
  try {
    const result = await inviteTeamMember({
      firstName: value(data, "firstName"),
      lastName: value(data, "lastName"),
      email: value(data, "email"),
      cabinet: value(data, "cabinet") || null,
      role: "comptable",
      office: null,
      offices: values(data, "office"),
    });
    if (!result.ok) return { message: result.error, error: true, attempt };
    refresh();
    return { message: "Accès Comptable créé. Le périmètre et l’export se règlent ci-dessous.", error: false, attempt, provisionalPassword: result.data.provisionalPassword };
  } catch (error) {
    unstable_rethrow(error);
    return { message: "La création de cet accès a échoué.", error: true, attempt };
  }
}

export async function updateComptableAccessAction(_previous: ComptableAccessActionState, data: FormData): Promise<ComptableAccessActionState> {
  const attempt = _previous.attempt + 1;
  const memberId = value(data, "memberId");
  if (!/^[\w:.-]{1,160}$/.test(memberId)) return { message: "Compte invalide.", error: true, attempt };
  const permissions: Permission[] = ["comptabilite.voir"];
  if (data.get("export") === "on") permissions.push("comptabilite.exporter");
  try {
    const result = await updateMemberAccess(memberId, { permissions, office: null, offices: values(data, "office") });
    if (!result.ok) return { message: result.error, error: true, attempt };
    refresh();
    return { message: "Périmètre comptable enregistré.", error: false, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { message: "Les autorisations n’ont pas été enregistrées.", error: true, attempt };
  }
}

export async function revokeComptableAction(_previous: ComptableAccessActionState, data: FormData): Promise<ComptableAccessActionState> {
  const attempt = _previous.attempt + 1;
  const memberId = value(data, "memberId");
  if (!/^[\w:.-]{1,160}$/.test(memberId)) return { message: "Compte invalide.", error: true, attempt };
  try {
    const result = await setMemberStatus(memberId, "desactive");
    if (!result.ok) return { message: result.error, error: true, attempt };
    refresh();
    return { message: "Accès révoqué. Les prochaines requêtes seront refusées.", error: false, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { message: "La révocation a échoué.", error: true, attempt };
  }
}

