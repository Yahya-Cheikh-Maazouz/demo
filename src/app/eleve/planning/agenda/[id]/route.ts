// « Ajouter à mon agenda (.ics) »: one lesson, or one code session the signed-in student registered
// to, as an iCalendar file. Anything else (another student's lesson, a session the student is not
// registered to, an unknown id) answers 404. Without a student session, the API redirects to
// /connexion (proxy.ts already does it for /eleve).

import { buildIcs, type IcsEvent } from "@/features/planning/reservations/ics";
import { RESERVATION_ID_PATTERN } from "@/features/planning/reservations/model";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { getCodeSessions, getLessons } from "@/lib/api/eleve";
import { getTenant } from "@/lib/tenant";
import type { Lesson, StudentCodeSession } from "@/lib/types";
import { instructorLabel, withInstructorLabel } from "@/lib/planning-motifs";

const NOT_FOUND_HEADERS = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" };

function notFound(): Response {
  return new Response("Rendez-vous introuvable.", { status: 404, headers: NOT_FOUND_HEADERS });
}

function lessonEvent(lesson: Lesson, stamp: string, school: { name: string; slug: string }): IcsEvent {
  const type = LESSON_TYPE_META[lesson.type].label;
  // « Leçon de code en salle. » / « Leçon de code · en salle » for a code lesson without instructor.
  const details = [
    `${type} ${withInstructorLabel(lesson)}.`,
    `Point de rendez-vous : ${lesson.meetingPoint}.`,
    lesson.vehicle ? `Véhicule : ${lesson.vehicle.label} (${lesson.vehicle.plate}).` : null,
    lesson.objective ? `Consigne : ${lesson.objective}.` : null,
    lesson.status === "a_confirmer" ? "En attente de la confirmation du moniteur." : null,
    lesson.status === "a_replanifier" ? "À replanifier : l'auto-école vous propose bientôt un nouvel horaire." : null,
    `${school.name}.`,
  ];
  return {
    uid: `lecon-${lesson.id}@${school.slug}`,
    start: lesson.start,
    end: lesson.end,
    stamp,
    summary: `${type} · ${lesson.instructor ? instructorLabel(lesson) : "en salle"}`,
    location: lesson.meetingPoint,
    description: details.filter((line): line is string => line !== null).join("\n"),
    status: lesson.status === "annule" ? "CANCELLED" : lesson.status === "a_confirmer" || lesson.status === "a_replanifier" ? "TENTATIVE" : "CONFIRMED",
    organizer: school.name,
  };
}

function sessionEvent(session: StudentCodeSession, stamp: string, school: { name: string; slug: string }): IcsEvent {
  const instructor = `${session.instructor.firstName} ${session.instructor.lastName}`;
  const location = `${session.room}, ${session.office}`;
  return {
    uid: `cours-code-${session.id}@${school.slug}`,
    start: session.start,
    end: session.end,
    stamp,
    summary: `Cours de code · ${session.theme}`,
    location,
    description: [`Cours de code en salle : ${session.theme}.`, `Avec ${instructor}.`, `Lieu : ${location}.`, `${school.name}.`].join("\n"),
    status: "CONFIRMED",
    organizer: school.name,
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RESERVATION_ID_PATTERN.test(id)) return notFound();

  // Without a student session, getLessons() redirects (to /connexion or the person's own space).
  const [lessons, sessions, tenant] = await Promise.all([getLessons(), getCodeSessions(), getTenant()]);
  const school = { name: tenant?.name ?? "Auto-école", slug: tenant?.slug ?? "auto-ecole" };
  let event: IcsEvent | null = null;
  const lesson = [...lessons.upcoming, ...lessons.history].find((l) => l.id === id);
  if (lesson) {
    event = lessonEvent(lesson, lessons.now, school);
  } else {
    // Only the sessions the student registered to (the school's other sessions are not theirs).
    const session = [...sessions.upcoming, ...sessions.history].find((s) => s.id === id && s.registered);
    if (session) event = sessionEvent(session, sessions.now, school);
  }
  if (!event) return notFound();

  return new Response(buildIcs(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rendez-vous.ics"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
