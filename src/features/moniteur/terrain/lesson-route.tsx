// Server part of the Terrain lesson sheet (M11): what the server knows of the lesson and its
// student, in the shapes of the tablet's local copy (FieldLesson / FieldStudent), used until the
// copy holds them and for a lesson outside its window; the starting evaluation (tab 3, read online);
// and the online-only slots: the answer to a student's request, the AFFI card of an AAC / CS
// student, the émargement of a lesson outside the window. 404 (not-found) when the lesson is not the
// instructor's. Render inside <Suspense> (session and data).

import { notFound } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ReadOnlyGate } from "@/features/abonnement/read-only-gate";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { AbsentButton } from "@/features/moniteur/absent-button";
import { AffiCard } from "@/features/moniteur/affi-card";
import { RequestReview } from "@/features/moniteur/request-review";
import { SignatureSheet } from "@/features/moniteur/signature-sheet";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { getInstructorEvaluation } from "@/lib/api/evaluation";
import { getAssignedStudent, getInstructorLesson, getInstructorTraining, getInstructorUser, getLessonPreparation } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { dayKey, formatDateLong, formatTime, formatTimeRange } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import type { AssignedStudentDetail, FieldLesson, FieldStudent, InstructorLessonDetail, LessonPreparationDetail } from "@/lib/types";
import { LessonSheet } from "./lesson-sheet";
import type { TerrainLessonServerData } from "./types";

const ID_PATTERN = /^[\w:.-]{1,160}$/;
/** The tablet's window (instructor-sync): the day before and the 7 next days. */
const WINDOW = { before: 1, after: 7 } as const;

const READ_ONLY_TEXT = "L'espace de l'auto-école est en lecture seule : rien ne peut être enregistré pour le moment. Voyez avec l'accueil.";

/** The lesson as the tablet's copy would hold it (`version` "": only the local copy closes or cancels). */
function fieldLessonOf(detail: InstructorLessonDetail, preparation: LessonPreparationDetail | null, student: AssignedStudentDetail | null): FieldLesson {
  const { lesson, now, signature } = detail;
  const lastNote = student?.observations.find((o) => o.text && o.date < lesson.start) ?? null;
  return {
    ...lesson,
    version: "",
    fieldStatus:
      lesson.status === "annule"
        ? "annulee"
        : lesson.status === "effectue"
          ? "cloturee"
          : lesson.status === "a_confirmer"
            ? "a_confirmer"
            : lesson.status === "a_replanifier"
              ? "a_replanifier"
              : lesson.start <= now
                ? "en_cours"
                : "a_venir",
    kindLabel: preparation?.lesson.kindLabel ?? LESSON_TYPE_META[lesson.type].label,
    filiere: student?.filiere ?? preparation?.lesson.student.filiere ?? "B",
    goal: lesson.objective ? { text: lesson.objective, source: "preparation" } : lastNote ? { text: lastNote.text, source: "derniere_seance" } : null,
    prepNotes: preparation?.preparation.notes ?? "",
    plannedInstructor: null,
    readyForTabletAt: preparation?.preparation.readyForTabletAt ?? null,
    checkedInAt: null,
    proof: signature
      ? {
          signedAtLocal: signature.signedAt,
          receivedAt: signature.signedAt,
          durationHours: lesson.durationHours,
          signer: "eleve",
          signerName: `${lesson.student.firstName} ${lesson.student.lastName}`,
          fingerprint: "",
          source: "emargement",
        }
      : null,
    locked: false,
  };
}

/** One of the instructor's active students, as the tablet's copy would hold them. */
function fieldStudentOf(s: AssignedStudentDetail): FieldStudent {
  return {
    id: s.id,
    fileReference: null,
    firstName: s.firstName,
    lastName: s.lastName,
    filiere: s.filiere,
    licence: s.licence,
    isMinor: s.isMinor,
    phone: s.phone,
    guardianContact: s.guardianContact,
    neph: s.neph,
    hours: s.hours,
    balance: s.balance,
    fileIncomplete: s.fileIncomplete,
    remc: s.remcGrid,
    schemas: s.schemas,
    observations: s.observations.slice(0, 10),
    mockExams: s.mockExams.slice(0, 3),
    evaluationStatus: s.evaluationStatus,
    affi: s.affi,
    signers: s.isMinor && s.guardianContact ? ["eleve", "representant_legal"] : ["eleve"],
    legalGuardianName: s.isMinor ? (s.guardianContact?.name ?? null) : null,
  };
}

export async function TerrainLessonRoute({ id }: { id: Promise<string> }) {
  const lessonId = await id;
  const detail = ID_PATTERN.test(lessonId) ? await getInstructorLesson(lessonId) : null;
  if (!detail) notFound();
  const { lesson, now } = detail;
  const [user, readOnly, training, evaluation, assigned, preparation] = await Promise.all([
    getInstructorUser(),
    isReadOnly(),
    getInstructorTraining(lessonId),
    getInstructorEvaluation(lessonId),
    getAssignedStudent(lesson.student.id),
    getLessonPreparation(lessonId),
  ]);

  const today = dayKey(now);
  const day = dayKey(lesson.start);
  const outsideWindow = day < addDays(today, -WINDOW.before) || day > addDays(today, WINDOW.after);
  const server: TerrainLessonServerData = {
    now,
    lesson: fieldLessonOf(detail, preparation, assigned),
    student: assigned ? fieldStudentOf(assigned) : null,
    evaluation,
    instructor: { id: user.id, firstName: user.firstName, lastName: user.lastName, teachingAuthorization: null, authorizationValidUntil: null },
    readOnly,
    outsideWindow,
  };

  const name = `${lesson.student.firstName} ${lesson.student.lastName}`;
  const summary = `${LESSON_TYPE_META[lesson.type].label} · ${formatDateLong(lesson.start).toLowerCase()}, ${formatTimeRange(lesson.start, lesson.end)}`;

  // A student's request: confirm or refuse (online).
  const request =
    lesson.status !== "a_confirmer" ? null : lesson.start <= now ? (
      <Alert tone="warning" icon={CircleAlert}>
        L&apos;heure de cette demande est passée sans réponse : voyez avec l&apos;accueil.
      </Alert>
    ) : (
      <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
        <RequestReview lessonId={lesson.id} studentName={name} summary={summary} />
      </ReadOnlyGate>
    );

  // A lesson outside the tablet's window still to close: the émargement (online), as before.
  const open = lesson.status === "confirme" || lesson.status === "attente_paiement";
  const legacy = !outsideWindow || !open ? null : lesson.start <= now ? (
    <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
      <div className="grid gap-2 sm:grid-cols-2">
        <SignatureSheet lessonId={lesson.id} studentName={name} summary={summary} />
        <AbsentButton lessonId={lesson.id} studentName={name} summary={summary} />
      </div>
    </ReadOnlyGate>
  ) : (
    <p className="text-sm text-ink-muted">L&apos;émargement s&apos;ouvre au début de la leçon, à {formatTime(lesson.start)}.</p>
  );

  // Keyed by lesson: the drafts kept on the device (comment, schema, signatures) belong to one lesson.
  return (
    <LessonSheet
      key={lesson.id}
      server={server}
      request={request}
      affi={training ? <AffiCard training={training} lessonStatus={lesson.status} /> : null}
      legacy={legacy}
    />
  );
}
