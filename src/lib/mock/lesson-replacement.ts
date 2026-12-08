import { motifNeeds, motifsOf } from "@/lib/planning-motifs";
import { formatDateLong, formatTime } from "@/lib/format";
import type { ActionResult, LessonReplacementOption, SavedLessons, UnavailabilityRuleInput, User } from "@/lib/types";
import { checkLessonDraft, draftOf, writeUpdateLesson } from "./planning-staff";
import { fullName, isActive, tenantState } from "./store";
import { notifyStudent } from "./student-space";
import { replacementRule, ruleHitsLesson } from "./unavailability";

export function readLessonReplacements(
  tenantSlug: string,
  lessonId: string,
  input: UnavailabilityRuleInput,
  now: Date,
): ActionResult<LessonReplacementOption[]> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson || !isActive(lesson) || lesson.start <= now.toISOString()) {
    return { ok: false, code: "non_modifiable", error: "Ce rendez-vous n'est plus modifiable." };
  }
  const rule = replacementRule(t, input);
  if (!rule.ok) return rule;
  if (!ruleHitsLesson(t, rule.data, lesson)) {
    return { ok: false, code: "conflit_resolu", error: "Ce rendez-vous n'est plus concerné. Actualisez la liste." };
  }
  const vehicleOnly = input.resource === "vehicule";
  if (!vehicleOnly && input.resource !== "moniteur" && input.resource !== "moniteur_vehicule") {
    return { ok: true, data: [] };
  }
  const instructors = vehicleOnly ? [lesson.instructor] : t.staff.instructors.filter((i) => i.id !== lesson.instructor?.id);
  const vehicles = motifNeeds(motifsOf(lesson)).vehicle
    ? t.staff.vehicles.filter((v) => !vehicleOnly || v.id !== lesson.vehicle?.id)
    : [null];
  const options: LessonReplacementOption[] = [];
  for (const instructor of instructors) {
    for (const vehicle of vehicles) {
      // The rule may still be a draft: exclude its resources before checking the existing timetable.
      if (ruleHitsLesson(t, rule.data, { ...lesson, instructor, vehicle })) continue;
      const draft = { ...draftOf(t, lesson), instructorId: instructor?.id ?? null, vehicle: vehicle?.id ?? null };
      const checked = checkLessonDraft(tenantSlug, draft, { lessonId, allowException: false }, now);
      if (!checked.ok || checked.data.blocking) continue;
      options.push({
        id: `${instructor?.id ?? "salle"}:${vehicle?.id ?? "sans-vehicule"}`,
        instructorId: instructor?.id ?? null,
        vehicleId: vehicle?.id ?? null,
        label: [instructor ? fullName(instructor) : "En salle", vehicle?.label].filter(Boolean).join(" · "),
      });
    }
  }
  return { ok: true, data: options };
}

export function writeLessonReplacement(
  tenantSlug: string,
  actor: User,
  lessonId: string,
  input: UnavailabilityRuleInput,
  optionId: string,
  now: Date,
): ActionResult<SavedLessons> {
  const available = readLessonReplacements(tenantSlug, lessonId, input, now);
  if (!available.ok) return available;
  const option = available.data.find((item) => item.id === optionId);
  if (!option) return { ok: false, code: "conflit", error: "Ce remplacement n'est plus disponible. Rechargez les propositions." };
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId)!;
  const previous = lesson.instructor;
  const saved = writeUpdateLesson(tenantSlug, actor, lessonId, {
    ...draftOf(t, lesson),
    instructorId: option.instructorId,
    vehicle: option.vehicleId,
  }, { allowException: false }, now);
  if (saved.ok && previous && lesson.instructor && lesson.instructor.id !== previous.id) {
    notifyStudent(t, lesson.studentId, "Changement de moniteur pour votre leçon",
      `Bonjour, ${fullName(previous)} est indisponible : votre leçon du ${formatDateLong(lesson.start).toLowerCase()} à ${formatTime(lesson.start)} aura lieu avec ${fullName(lesson.instructor)}. L'horaire ne change pas.`, now);
  }
  return saved;
}
