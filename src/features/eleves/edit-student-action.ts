"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { updateStudent } from "@/lib/api/gestion";
import type { StudentInput } from "@/lib/types";
import type { StudentFileActionState } from "./action-state";

function read(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateStudentAction(previous: StudentFileActionState, formData: FormData): Promise<StudentFileActionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const id = read(formData, "studentId");
  if (!/^[\w-]{1,64}$/.test(id)) return { status: "error", code: "invalide", message: "Élève introuvable.", attempt };
  const patch: Partial<StudentInput> = {
    firstName: read(formData, "firstName"),
    lastName: read(formData, "lastName"),
    birthDate: read(formData, "birthDate"),
    birthPlace: read(formData, "birthPlace") || null,
    gender: read(formData, "gender") as StudentInput["gender"],
    neph: read(formData, "neph").replace(/\s/g, "") || null,
    nephStatus: read(formData, "nephStatus") as Exclude<StudentInput["nephStatus"], undefined>,
    email: read(formData, "email"),
    phone: read(formData, "phone"),
    phoneSecondary: read(formData, "phoneSecondary") || null,
    address: {
      line1: read(formData, "address.line1"),
      postalCode: read(formData, "address.postalCode"),
      city: read(formData, "address.city"),
    },
    office: read(formData, "office"),
    training: read(formData, "training") as StudentInput["training"],
    gearbox: read(formData, "gearbox") as StudentInput["gearbox"],
    studentType: read(formData, "studentType") as StudentInput["studentType"],
    financer: read(formData, "financer"),
    accelerated: read(formData, "accelerated") === "1",
    referentInstructorId: read(formData, "referentInstructorId"),
    restrictedToReferent: read(formData, "restrictedToReferent") === "1",
  };
  try {
    const result = await updateStudent(id, patch);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    redirect(`/gestion/eleves/${id}?updated=1`);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "La fiche n’a pas pu être enregistrée. Réessayez.", attempt };
  }
}
