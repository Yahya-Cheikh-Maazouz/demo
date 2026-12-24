"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, CircleAlert, School, SlidersHorizontal } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, PINNED_ACTIONS } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatDuration, formatTime, formatTimeRange } from "@/lib/format";
import { parisDateTime, weekdayOf } from "@/lib/paris-time";
import { DEFAULT_START_TIME, DRAFT_DURATIONS, defaultDurationMinutes, motifNeeds, motifsLabel, motifsOf } from "@/lib/planning-motifs";
import type { AdminTopic, LessonDraft, LessonType, Planning, PlanningLesson, PlanningStudent, SavedLessons, Vehicle } from "@/lib/types";
import { saveLessonFormAction } from "./actions";
import { INITIAL_LESSON_FORM_STATE, type LessonFormState } from "./agenda-state";
import { BalancePill } from "./balance-pill";
import { AvailabilityFeedback, type IssueResolver } from "./lesson-form/availability";
import { StudentPreference } from "./lesson-form/student-preference";
import { MotifPicker } from "./lesson-form/motif-picker";
import { SeriesFields } from "./lesson-form/series-fields";
import { homonymIds, StudentCombobox, studentLabel } from "./lesson-form/student-combobox";
import { useDraftCheck } from "./lesson-form/use-draft-check";
import type { PlanningPermissions } from "./planning-permissions";

/** 36px fields from `lg`: the whole form holds in a laptop screen, without scrolling the dialog. */
const fieldStyles = cn(inputStyles, "lg:h-9");

/**
 * How the form opens. `create`: from « + Nouveau RDV » (the displayed day), a free slot of the
 * grid (`startTime`, the instructor column; null: the « En salle » column) or the student file
 * (`studentId`). No motif is chosen unless `motifs` says so (the « En salle » column: Code de la
 * route). `edit`: « Modifier le rendez-vous ». `replan`: « Replanifier » (a lesson « À
 * replanifier » goes back to « Confirmé »).
 */
export type LessonFormMode =
  | { kind: "create"; dayKey: string; startTime?: string; instructorId?: string | null; studentId?: string; motifs?: LessonType[] }
  | { kind: "edit"; lesson: PlanningLesson }
  | { kind: "replan"; lesson: PlanningLesson };

type LessonFormDialogProps = {
  open: boolean;
  onClose: () => void;
  mode: LessonFormMode;
  planning: Planning;
  /** Active students with their balance pill (getPlanningStudents). */
  students: PlanningStudent[];
  permissions: PlanningPermissions;
  /** Called once saved: the board closes the form, shows `saved.message` and goes to the lesson's period. */
  onSaved: (saved: SavedLessons) => void;
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

type Values = {
  date: string;
  motifs: LessonType[];
  adminTopic: AdminTopic;
  studentId: string;
  /** Text of the student search. */
  query: string;
  durationMinutes: number;
  /** An explicit duration wins over the motif default (30 min for an exam alone). */
  durationTouched: boolean;
  startTime: string;
  /** "": none chosen (the API then takes the student's referent). */
  instructorId: string;
  instructorTouched: boolean;
  status: "confirme" | "a_confirmer";
  /** "": the agency of the appointment (« (par défaut) »). */
  meetingPoint: string;
  /** "": the student's office. */
  office: string;
  /** "": the student's category. */
  licence: string;
  /** "auto" | "attitre" | Vehicle.id */
  vehicle: string;
  vehicleTouched: boolean;
  /** "": the student's gearbox. */
  gearbox: "" | Vehicle["gearbox"];
  repeat: boolean;
  weekdays: number[];
  weeks: number;
  financialException: boolean;
};

/** Server field error answered by each value (fieldErrors are keyed by LessonDraft's names). */
const ERROR_KEYS: Partial<Record<keyof Values, string>> = {
  date: "date",
  motifs: "motifs",
  adminTopic: "motifs",
  studentId: "studentId",
  query: "studentId",
  durationMinutes: "durationMinutes",
  startTime: "startTime",
  instructorId: "instructorId",
  meetingPoint: "meetingPoint",
  office: "office",
  licence: "licence",
  vehicle: "vehicle",
  gearbox: "vehicle",
  repeat: "series",
  weekdays: "series",
  weeks: "series",
};

const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const toMinutes = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};
/** 1 = Monday … 7 = Sunday. */
const isoWeekday = (day: string) => ((weekdayOf(day) + 6) % 7) + 1;
const noonOf = (day: string) => parisDateTime(day, 12).toISOString();

