import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { Alert } from "@/components/ui/alert";
import { EditStudentForm } from "@/features/eleves/edit-student-form";
import { getStudentDossier } from "@/lib/api/dossier";
import { getStaffUser, getStudentFile, getStudentFormOptions, getStudentTraining } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Modifier une fiche élève" };

const ID = /^[\w-]{1,64}$/;

export default async function EditStudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!can(user, "eleves.gerer")) return <AccessDenied what="à la modification des élèves" />;
  if (!ID.test(id)) notFound();
  const [file, dossier, training, options, readOnly] = await Promise.all([getStudentFile(id), getStudentDossier(id), getStudentTraining(id), getStudentFormOptions(), isReadOnly()]);
  if (!file || !dossier) notFound();
  if (readOnly || file.profile.archived) return <Alert tone="info" title="Modification indisponible">Cette fiche est en lecture seule ou archivée. Revenez au dossier de l’élève.</Alert>;
  return <>
    <BackLink href={`/gestion/eleves/${id}`}>Fiche de {file.profile.firstName} {file.profile.lastName}</BackLink>
    <EditStudentForm profile={file.profile} photoUrl={dossier.photo} companions={training?.track.accompagnateurs ?? []} options={options} today={dayKey(file.now)} />
  </>;
}
