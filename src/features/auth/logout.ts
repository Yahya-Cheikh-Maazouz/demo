"use server";

import { redirect } from "next/navigation";
import { deleteSession } from "@/lib/session";
import { loginPath, STUDENT_DOCUMENTS } from "./redirect";

export async function logout() {
  await deleteSession();
  redirect("/connexion");
}

/** From the link of a request for documents opened with another session: closes it, then the student signs in. */
export async function logoutForStudent() {
  await deleteSession();
  redirect(loginPath(STUDENT_DOCUMENTS));
}