/** The agency place of an office (« Agence République »), the default meeting place. */
function agencyPlace(planning: Planning, office: string) {
  return planning.places.find((p) => p.kind === "agence" && p.office === office) ?? planning.places.find((p) => p.kind === "agence") ?? null;
}

function initialValues(mode: LessonFormMode, planning: Planning, students: PlanningStudent[]): Values {
  const base = {
    adminTopic: "reglement" as AdminTopic,
    instructorTouched: false,
    vehicleTouched: false,
    repeat: false,
    weekdays: [],
    weeks: 4,
    financialException: false,
  };
  if (mode.kind === "create") {
    const student = mode.studentId ? students.find((s) => s.id === mode.studentId) : undefined;
    const column = mode.instructorId && planning.instructors.some((i) => i.id === mode.instructorId) ? mode.instructorId : "";
    const startTime = mode.startTime && TIME.test(mode.startTime) && toMinutes(mode.startTime) % 15 === 0 ? mode.startTime : DEFAULT_START_TIME;
    // The person picks the motifs (V05: Conduite + Code de la route in one appointment), from an
    // empty picker like the prototype's. A free slot of the « En salle » column (null instructor)
    // is a code session in the classroom.
    const motifs: LessonType[] = mode.motifs ? [...mode.motifs] : mode.instructorId === null ? ["code"] : [];
    return {
      ...base,
      date: mode.dayKey,
      motifs,
      studentId: student?.id ?? "",
      query: student ? studentLabel(student) : "",
      durationMinutes: defaultDurationMinutes(motifs),
      durationTouched: false,
      startTime,
      // The student's referent first (R03), else the clicked column or the instructor filter.
      instructorId: student?.referentInstructorId ?? column,
      status: "confirme",
      meetingPoint: "",
      office: "",
      licence: "",
      vehicle: "auto",
      gearbox: "",
    };
  }
  const lesson = mode.lesson;
  const office = lesson.office ?? "";
  const defaultPlace = agencyPlace(planning, office || lesson.student.office || planning.offices[0] || "");
  return {
    ...base,
    date: dayKey(lesson.start),
    motifs: motifsOf(lesson),
    adminTopic: lesson.adminTopic ?? "reglement",
    studentId: lesson.studentId,
    query: `${lesson.student.firstName} ${lesson.student.lastName}`,
    // Editing keeps the saved duration first.
    durationMinutes: Math.round(lesson.durationHours * 60),
    durationTouched: true,
    startTime: formatTime(lesson.start),
    // The lesson's actual instructor, even when it differs from the referent (R03).
    instructorId: lesson.instructor?.id ?? "",
    status: lesson.status === "a_confirmer" ? "a_confirmer" : "confirme",
    meetingPoint: defaultPlace && lesson.meetingPoint === defaultPlace.label ? "" : lesson.meetingPoint,
    office,
    licence: lesson.licence ?? "",
    vehicle: lesson.vehicle?.id ?? "auto",
    gearbox: lesson.vehicle?.gearbox ?? "",
  };
}

const GEARBOX_LABELS: Record<Vehicle["gearbox"], string> = { manuelle: "Manuelle", automatique: "Automatique" };

/**
 * « Nouveau RDV » / « Modifier le rendez-vous » / « Replanifier » (P5, R01–R07): one dialog, fields
 * in a stable order, availability re-checked live (debounced) through checkLessonDraftAction even
 * before a student is chosen, « Enregistrer » disabled while a blocking finding remains. Fields
 * are controlled and kept on a server refusal (another session took the slot meanwhile).
 */
