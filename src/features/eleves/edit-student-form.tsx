import type { Accompagnateur, StudentFormOptions, StudentProfile } from "@/lib/types";
import { updateStudentAction } from "./edit-student-action";
import { StudentForm } from "./student-form";
import { studentFormValues } from "./student-form-data";

export function EditStudentForm({ profile, photoUrl, companions, options, today }: { profile: StudentProfile; photoUrl: string | null; companions: Accompagnateur[]; options: StudentFormOptions; today: string }) {
  return (
    <StudentForm
      mode="modification" title={`Modifier la fiche de ${profile.firstName} ${profile.lastName}`} description="Les changements sont repris partout : dossier, contrat, espace élève."
      options={options} today={today} action={updateStudentAction} cancelHref={`/gestion/eleves/${profile.id}`}
      photoUrl={photoUrl} defaults={studentFormValues(profile, companions[0] ?? null)} otherCompanions={Math.max(0, companions.length - 1)}
    >
      <input type="hidden" name="studentId" value={profile.id} />
    </StudentForm>
  );
}