export function LessonFormDialog({ open, onClose, mode, planning, students, permissions, onSaved }: LessonFormDialogProps) {
  const editing = mode.kind === "create" ? null : mode.lesson;
  const [values, setValues] = useState<Values>(() => initialValues(mode, planning, students));
  const [motifsOpen, setMotifsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** Field (Values key) → attempt of the last change: a server field error hides once its field changed. */
  const [edited, setEdited] = useState<Partial<Record<string, number>>>({});

  // The action reports success straight to the board (the form may unmount right after).
  const [state, formAction] = useActionState(async (previous: LessonFormState, formData: FormData) => {
    const next = await saveLessonFormAction(previous, formData);
    if (next.status === "success" && next.saved) onSaved(next.saved);
    return next;
  }, INITIAL_LESSON_FORM_STATE);
  const attempt = state.attempt ?? 0;

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const motifToggleRef = useRef<HTMLButtonElement>(null);
  const studentRef = useRef<HTMLInputElement>(null);
  const startTimeRef = useRef<HTMLSelectElement>(null);
  const instructorRef = useRef<HTMLSelectElement>(null);
  const vehicleRef = useRef<HTMLSelectElement>(null);
  const exceptionRef = useRef<HTMLInputElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const ids = { date: useId(), balance: useId(), availability: useId(), options: useId() };

  function update(patch: Partial<Values>) {
    setValues((current) => ({ ...current, ...patch }));
    setEdited((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as Array<keyof Values>) {
        const errorKey = ERROR_KEYS[key];
        if (errorKey) next[errorKey] = attempt;
      }
      return next;
    });
  }
  const fieldError = (key: string) => (edited[key] === attempt && state.status === "error" ? undefined : state.fieldErrors?.[key]);
  // The refusal message hides once something was changed after it.
  const serverErrorShown = state.status === "error" && !Object.values(ERROR_KEYS).some((key) => key && edited[key] === attempt);

  // ---------------------------------------------------------------------------
  // Derived values

  const v = values;
  const student = students.find((s) => s.id === v.studentId) ?? null;
  const homonyms = homonymIds(students);
  const needs = motifNeeds(v.motifs);
  const codeAlone = v.motifs.length > 0 && !needs.instructor;
  const referentId = student?.referentInstructorId ?? null;
  const selectedInstructor = planning.instructors.find((i) => i.id === v.instructorId) ?? null;
  const studentOffice = student?.office ?? editing?.student.office ?? "";
  const effectiveOffice = v.office || studentOffice || planning.offices[0] || "";
  const defaultPlace = agencyPlace(planning, effectiveOffice);
  const otherPlaces = planning.places.filter((p) => p.label !== defaultPlace?.label);
  const legacyPlace = v.meetingPoint && !planning.places.some((p) => p.label === v.meetingPoint) ? v.meetingPoint : null;
  const durations = (planning.settings.durations.length > 0 ? planning.settings.durations : [...DRAFT_DURATIONS]).slice();
  if (!durations.includes(v.durationMinutes)) durations.push(v.durationMinutes);
  durations.sort((a, b) => a - b);
  const step = planning.settings.stepMinutes > 0 ? planning.settings.stepMinutes : 15;
  const firstStart = Math.min(planning.settings.dayStartMinutes, 7 * 60);
  const lastStart = Math.max(planning.settings.dayEndMinutes, 21 * 60) - step;
  const times: string[] = [];
  for (let m = firstStart - (firstStart % step); m <= lastStart; m += step) times.push(toTime(m));
  if (TIME.test(v.startTime) && !times.includes(v.startTime)) times.push(v.startTime);
  times.sort();
  const dateValid = DAY_KEY.test(v.date);

  const draft: LessonDraft = {
    studentId: editing ? editing.studentId : v.studentId || null,
    motifs: v.motifs,
    adminTopic: v.motifs.includes("administration") ? v.adminTopic : null,
    date: v.date,
    startTime: v.startTime,
    durationMinutes: v.durationMinutes,
    status: v.status,
    instructorId: needs.instructor ? v.instructorId || null : null,
    vehicle: needs.vehicle ? v.vehicle : null,
    meetingPoint: v.meetingPoint,
    office: v.office,
    licence: needs.vehicle ? v.licence : "",
    gearbox: needs.vehicle && v.gearbox ? v.gearbox : null,
    series: !editing && v.repeat ? { weekdays: [...v.weekdays].sort(), weeks: v.weeks } : null,
    financialException: permissions.canException && v.financialException,
  };
  const incomplete =
    v.motifs.length === 0
      ? "Choisissez au moins un motif pour vérifier les disponibilités."
      : !dateValid
        ? "Indiquez la date pour vérifier les disponibilités."
        : !TIME.test(v.startTime)
          ? "Indiquez l'heure de début pour vérifier les disponibilités."
          : null;
  // « Encaisser » opens another tab: back here the form is untouched, and the balance is checked again.
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    if (!open) return;
    const recheck = () => document.visibilityState === "visible" && setReturns((n) => n + 1);
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, [open]);
  const { result, checking } = useDraftCheck(open && !incomplete ? draft : null, editing?.id, attempt + returns);
  const check = result?.status === "success" ? result.check : null;
  const blocking = Boolean(check?.blocking);
  const financialAlert = Boolean(check?.financialAlert);
  const canException = permissions.canException && Boolean(check?.exceptionAllowed);
  const showException = canException && financialAlert;
  const financialBlockedWithoutRight = !canException && Boolean(check?.issues.some((i) => i.kind === "financiere" && i.blocking));
  const balance = (!checking ? check?.balance : null) ?? student?.balance ?? editing?.student.balance ?? null;
  // What the API takes when « Boîte » is left on its default: B78 means an automatic gearbox, else the student's.
  const effectiveLicence = v.licence || student?.licence || editing?.licence || "B";
  const defaultGearboxLabel =
    effectiveLicence === "B78"
      ? "Automatique (permis B78)"
      : student
        ? `${GEARBOX_LABELS[student.gearbox]} (celle de l'élève)`
        : "Celle de l'élève";
  const resolvedVehicle = check && !checking ? planning.vehicles.find((x) => x.id === check.resolved.vehicleId) : undefined;
  const occurrences = !editing && v.repeat && check && !checking ? check.occurrences : null;

  /** Width of the start and duration fields: on the row of the date, and of the status when there is one. */
  const when = cn("sm:col-span-3", !editing && "lg:col-span-2");
  const showAgency = planning.offices.length > 1;
  const showOptions = showAgency || needs.vehicle;
  const submitLabel = mode.kind === "create" ? "Enregistrer le RDV" : mode.kind === "edit" ? "Enregistrer les modifications" : "Replanifier";
  // A newer check is running: the last answer is for another draft, so it cannot clear the save (F-3).
  const saveDisabled = blocking || checking;

  // ---------------------------------------------------------------------------
  // Handlers

  /**
   * A motif that needs an instructor appears (e.g. Conduite added to a code session « En Salle »):
   * the empty Moniteur field takes the student's referent, as when the student is chosen (R03), so
   * the form shows the instructor that will be saved.
   */
  function instructorFor(motifs: LessonType[]): Partial<Values> {
    return motifNeeds(motifs).instructor && !v.instructorId && !v.instructorTouched && referentId ? { instructorId: referentId } : {};
  }

  function toggleMotif(motif: LessonType) {
    const motifs = v.motifs.includes(motif) ? v.motifs.filter((m) => m !== motif) : [...v.motifs, motif];
    update({ motifs, ...instructorFor(motifs), ...(v.durationTouched || motifs.length === 0 ? {} : { durationMinutes: defaultDurationMinutes(motifs) }) });
    setMotifsOpen(false);
    motifToggleRef.current?.focus();
  }

  function toggleDesk(topic: AdminTopic) {
    const has = v.motifs.includes("administration");
    if (has && v.adminTopic === topic) {
      toggleMotif("administration");
      return;
    }
    const motifs: LessonType[] = has ? v.motifs : [...v.motifs, "administration"];
    update({ motifs, adminTopic: topic, ...instructorFor(motifs), ...(v.durationTouched ? {} : { durationMinutes: defaultDurationMinutes(motifs) }) });
    setMotifsOpen(false);
    motifToggleRef.current?.focus();
  }

  function selectStudent(next: PlanningStudent) {
    update({
      studentId: next.id,
      query: studentLabel(next),
      // The referent instructor is proposed unless someone was chosen by hand (R03).
      instructorId: v.instructorTouched ? v.instructorId : (next.referentInstructorId ?? v.instructorId),
      financialException: false,
    });
  }

  function changeQuery(query: string) {
    const keep = student && query === studentLabel(student);
    update({ query, studentId: keep ? v.studentId : "", ...(keep ? {} : { financialException: false }) });
  }

  function changeInstructor(id: string) {
    // Editing: a new instructor takes his own vehicle (or a free one) unless one was chosen.
    const vehicle = editing && !v.vehicleTouched && id !== (editing.instructor?.id ?? "") ? "auto" : v.vehicle;
    update({ instructorId: id, instructorTouched: true, vehicle });
  }

  function toggleRepeat(repeat: boolean) {
    update({ repeat, weekdays: repeat && v.weekdays.length === 0 && dateValid ? [isoWeekday(v.date)] : v.weekdays });
  }

  const resolve: IssueResolver = (resolution) => {
    switch (resolution) {
      case "exception":
        if (!showException) return;
        update({ financialException: true });
        exceptionRef.current?.focus();
        return;
      case "moniteur":
        instructorRef.current?.focus();
        return;
      case "vehicule":
        flushSync(() => setOptionsOpen(true));
        vehicleRef.current?.focus();
        return;
      case "horaire":
        startTimeRef.current?.focus();
        return;
      case "encaisser":
        return;
    }
  };

  // ---------------------------------------------------------------------------
  // Texts

  let description: string | undefined;
  if (editing) {
    const who = `${editing.student.firstName} ${editing.student.lastName} · ${motifsLabel(editing)}`;
    const current = `actuellement le ${formatDateLong(editing.start).toLowerCase()} à ${formatTime(editing.start)}`;
    description =
      mode.kind === "replan" && editing.replan
        ? `${who}. Horaire initial : ${formatDateLong(editing.replan.previousStart).toLowerCase()}, ${formatTimeRange(editing.replan.previousStart, editing.replan.previousEnd)} (${editing.replan.reason}). Choisissez un nouveau créneau ou une autre ressource : le rendez-vous repassera « Confirmé ».`
        : mode.kind === "replan"
          ? `${who}, ${current}. Choisissez un nouveau créneau ou une autre ressource.`
          : `${who}, ${current}.`;
  }

  const hiddenFieldErrors = (["office", "licence", "vehicle"] as const)
    .filter((key) => !optionsOpen || (key === "office" ? !showAgency : !needs.vehicle))
    .map((key) => fieldError(key))
    .filter((message): message is string => Boolean(message));

  const serverTitle =
    state.code === "invalide"
      ? "Vérifiez les champs signalés."
      : state.issues && state.issues.length > 0
        ? "Le rendez-vous n'a pas été enregistré."
        : (state.message ?? "Le rendez-vous n'a pas été enregistré.");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode.kind === "create" ? "Nouveau RDV" : mode.kind === "edit" ? "Modifier le rendez-vous" : "Replanifier le rendez-vous"}
      description={description}
      pinned
      className="sm:max-w-4xl!"
    >
      {/* React resets a form's DOM after each action: remounting it puts the controlled values back. */}
      <form key={attempt} ref={formRef} action={formAction} noValidate className="space-y-3">
        <input type="hidden" name="draft" value={JSON.stringify({ ...draft, financialException: draft.financialException && financialAlert })} />
        <input type="hidden" name="lessonId" value={editing?.id ?? ""} />
        <input type="hidden" name="mode" value={mode.kind} />

        <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
          {/* 1. Date, right under the title. */}
          <div className={cn("space-y-1.5 sm:col-span-6 staff:lg:space-y-1", !editing && "lg:col-span-4")}>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={ids.date} className="text-sm font-semibold text-ink">
                Date
                <span className="text-danger" aria-hidden>
                  {" "}
                  *
                </span>
              </label>
              {dateValid && (
                <span id={`${ids.date}-long`} className="text-sm text-ink-muted">
                  {formatDateLong(noonOf(v.date))}
                </span>
              )}
            </div>
            <input
              id={ids.date}
              type="date"
              required
              // First field: the dialog gives it the focus on opening.
              data-autofocus
              value={v.date}
              aria-invalid={fieldError("date") ? true : undefined}
              aria-describedby={fieldError("date") ? `${ids.date}-error` : `${ids.date}-long`}
              onChange={(event) => update({ date: event.target.value })}
              className={cn(fieldStyles, "tabular-nums")}
            />
            {fieldError("date") && (
              <p id={`${ids.date}-error`} className="flex items-start gap-1.5 text-sm font-medium text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {fieldError("date")}
              </p>
            )}
          </div>

          {/* 2–3. Start and duration. */}
          <Field label="Heure de début" required className={when} error={fieldError("startTime")}>
            {({ id, describedBy, invalid, required }) => (
              <select
                ref={startTimeRef}
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                aria-required={required || undefined}
                className={cn(fieldStyles, "tabular-nums")}
                value={v.startTime}
                onChange={(event) => update({ startTime: event.target.value })}
              >
                {times.map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Durée" className={when} error={fieldError("durationMinutes")}>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={fieldStyles}
                value={v.durationMinutes}
                onChange={(event) => update({ durationMinutes: Number(event.target.value), durationTouched: true })}
              >
                {durations.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {formatDuration(minutes / 60)}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {/* Status (V-2): creation only. */}
          {!editing && (
            <fieldset className="sm:col-span-12 lg:col-span-4">
              <legend className="text-sm font-semibold text-ink">Statut</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "confirme", label: "Confirmé" },
                    { value: "a_confirmer", label: "À confirmer" },
                  ] as const
                ).map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-sm font-semibold text-ink transition-colors lg:min-h-9",
                      v.status === option.value ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                    )}
                  >
                    <input
                      type="radio"
                      name="statut-rdv"
                      value={option.value}
                      checked={v.status === option.value}
                      onChange={() => update({ status: option.value })}
                      className="size-4 shrink-0 accent-brand"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="sm:col-span-6">
            {/* 2. Motifs. */}
            <MotifPicker
              motifs={v.motifs}
              adminTopic={v.adminTopic}
              open={motifsOpen}
              onOpenChange={setMotifsOpen}
              onToggleMotif={toggleMotif}
              onToggleDesk={toggleDesk}
              toggleRef={motifToggleRef}
              // « Choisissez au moins un motif. » comes back from « Enregistrer » (none is preselected).
              error={fieldError("motifs")}
            />
          </div>

          <div className="sm:col-span-6">
            {/* 3. Student and balance pill (R02). */}
            {editing ? (
              <div>
                <p className="text-sm font-semibold text-ink">Élève</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-base font-bold text-ink">{v.query}</span>
                  {balance && <BalancePill pill={balance} showDetail />}
                </div>
                <p className="mt-1 text-sm text-ink-subtle">L&apos;élève d&apos;un rendez-vous ne change pas : annulez-le puis créez-en un autre.</p>
              </div>
            ) : (
              <Field
                label="Élève"
                required
                error={fieldError("studentId")}
                labelAside={student && balance && <BalancePill id={ids.balance} pill={balance} showDetail className="items-end" />}
                hint={student && homonyms.has(student.id) ? `${student.disambiguation}.` : undefined}
              >
                {({ id, describedBy, invalid }) => (
                  // The combobox sets aria-required itself.
                  <StudentCombobox
                    id={id}
                    describedBy={[describedBy, student && balance ? ids.balance : null].filter(Boolean).join(" ") || undefined}
                    invalid={invalid}
                    students={students}
                    homonyms={homonyms}
                    selectedId={v.studentId}
                    query={v.query}
                    onQueryChange={changeQuery}
                    onSelect={selectStudent}
                    inputRef={studentRef}
                  />
                )}
              </Field>
            )}
          </div>

          <div className="sm:col-span-6">
            {/* 6. Instructor, or « En salle » for code alone (F-2). */}
            {codeAlone ? (
              <div>
                <p className="text-sm font-semibold text-ink">Type de séance</p>
                <p className="mt-1.5 flex h-11 items-center gap-2 rounded-xl border border-line bg-subtle px-3.5 lg:h-9 text-base font-semibold text-ink">
                  <School className="size-4 text-ink-subtle" aria-hidden />
                  En salle
                </p>
                <p className="mt-1.5 text-sm text-ink-subtle">Code de la route seul : ni moniteur ni véhicule, seul le créneau de l&apos;élève est réservé.</p>
              </div>
            ) : (
              <Field label="Moniteur" required error={fieldError("instructorId")}>
                {({ id, describedBy, invalid, required }) => (
                  <select
                    ref={instructorRef}
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    aria-required={required || undefined}
                    className={fieldStyles}
                    value={v.instructorId}
                    onChange={(event) => changeInstructor(event.target.value)}
                  >
                    <option value="" disabled>
                      Choisir un moniteur
                    </option>
                    {planning.instructors.map((instructor) => (
                      <option key={instructor.id} value={instructor.id}>
                        {instructor.firstName} {instructor.lastName}
                        {instructor.id === referentId ? " · moniteur attitré" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </div>

          <div className="sm:col-span-6">
            {/* 7. Meeting place (R07). */}
            <Field
              label="Lieu de rendez-vous"
              error={fieldError("meetingPoint")}
              // A phone cuts the text of the closed list.
              hint={<span className="sm:hidden">{v.meetingPoint || defaultPlace?.label}</span>}
            >
              {({ id, describedBy, invalid }) => (
                <select
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cn(fieldStyles, "truncate")}
                  value={v.meetingPoint}
                  onChange={(event) => update({ meetingPoint: event.target.value })}
                >
                  <option value="">{defaultPlace ? `${defaultPlace.label} (par défaut)` : "Agence de l'élève (par défaut)"}</option>
                  {legacyPlace && <option value={legacyPlace}>{legacyPlace} (lieu actuel)</option>}
                  {otherPlaces.some((p) => p.kind === "agence") && (
                    <optgroup label="Autres agences">
                      {otherPlaces
                        .filter((p) => p.kind === "agence")
                        .map((place) => (
                          <option key={place.id} value={place.label}>
                            {place.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {otherPlaces.some((p) => p.kind === "lieu") && (
                    <optgroup label="Lieux enregistrés">
                      {otherPlaces
                        .filter((p) => p.kind === "lieu")
                        .map((place) => (
                          <option key={place.id} value={place.label}>
                            {place.label}
                            {place.office && place.office !== effectiveOffice ? ` (${place.office})` : ""}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              )}
            </Field>
          </div>

          {/* 9. Weekly series (R06, F-4): creation only. */}
          {!editing && (
            <div className="sm:col-span-12">
              <SeriesFields
                repeat={v.repeat}
                weekdays={v.weekdays}
                weeks={v.weeks}
                onRepeatChange={toggleRepeat}
                onToggleWeekday={(day) => update({ weekdays: v.weekdays.includes(day) ? v.weekdays.filter((d) => d !== day) : [...v.weekdays, day] })}
                onWeeksChange={(weeks) => update({ weeks })}
                occurrences={occurrences}
                error={fieldError("series") ?? (v.repeat && v.weekdays.length === 0 ? "Choisissez au moins un jour." : undefined)}
              />
            </div>
          )}
        </div>

        {/* 8. « Options du rendez-vous »: only the fields the motifs need. */}
        {showOptions && (
          <div className="rounded-2xl border border-line">
            <button
              type="button"
              aria-expanded={optionsOpen}
              aria-controls={ids.options}
              onClick={() => setOptionsOpen((o) => !o)}
              className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left lg:min-h-9 hover:bg-subtle"
            >
              <SlidersHorizontal className="size-4 shrink-0 text-ink-subtle" aria-hidden />
              <span className="min-w-0 flex-1 lg:flex lg:items-baseline lg:gap-2">
                <span className="block text-sm font-semibold text-ink lg:shrink-0">Options du rendez-vous</span>
                <span className="block truncate text-xs text-ink-muted">
                  {[
                    showAgency ? effectiveOffice || null : null,
                    needs.vehicle ? `Permis ${v.licence || student?.licence || "B"}` : null,
                    needs.vehicle
                      ? v.vehicle === "auto"
                        ? resolvedVehicle
                          ? `Véhicule : ${resolvedVehicle.label}`
                          : "Véhicule libre compatible"
                        : v.vehicle === "attitre"
                          ? "Véhicule attitré"
                          : (planning.vehicles.find((x) => x.id === v.vehicle)?.label ?? null)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <ChevronDown className={cn("size-5 shrink-0 text-ink-subtle transition-transform", optionsOpen && "rotate-180")} aria-hidden />
            </button>
            <div id={ids.options} hidden={!optionsOpen} className="border-t border-line p-3">
              <div className="grid gap-3 sm:grid-cols-2">
              {showAgency && (
                <Field label="Agence" error={fieldError("office")}>
                  {({ id, describedBy, invalid }) => (
                    <select
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      className={fieldStyles}
                      value={v.office}
                      onChange={(event) => update({ office: event.target.value })}
                    >
                      <option value="">{studentOffice ? `${studentOffice} (agence de l'élève)` : "Agence de l'élève"}</option>
                      {planning.offices.map((office) => (
                        <option key={office} value={office}>
                          {office}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {needs.vehicle && (
                <>
                    <Field label="Catégorie de permis" error={fieldError("licence")}>
                      {({ id, describedBy, invalid }) => (
                        <select
                          id={id}
                          aria-describedby={describedBy}
                          aria-invalid={invalid || undefined}
                          className={fieldStyles}
                          value={v.licence}
                          // A new category takes its own gearbox (B78: automatic) unless « Boîte » is chosen again.
                          onChange={(event) => update({ licence: event.target.value, gearbox: "" })}
                        >
                          <option value="">{student ? `${student.licence} (celle de l'élève)` : "Celle de l'élève"}</option>
                          {planning.settings.licenceCategories.map((category) => (
                            <option key={category} value={category}>
                              {category}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field label="Boîte">
                      {({ id, describedBy }) => (
                        <select
                          id={id}
                          aria-describedby={describedBy}
                          className={fieldStyles}
                          value={v.gearbox}
                          onChange={(event) => update({ gearbox: event.target.value as Values["gearbox"], vehicleTouched: true })}
                        >
                          <option value="">{defaultGearboxLabel}</option>
                          <option value="manuelle">Manuelle</option>
                          <option value="automatique">Automatique</option>
                        </select>
                      )}
                    </Field>
                  <Field
                    label="Véhicule"
                    error={fieldError("vehicle")}
                    hint={
                      resolvedVehicle && (v.vehicle === "auto" || v.vehicle === "attitre")
                        ? `Véhicule retenu : ${resolvedVehicle.label} (${resolvedVehicle.plate}).`
                        : "Le véhicule attitré du moniteur est pris s'il est libre et compatible."
                    }
                  >
                    {({ id, describedBy, invalid }) => (
                      <select
                        ref={vehicleRef}
                        id={id}
                        aria-describedby={describedBy}
                        aria-invalid={invalid || undefined}
                        className={fieldStyles}
                        value={v.vehicle}
                        onChange={(event) => update({ vehicle: event.target.value, vehicleTouched: true })}
                      >
                        <option value="auto">Premier véhicule libre et compatible</option>
                        {(selectedInstructor?.vehicleId || v.vehicle === "attitre") && (
                          <option value="attitre">
                            Véhicule attitré du moniteur
                            {selectedInstructor?.vehicleId
                              ? ` (${planning.vehicles.find((x) => x.id === selectedInstructor.vehicleId)?.label ?? ""})`
                              : ""}
                          </option>
                        )}
                        {planning.vehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {vehicle.label} · {vehicle.plate} · {vehicle.category} · {vehicle.gearbox}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </>
              )}
              </div>
            </div>
          </div>
        )}

        {/* 10. Financial exception (V-1): only when the alert blocks a driving motif, and by right. */}
        {showException && (
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-3.5">
            <input
              ref={exceptionRef}
              type="checkbox"
              checked={v.financialException}
              onChange={(event) => update({ financialException: event.target.checked })}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span className="text-sm">
              <span className="block font-semibold text-ink">Autoriser la réservation malgré une alerte financière.</span>
              <span className="block text-ink-muted">L&apos;exception est enregistrée à votre nom sur le rendez-vous.</span>
            </span>
          </label>
        )}

        {serverErrorShown && (
          <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert tone="danger" role="alert" title={serverTitle}>
              {state.code !== "invalide" && state.issues && state.issues.length > 0 && <p>{state.message}</p>}
              {state.issues && state.issues.length > 0 && (
                <p className="mt-1">Vos choix sont conservés : ajustez l&apos;horaire ou la ressource, puis enregistrez à nouveau.</p>
              )}
              {hiddenFieldErrors.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {hiddenFieldErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </Alert>
          </div>
        )}

        {/* 11. Availability, right above the buttons (R05). */}
        <div id={ids.availability}>
          <AvailabilityFeedback
            result={result}
            checking={checking}
            incomplete={incomplete}
            studentId={editing ? editing.studentId : v.studentId || null}
            canException={canException}
            canCollect={permissions.canCollect}
            onResolve={resolve}
          />
          {check && !checking && <StudentPreference occurrences={check.occurrences} />}
          {financialBlockedWithoutRight && (
            <p className="mt-1.5 text-sm text-ink-muted">
              {permissions.canException
                ? "Aucune exception possible : le déblocage manuel est désactivé dans Réglages, rubrique Réservations."
                : "Seule une personne autorisée à accorder une exception financière peut réserver ce créneau de conduite."}
            </p>
          )}
        </div>

        {/* 12. Buttons. */}
        <div className={PINNED_ACTIONS}>
          {blocking && !checking && (
            <button
              type="button"
              onClick={() => document.getElementById(ids.availability)?.scrollIntoView({ block: "center" })}
              className="mr-auto inline-flex min-h-9 items-center gap-1.5 text-left text-[13px] font-semibold text-danger underline-offset-2 hover:underline max-sm:w-full"
            >
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              Enregistrement bloqué : voir pourquoi
            </button>
          )}
          <Button variant="secondary" className="lg:h-9" onClick={onClose}>
            Annuler
          </Button>
          <SubmitButton className="lg:h-9" disabled={saveDisabled} aria-describedby={saveDisabled ? ids.availability : undefined} pendingLabel="Enregistrement…">
            {submitLabel}
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
