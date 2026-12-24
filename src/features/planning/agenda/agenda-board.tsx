"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ArrowLeftRight, BookOpen, CalendarRange, Printer, Search, SearchX, TriangleAlert, Users, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonStyles } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatTime, formatWeekdayShort, initials } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import type {
  Planning,
  PlanningAlert,
  PlanningInstructor,
  PlanningLesson,
  PlanningStudent,
  LessonDraft,
  PlanningUnavailability,
  SavedLessons,
  UnavailabilityRule,
} from "@/lib/types";
import { rdvPermisHref } from "../rdvpermis/href";
import { instructorAvatarTone, UnavailabilityConflictContext } from "./lesson-card";
import { TransferDialog } from "../transfer/transfer-dialog";
import { UnavailabilityDialog } from "../unavailability/unavailability-dialog";
import { UnavailabilityRuleDialog } from "../unavailability/unavailability-rule-dialog";
import { findStudentLessonAction, moveLessonAction, resizeLessonAction } from "./actions";
import { AgendaList } from "./agenda-list";
import {
  agendaDays,
  agendaHref,
  ALL_INSTRUCTORS,
  noonOf,
  parseLessonRef,
  parseMotif,
  periodDays,
  periodLabel,
  type AgendaQuery,
  type AgendaTab,
  type LegendCategory,
} from "./agenda-range";
import { AgendaTabs } from "./agenda-tabs";
import { AlertsPanel } from "./alerts-panel";
import { PlanningIndicators } from "./indicators";
import { Legend } from "./legend";
import { LessonFormDialog, type LessonFormMode } from "./lesson-form";
import { LessonPanel } from "./lesson-panel";
import { CATEGORY_STYLE, isCancelled, lessonMatches } from "./motif-meta";
import { MonthGrid } from "./month-grid";
import type { PlanningPermissions } from "./planning-permissions";
import { ReplanList } from "./replan-list";
import { AgendaToolbar } from "./toolbar";
import { gridHourRange, TimeGrid, type GridColumn, type GridTarget, type MinuteRange } from "./time-grid";
import { UnavailabilityChip, unavailabilityLines } from "./unavailability-card";

type AgendaBoardProps = {
  query: AgendaQuery;
  todayKey: string;
  planning: Planning;
  /** Active students of the booking form (empty without planning.gerer / planning.modifier). */
  students: PlanningStudent[];
  permissions: PlanningPermissions;
};

type Feedback = {
  tone: "success" | "danger" | "info";
  message: string;
  detail?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  /** Take the focus: the element that had it is gone (a deleted lesson's card). */
  focus?: boolean;
  id: number;
};

type FormState = { key: number; mode: LessonFormMode };
type UnavailabilityFormState = { key: number; rule: UnavailabilityRule | null; defaultInstructorId: string | null; defaultDate: string; conflicts?: Planning["unavailabilityConflicts"] };

/** How long the outlined lesson (« Voir sur le planning », after a save) keeps its halo (P3: « a few seconds »). */
const HIGHLIGHT_MS = 4500;

/** « Vue globale » remembered on this browser (UI preference, never a token). */
const FIT_DAY_KEY = "ae.planning.vue-globale";
function readFitDay(): boolean {
  try {
    return localStorage.getItem(FIT_DAY_KEY) === "1";
  } catch {
    return false;
  }
}
const noSubscription = () => () => {};

/** Statuses a drag-and-drop may move (same checks as an edit; an « À replanifier » lesson is re-planned). */
const MOVABLE = new Set(["a_confirmer", "confirme", "attente_paiement", "a_replanifier"]);

const groupBy = <T,>(items: T[], key: (item: T) => string) => {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
};

/**
 * Staff planning (P3–P4): tabs, toolbar, indicators and alerts, legend filter, the hour grid (week
 * and day), the month grid, a list on phones, and the dialogs of the other packages (booking form,
 * lesson sheet, unavailability rules). The view, the date and the instructor come from the server
 * (they change the data); the legend filter (`motif`) and the outlined lesson (`rdv`) live in the
 * URL too but only change the display (history.replaceState, no reload).
 */
export function AgendaBoard({ query, todayKey, planning, students, permissions }: AgendaBoardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isNavigating, startNavigation] = useTransition();
  const [isMoving, startMove] = useTransition();
  const alertsPanelId = useId();
  const alertsToggleRef = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const { now, instructors, vehicles, lessons, unavailabilities, settings } = planning;
  const motif = parseMotif(searchParams.get("motif"));
  const highlightId = parseLessonRef(searchParams.get("rdv"));
  const selectedInstructor = instructors.find((i) => i.id === query.instructor) ?? null;
  const filterId = selectedInstructor?.id ?? ALL_INSTRUCTORS;
  const days = agendaDays(query);
  const loadedDays = periodDays(query);
  const period = periodLabel(query);
  const lessonAction = searchParams.get("action");
  const actionLesson =
    highlightId && (lessonAction === "edit" || lessonAction === "replanifier")
      ? lessons.find((item) => item.id === highlightId) ?? planning.toReplan.find((item) => item.id === highlightId) ?? null
      : null;

  /** A link of the board: same view, date and filters unless patched; never the outlined lesson unless asked. */
  const href = (patch: Partial<AgendaQuery> = {}) =>
    agendaHref({ view: query.view, date: query.date, instructor: filterId, motif, rdv: null, ...patch });
  const navigate = (url: string) => startNavigation(() => router.push(url));

  // ---- State -------------------------------------------------------------------------------
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [replanOpen, setReplanOpen] = useState(false);
  const [panel, setPanel] = useState<{ lessonId: string; open: boolean } | null>(() =>
    actionLesson && !permissions.canEdit ? { lessonId: actionLesson.id, open: true } : null,
  );
  const [form, setForm] = useState<FormState | null>(() =>
    actionLesson && permissions.canEdit ? { key: 0, mode: { kind: lessonAction === "edit" ? "edit" : "replan", lesson: actionLesson } } : null,
  );
  const [formOpen, setFormOpen] = useState(Boolean(actionLesson && permissions.canEdit));
  const [unavailabilityForm, setUnavailabilityForm] = useState<UnavailabilityFormState | null>(null);
  const [unavailabilityOpen, setUnavailabilityOpen] = useState(false);
  const [transfer, setTransfer] = useState<{ fromId: string | null } | null>(null);
  const [ruleDialog, setRuleDialog] = useState<{ occurrence: PlanningUnavailability; open: boolean } | null>(null);
  const [moveRefusal, setMoveRefusal] = useState<{ lessonId: string; start: string; reasons: string[] } | null>(null);
  const [studentQuery, setStudentQuery] = useState(() => searchParams.get("recherche") ?? "");
  const [showFreeSlots, setShowFreeSlots] = useState(false);

  const [showCancelled, setShowCancelled] = useState(false);
  // Read after hydration (the server does not know it); a click overrides it, even with storage blocked.
  const storedFitDay = useSyncExternalStore(noSubscription, readFitDay, () => false);
  const [fitChoice, setFitChoice] = useState<boolean | null>(null);
  const fitDay = fitChoice ?? storedFitDay;
  function toggleFitDay() {
    const next = !fitDay;
    setFitChoice(next);
    try {
      localStorage.setItem(FIT_DAY_KEY, next ? "1" : "0");
    } catch {
      // Storage blocked: the choice lasts until the page reloads.
    }
  }
  const legendRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = legendRow.current;
    if (!row?.parentElement) return;
    const board = row.parentElement;
    const update = () => {
      if (window.matchMedia("print").matches) return;
      board.style.setProperty("--planning-legend-height", `${row.offsetHeight}px`);
      const grid = window.matchMedia("(min-width: 48rem)").matches;
      board.style.setProperty("--planning-print-grid", grid ? "block" : "none");
      board.style.setProperty("--planning-print-list", grid ? "none" : "block");
    };
    const observer = new ResizeObserver(update);
    update();
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  function show(next: Omit<Feedback, "id">) {
    setFeedback((previous) => ({ ...next, id: (previous?.id ?? 0) + 1 }));
  }
  // After the sheet closed (its effects run first), so the focus does not fall back to <body>.
  useEffect(() => {
    if (feedback?.focus) feedbackRef.current?.focus();
  }, [feedback]);

  /** Day proposed by « + Nouveau RDV » / « + Indisponibilité »: today when shown, never a past day. */
  const defaultDay = loadedDays.includes(todayKey) || loadedDays[0] < todayKey ? todayKey : loadedDays[0];

  function openCreate(target?: Partial<GridTarget> & { studentId?: string }) {
    const instructorId = target?.instructorId !== undefined ? target.instructorId : (selectedInstructor?.id ?? undefined);
    const mode: LessonFormMode = {
      kind: "create",
      dayKey: target?.dayKey ?? defaultDay,
      ...(target?.minutes !== undefined ? { startTime: `${String(Math.floor(target.minutes / 60)).padStart(2, "0")}:${String(target.minutes % 60).padStart(2, "0")}` } : {}),
      ...(instructorId !== undefined ? { instructorId } : {}),
      ...(target?.studentId ? { studentId: target.studentId } : {}),
    };
    setForm((previous) => ({ key: (previous?.key ?? 0) + 1, mode }));
    setFormOpen(true);
  }

  // Entry from the student file: /gestion/planning?nouveau=1&eleve=<id> opens the form with that student (A05), on an exam or a starting evaluation with &motif=examen or &motif=evaluation.
  const entryKey = searchParams.get("nouveau") === "1" ? `nouveau:${searchParams.get("eleve") ?? ""}` : null;
  const [handledEntry, setHandledEntry] = useState<string | null>(null);
  if (entryKey !== handledEntry) {
    setHandledEntry(entryKey);
    if (entryKey !== null && permissions.canCreate) {
      const eleve = searchParams.get("eleve");
      const studentId = eleve && students.some((s) => s.id === eleve) ? eleve : undefined;
      setForm((previous) => ({ key: (previous?.key ?? 0) + 1, mode: { kind: "create", dayKey: defaultDay, ...(studentId ? { studentId } : {}), ...(motif === "examen" || motif === "evaluation" ? { motifs: [motif] } : {}) } }));
      setFormOpen(true);
    }
  }
  const cleanUrl = href({ rdv: highlightId });
  useEffect(() => {
    // Drop nouveau/eleve once handled: a reload must not open the form again.
    if (entryKey !== null) window.history.replaceState(null, "", cleanUrl);
  }, [entryKey, cleanUrl]);

  // « Voir sur le planning » / after a save: bring the outlined lesson into view and give it the focus,
  // then drop `rdv` from the URL after a few seconds, which clears the halo (a new « Voir » sets it again).
  useEffect(() => {
    if (!highlightId) return;
    const selector = `[data-lesson-id="${CSS.escape(highlightId)}"], [data-lesson-ids~="${CSS.escape(highlightId)}"]`;
    const target = [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length > 0);
    if (target) {
      target.scrollIntoView({ block: "center", inline: "nearest" });
      target.focus({ preventScroll: true });
    }
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get("rdv") !== highlightId) return;
      url.searchParams.delete("rdv");
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    }, HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlightId, query.view, query.date, filterId]);

  // ---- Filters -----------------------------------------------------------------------------
  const lessonOfInstructor = (l: PlanningLesson) => !selectedInstructor || l.instructor?.id === selectedInstructor.id;
  /** With one instructor: his blocks, his véhicule attitré's and the agency's (I02). */
  const blockOfInstructor = (u: PlanningUnavailability) =>
    !selectedInstructor ||
    u.instructorId === selectedInstructor.id ||
    (u.vehicleId !== null && u.vehicleId === selectedInstructor.vehicleId) ||
    u.resource === "agence";
  const normalizedStudentQuery = studentQuery.trim().toLocaleLowerCase("fr");
  const matchesStudent = (lesson: PlanningLesson) =>
    !normalizedStudentQuery || `${lesson.student.firstName} ${lesson.student.lastName}`.toLocaleLowerCase("fr").includes(normalizedStudentQuery);
  const instructorLessons = lessons.filter((lesson) => (showCancelled || !isCancelled(lesson)) && lessonOfInstructor(lesson) && matchesStudent(lesson));
  const instructorBlocks = unavailabilities.filter(blockOfInstructor);
  const visibleLessons = instructorLessons.filter((l) => lessonMatches(l, motif));
  const visibleBlocks = motif === null || motif === "indisponibilite" ? instructorBlocks : [];
  const showCodeSessions = motif === null || motif === "code";
  const lessonsByDay = groupBy(visibleLessons, (l) => dayKey(l.start));
  const blocksByDay = groupBy(visibleBlocks, (u) => dayKey(u.start));
  const lessonsOn = (day: string) => lessonsByDay.get(day) ?? [];
  const blocksOn = (day: string) => blocksByDay.get(day) ?? [];
  const filterEmpty = motif !== null && visibleLessons.length === 0 && visibleBlocks.length === 0;
  const periodEmpty = motif === null && instructorLessons.length === 0 && instructorBlocks.length === 0;
  const searchEmpty = normalizedStudentQuery.length > 0 && visibleLessons.length === 0;

  // A student search is also a navigation aid: when the match is outside the currently visible
  // slice, bring the next upcoming appointment (or the most recent one) into view.
  useEffect(() => {
    if (!normalizedStudentQuery) return;
    const matches = lessons
      .filter(
        (lesson) =>
          (showCancelled || !isCancelled(lesson)) &&
          (!selectedInstructor || lesson.instructor?.id === selectedInstructor.id) &&
          `${lesson.student.firstName} ${lesson.student.lastName}`.toLocaleLowerCase("fr").includes(normalizedStudentQuery),
      )
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    let cancelled = false;
    const showLocalMatch = (lessonId: string) => {
      const selector = `[data-lesson-id="${CSS.escape(lessonId)}"], [data-lesson-ids~="${CSS.escape(lessonId)}"]`;
      const target = [...document.querySelectorAll<HTMLElement>(selector)].find((element) => element.getClientRects().length > 0);
      if (!target) return false;
      target.scrollIntoView({ block: "center", inline: "nearest" });
      // Not while a search field is being typed in: the next letters would be lost.
      if (!(document.activeElement instanceof HTMLInputElement)) target.focus({ preventScroll: true });
      return true;
    };

    const targetLesson = matches.find((lesson) => Date.parse(lesson.start) >= Date.parse(now)) ?? matches[matches.length - 1];
    if (targetLesson && showLocalMatch(targetLesson.id)) return () => { cancelled = true; };

    const timer = window.setTimeout(() => {
      void findStudentLessonAction(studentQuery, showCancelled).then((result) => {
        if (cancelled || !result) return;
        router.push(agendaHref({ view: "jour", date: result.date, instructor: filterId, motif: null, rdv: result.lessonId }));
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedStudentQuery, studentQuery, query.view, query.date, filterId, lessons, now, selectedInstructor, showCancelled, router]);

  // Remove the one-shot action from the URL so a refresh never reopens a form.
  useEffect(() => {
    if (!actionLesson || !highlightId || (lessonAction !== "edit" && lessonAction !== "replanifier")) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("action");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, [actionLesson, highlightId, lessonAction]);

  function setMotif(next: LegendCategory | null) {
    window.history.replaceState(null, "", href({ motif: next, rdv: highlightId }));
  }

  const describe = (occurrence: PlanningUnavailability) => unavailabilityLines(occurrence, planning);
  const opening: MinuteRange = { start: settings.dayStartMinutes, end: settings.dayEndMinutes };
  // The grid's hours depend on the period and the instructor, not on the legend filter (no jump when filtering).
  const range = gridHourRange(
    opening,
    instructorLessons.filter((l) => days.includes(dayKey(l.start))).map((lesson) => ({ lesson, day: dayKey(lesson.start) })),
    instructorBlocks,
  );

  const isMovable = (lesson: PlanningLesson) =>
    permissions.canEdit && MOVABLE.has(lesson.status) && (lesson.start > now || lesson.status === "a_replanifier");

  // ---- Columns of the hour grid -------------------------------------------------------------
  const vehicleOf = (instructor: PlanningInstructor) => vehicles.find((v) => v.id === instructor.vehicleId) ?? null;
  let columns: GridColumn[] = [];
  let orphanBlocks: PlanningUnavailability[] = [];
  if (query.view === "jour") {
    const day = query.date;
    const shown = selectedInstructor ? [selectedInstructor] : instructors;
    const dayBlocks = blocksOn(day);
    const blocksOf = (instructor: PlanningInstructor) =>
      dayBlocks.filter(
        (u) =>
          u.instructorId === instructor.id ||
          (u.instructorId === null && u.vehicleId !== null && u.vehicleId === instructor.vehicleId) ||
          u.resource === "agence",
      );
    columns = shown.map((instructor) => ({
      key: instructor.id,
      dayKey: day,
      instructorId: instructor.id,
      header: <InstructorHeader instructor={instructor} vehicleLabel={vehicleOf(instructor)?.label ?? null} onTransfer={permissions.canTransfer ? () => setTransfer({ fromId: instructor.id }) : undefined} />,
      label: `${instructor.firstName} ${instructor.lastName}`,
      namesInstructor: true,
      isToday: day === todayKey,
      lessons: lessonsOn(day).filter((l) => l.instructor?.id === instructor.id),
      unavailabilities: blocksOf(instructor),
      codeSessions: showCodeSessions ? planning.codeSessions.filter((s) => s.instructorId === instructor.id && dayKey(s.start) === day) : [],
      accepts: (lesson) => lesson.instructor !== null,
    }));
    // « En salle »: code alone without an instructor (A02: an explicit group in the day view).
    if (!selectedInstructor && lessons.some((l) => l.instructor === null && dayKey(l.start) === day)) {
      columns.push({
        key: "en-salle",
        dayKey: day,
        instructorId: null,
        header: <RoomHeader />,
        label: "En salle",
        namesInstructor: true,
        isToday: day === todayKey,
        lessons: lessonsOn(day).filter((l) => l.instructor === null),
        unavailabilities: dayBlocks.filter((u) => u.resource === "agence"),
        codeSessions: [],
        accepts: (lesson) => lesson.instructor === null,
      });
    }
    const placed = new Set(columns.flatMap((c) => c.unavailabilities.map((u) => u.id)));
    orphanBlocks = dayBlocks.filter((u) => !placed.has(u.id));
  } else if (query.view === "semaine") {
    columns = days.map((day) => ({
      key: day,
      dayKey: day,
      header: <DayHeader day={day} isToday={day === todayKey} href={href({ view: "jour", date: day })} />,
      label: formatDateLong(noonOf(day)),
      namesInstructor: selectedInstructor !== null,
      isToday: day === todayKey,
      lessons: lessonsOn(day),
      unavailabilities: blocksOn(day),
      codeSessions:
        selectedInstructor && showCodeSessions
          ? planning.codeSessions.filter((s) => s.instructorId === selectedInstructor.id && dayKey(s.start) === day)
          : [],
      accepts: () => true,
    }));
  }

  // ---- Lesson sheet, form, moves -------------------------------------------------------------
  const findLesson = (id: string) => lessons.find((l) => l.id === id) ?? planning.toReplan.find((l) => l.id === id) ?? null;
  const panelLesson = panel ? findLesson(panel.lessonId) : null;

  function openPanel(lessonId: string) {
    setPanel({ lessonId, open: true });
  }

  function openLessonForm(kind: "edit" | "replan", lessonId: string) {
    const lesson = findLesson(lessonId);
    if (!lesson) return;
    setPanel((previous) => (previous ? { ...previous, open: false } : previous));
    setForm((previous) => ({ key: (previous?.key ?? 0) + 1, mode: { kind, lesson } }));
    setFormOpen(true);
  }

  function handleSaved(saved: SavedLessons) {
    setFormOpen(false);
    const savedDay = dayKey(saved.start);
    const inPeriod = loadedDays.includes(savedDay);
    const hiddenByInstructor = selectedInstructor !== null && saved.instructorId !== selectedInstructor.id;
    const hiddenByMotif = motif !== null && (motif === "indisponibilite" || !saved.motifs.includes(motif));
    const hidden = hiddenByInstructor || hiddenByMotif;
    const detail = [
      inPeriod ? null : `Le planning affiche la période du ${formatDateLong(saved.start).toLowerCase()}.`,
      hidden
        ? `Le filtre ${hiddenByInstructor ? "moniteur" : `« ${CATEGORY_STYLE[motif!].label} »`} masque ce rendez-vous.`
        : null,
    ]
      .filter(Boolean)
      .join(" ");
    show({
      tone: "success",
      message: saved.message,
      detail: detail || undefined,
      action: hidden
        ? { label: "Afficher tout", href: agendaHref({ view: query.view, date: savedDay, instructor: ALL_INSTRUCTORS, motif: null, rdv: saved.lessonId }) }
        : undefined,
    });
    const target = href({ date: inPeriod ? query.date : savedDay, rdv: saved.lessonId });
    if (inPeriod) window.history.replaceState(null, "", target);
    else navigate(target);
  }

  function handleMove(lesson: PlanningLesson, target: GridTarget) {
    const start = parisDateTime(target.dayKey, Math.floor(target.minutes / 60), target.minutes % 60).toISOString();
    const instructorId = target.instructorId;
    const sameInstructor = instructorId === undefined || instructorId === (lesson.instructor?.id ?? null);
    if (start === lesson.start && sameInstructor) return;
    const previous = { lessonId: lesson.id, start: lesson.start, instructorId: lesson.instructor?.id ?? null };
    startMove(async () => {
      const result = await moveLessonAction(lesson.id, start, sameInstructor ? undefined : instructorId);
      if (result.status === "success") {
        setMoveRefusal(null);
        show({
          tone: "success",
          message: result.message ?? "RDV déplacé.",
          action: {
            label: "Annuler",
            onClick: () => {
              startMove(async () => {
                const undone = await moveLessonAction(previous.lessonId, previous.start, previous.instructorId);
                show({ tone: undone.status === "success" ? "success" : "danger", message: undone.message ?? (undone.status === "success" ? "Déplacement annulé." : "Annulation impossible.") });
              });
            },
          },
        });
        return;
      }
      const reasons = result.issues?.filter((issue) => issue.blocking).map((issue) => issue.message) ?? result.conflicts ?? [];
      if (reasons.length > 0) {
        setMoveRefusal({ lessonId: lesson.id, start, reasons });
      } else {
        show({ tone: "danger", message: result.message ?? "Ce déplacement n'est pas possible." });
      }
    });
  }

  function handleResize(lesson: PlanningLesson, durationMinutes: number) {
    const draft: LessonDraft = {
      studentId: lesson.studentId,
      motifs: lesson.motifs ?? [lesson.type],
      adminTopic: lesson.adminTopic ?? null,
      date: dayKey(lesson.start),
      startTime: formatTime(lesson.start),
      durationMinutes,
      status: lesson.status === "a_confirmer" ? "a_confirmer" : "confirme",
      instructorId: lesson.instructor?.id ?? null,
      vehicle: lesson.vehicle?.id ?? null,
      meetingPoint: lesson.meetingPoint,
      office: lesson.office ?? lesson.student.office,
      licence: lesson.licence ?? "",
      gearbox: lesson.vehicle?.gearbox ?? null,
      series: null,
      financialException: false,
    };
    startMove(async () => {
      const result = await resizeLessonAction(lesson.id, draft);
      if (result.status === "success") show({ tone: "success", message: result.message ?? "Rendez-vous redimensionné." });
      else show({ tone: "danger", message: result.message ?? "Ce redimensionnement n'est pas possible." });
    });
  }

  // ---- Unavailability rules -------------------------------------------------------------------
  function openConflict(ruleId: string) {
    const rule = planning.unavailabilityRules.find((r) => r.id === ruleId);
    if (rule) openUnavailability(rule, true);
  }

  function openUnavailability(rule: UnavailabilityRule | null = null, conflicts = false) {
    setUnavailabilityForm((previous) => ({
      key: (previous?.key ?? 0) + 1,
      rule,
      defaultInstructorId: selectedInstructor?.id ?? null,
      defaultDate: defaultDay,
      conflicts: conflicts ? planning.unavailabilityConflicts?.filter((g) => g.ruleId === rule?.id) : undefined,
    }));
    setUnavailabilityOpen(true);
  }

  function handleUnavailabilitySaved(result: { message: string; firstDayKey: string; displaced: number }) {
    setUnavailabilityOpen(false);
    if (result.displaced > 0) setReplanOpen(true);
    const hiding = motif !== null && motif !== "indisponibilite" ? CATEGORY_STYLE[motif].label : null;
    show({
      tone: "success",
      message: result.message,
      detail: hiding ? `Le filtre « ${hiding} » masque les indisponibilités.` : undefined,
      action: hiding ? { label: "Afficher tout", href: href({ motif: null, date: result.firstDayKey }) } : undefined,
    });
    // F-8: the board jumps to the week of the unavailability when it is not on screen.
    if (!loadedDays.includes(result.firstDayKey)) navigate(href({ view: "semaine", date: result.firstDayKey }));
  }

  function alertHref(alert: PlanningAlert) {
    return agendaHref({
      view: "jour",
      date: dayKey(alert.start),
      instructor: alert.instructorId ?? ALL_INSTRUCTORS,
      motif: null,
      rdv: alert.lessonId,
    });
  }

  const tabHrefs: Record<AgendaTab, string> = {
    semaine: href({ view: "semaine" }),
    jour: href({ view: "jour" }),
    mois: href({ view: "mois" }),
    rdvpermis: rdvPermisHref("reserver"),
  };
  const refusedLesson = moveRefusal ? findLesson(moveRefusal.lessonId) : null;
  columns = columns.map((column) => {
    const instructorId = column.instructorId === undefined ? selectedInstructor?.id : column.instructorId;
    const instructor = instructors.find((i) => i.id === instructorId);
    return {
      ...column,
      occupancy: {
        lessons: lessons.filter((l) => dayKey(l.start) <= column.dayKey && dayKey(l.end) >= column.dayKey && (instructorId === undefined || l.instructor?.id === instructorId || (instructorId === null && l.instructor === null))),
        unavailabilities: unavailabilities.filter((u) => dayKey(u.start) === column.dayKey && (instructorId === undefined || u.resource === "agence" || u.instructorId === instructorId || (u.vehicleId !== null && u.vehicleId === instructor?.vehicleId))),
        codeSessions: planning.codeSessions.filter((session) => dayKey(session.start) === column.dayKey && (instructorId === undefined || session.instructorId === instructorId)),
      },
    };
  });

  const selectedId = panel?.open ? panel.lessonId : null;
  const visibleCount = visibleLessons.length + visibleBlocks.length;

  return (
    <UnavailabilityConflictContext.Provider value={openConflict}>
    <div className={cn("space-y-1", replanOpen && "[--planning-sticky-gap:0px]")} aria-busy={isNavigating || isMoving || undefined}>
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink">Planning</h1>
          <AgendaTabs active={query.view} hrefs={tabHrefs} showRdvPermis={permissions.canRdvPermis} />
        </div>
        <PlanningIndicators
          indicators={planning.indicators}
          period={period}
          alertsOpen={alertsOpen}
          alertsPanelId={alertsPanelId}
          toggleRef={alertsToggleRef}
          onToggleAlerts={() => setAlertsOpen((open) => !open)}
        />
      </header>

      {/* Right after its toggle (« Alertes », last control of the header): Tab goes from one to the other. */}
      {alertsOpen && (
        <AlertsPanel
          id={alertsPanelId}
          alerts={planning.alerts}
          period={period}
          hrefFor={alertHref}
          onOpenConflict={openConflict}
          onClose={(reason) => {
            setAlertsOpen(false);
            if (reason === "escape") alertsToggleRef.current?.focus();
          }}
        />
      )}

      <AgendaToolbar
        query={query}
        todayKey={todayKey}
        href={href}
        instructors={instructors}
        instructorId={filterId}
        onInstructorChange={(id) => navigate(href({ instructor: id }))}
        canUnavailability={permissions.canUnavailability}
        canCreate={permissions.canCreate}
        canTransfer={permissions.canTransfer}
        onTransfer={() => setTransfer({ fromId: selectedInstructor?.id ?? null })}
        onNewUnavailability={() => openUnavailability()}
        onNewLesson={() => openCreate()}
      />

      <div aria-live="polite" className="empty:hidden">
        {feedback && (
          <div key={feedback.id} ref={feedbackRef} tabIndex={-1} className="rounded-2xl">
            <Alert
              tone={feedback.tone}
              role={feedback.tone === "danger" ? "alert" : "status"}
              title={feedback.message}
              action={
                <>
                  {feedback.action?.href && <Link href={feedback.action.href} className={buttonStyles({ variant: "secondary", size: "sm" })}>{feedback.action.label}</Link>}
                  {feedback.action?.onClick && <Button variant="secondary" size="sm" onClick={feedback.action.onClick}>{feedback.action.label}</Button>}
                  <Button variant="ghost" size="sm" onClick={() => setFeedback(null)} icon={<X className="size-4" aria-hidden />}>
                    Fermer<span className="sr-only"> le message</span>
                  </Button>
                </>
              }
            >
              {feedback.detail}
            </Alert>
          </div>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {motif ? `Filtre « ${CATEGORY_STYLE[motif].label} » : ${visibleCount} créneau${visibleCount > 1 ? "x" : ""} sur cette période.` : ""}
      </p>

      {searchEmpty && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-surface px-4 py-3 text-sm text-ink-muted">
          <SearchX className="size-5 shrink-0 text-ink-subtle" aria-hidden />
          <span className="flex-1">Aucun rendez-vous trouvé pour « {studentQuery.trim()} ».</span>
          <Button variant="secondary" size="sm" onClick={() => setStudentQuery("")}>
            Effacer la recherche
          </Button>
        </div>
      )}
      {normalizedStudentQuery && !searchEmpty && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          <Search className="size-5 shrink-0 text-brand" aria-hidden />
          <span className="flex-1">
            <strong className="font-semibold text-ink">
              {visibleLessons.length} séance{visibleLessons.length > 1 ? "s" : ""} trouvée{visibleLessons.length > 1 ? "s" : ""}
            </strong>{" "}
            pour « {studentQuery.trim()} ».
          </span>
          <Button variant="secondary" size="sm" onClick={() => setStudentQuery("")}>
            Effacer la recherche
          </Button>
        </div>
      )}
      {filterEmpty && !searchEmpty && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-surface px-4 py-3 text-sm text-ink-muted">
          <SearchX className="size-5 shrink-0 text-ink-subtle" aria-hidden />
          <span className="flex-1">Aucun créneau de cette catégorie sur cette période.</span>
          <Button variant="secondary" size="sm" onClick={() => setMotif(null)}>
            Afficher tout
          </Button>
        </div>
      )}
      {periodEmpty && (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-subtle">
          <CalendarRange className="size-4 shrink-0" aria-hidden />
          Aucun rendez-vous ni indisponibilité sur cette période
          {selectedInstructor ? ` pour ${selectedInstructor.firstName} ${selectedInstructor.lastName}` : ""}.
          {permissions.canCreate && query.view !== "mois" ? " Cliquez sur une demi-heure libre ou sur « Nouveau RDV » pour en créer un." : ""}
        </p>
      )}
      <div ref={legendRow} className={cn("flex min-w-0 flex-wrap items-center gap-1 bg-canvas print:static! md:mb-0 md:rounded-t-2xl md:border md:border-b-0 md:border-line md:bg-surface md:px-2 lg:gap-y-0", !replanOpen && "lg:sticky lg:top-(--staff-bar-height) lg:z-30")}>
        <ReplanList
          lessons={planning.toReplan}
          open={replanOpen}
          onToggle={() => setReplanOpen((open) => !open)}
          onOpenLesson={openPanel}
        />
        <Legend active={motif} onChange={setMotif} />
        <div role="group" aria-label="Affichage et impression du planning" className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 lg:shrink-0 print:hidden">
          <PlanningToggle label="Créneaux libres" pressed={showFreeSlots} onClick={() => setShowFreeSlots((value) => !value)} />
          <PlanningToggle label="Annulés" pressed={showCancelled} onClick={() => setShowCancelled((value) => !value)} />
          {/* The hour grid only shows from md (a list below). */}
          <span className="hidden md:contents">
            <PlanningToggle label="Vue globale" pressed={fitDay} onClick={toggleFitDay} />
          </span>
          <PrintButton
            label="Imprimer"
            fileName={`Planning · ${period}`}
            variant="ghost"
            size="sm"
            icon={<Printer className="size-4" aria-hidden />}
            className="h-11 gap-1! px-1! text-xs! lg:h-9"
          />
        </div>
      </div>

      {query.view === "mois" ? (
        <MonthGrid
          days={days}
          month={query.date.slice(0, 7)}
          todayKey={todayKey}
          lessonsOn={lessonsOn}
          unavailabilitiesOn={blocksOn}
          defaultRange={opening}
          describeUnavailability={describe}
          dayHref={(day) => href({ view: "jour", date: day })}
          highlightId={highlightId}
          selectedId={selectedId}
          onSelectLesson={openPanel}
          onSelectUnavailability={(occurrence) => setRuleDialog({ occurrence, open: true })}
        />
      ) : (
        <>
          <div className="hidden space-y-2 md:block print:[display:var(--planning-print-grid,block)]!">
            {columns.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface shadow-card md:rounded-t-none">
                <EmptyState
                  icon={Users}
                  title="Aucun moniteur à afficher"
                  description="Ajoutez un moniteur dans Réglages → Équipe pour planifier des leçons de conduite."
                />
              </div>
            ) : (
              <TimeGrid
                columns={columns}
                range={range}
                defaultRange={opening}
                now={now}
                mergeOverlaps={query.view === "semaine" && !selectedInstructor}
                blockBands={query.view === "semaine"}
                minColumnWidth={query.view === "semaine" ? "8.25rem" : "13rem"}
                highlightId={highlightId}
                selectedId={selectedId}
                canCreate={permissions.canCreate}
                showFreeSlots={showFreeSlots}
                fit={fitDay}
                isMovable={isMovable}
                describeUnavailability={describe}
                onSelectLesson={openPanel}
                onOpenDay={(day) => navigate(href({ view: "jour", date: day }))}
                onSelectUnavailability={(occurrence) => setRuleDialog({ occurrence, open: true })}
                onCreateAt={(target) => openCreate(target)}
                onMove={handleMove}
                onResize={handleResize}
              />
            )}
            {orphanBlocks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-ink-muted">Autres indisponibilités du jour :</span>
                {orphanBlocks.map((occurrence) => (
                  <UnavailabilityChip
                    key={occurrence.id}
                    occurrence={occurrence}
                    lines={describe(occurrence)}
                    time={occurrence.allDay ? "Journée" : formatTime(occurrence.start)}
                    range={occurrence.allDay ? "toute la journée" : `${formatTime(occurrence.start)}–${formatTime(occurrence.end)}`}
                    onOpen={(o) => setRuleDialog({ occurrence: o, open: true })}
                    className="w-auto max-w-72"
                  />
                ))}
              </div>
            )}
            {permissions.canEdit && (
              <p className="text-xs text-ink-subtle">
                Faites glisser un rendez-vous vers une autre demi-heure{query.view === "jour" && !selectedInstructor ? ", un autre moniteur" : ", un autre jour"} pour
                le déplacer, ou ouvrez sa fiche puis « Modifier le rendez-vous ».
              </p>
            )}
          </div>
          <div className="md:hidden print:[display:var(--planning-print-list,none)]!">
            <AgendaList
              days={loadedDays}
              now={now}
              lessonsOn={lessonsOn}
              unavailabilitiesOn={blocksOn}
              defaultRange={opening}
              describeUnavailability={describe}
              highlightId={highlightId}
              onSelectLesson={openPanel}
              onSelectUnavailability={(occurrence) => setRuleDialog({ occurrence, open: true })}
            />
          </div>
        </>
      )}

      {/* ---- Dialogs (other packages) ---- */}
      <LessonPanel
        key={panelLesson?.id ?? "aucun"}
        lesson={panelLesson}
        open={Boolean(panel?.open && panelLesson)}
        onClose={() => setPanel((previous) => (previous ? { ...previous, open: false } : previous))}
        now={now}
        permissions={permissions}
        onEdit={(lessonId) => openLessonForm("edit", lessonId)}
        onReplan={(lessonId) => openLessonForm("replan", lessonId)}
        onDone={(message, options) => {
          setPanel((previous) => (previous ? { ...previous, open: false } : previous));
          show({ tone: "success", message, focus: options?.removed });
        }}
      />

      {form && (
        <LessonFormDialog
          key={`rdv-${form.key}`}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          mode={form.mode}
          planning={planning}
          students={students}
          permissions={permissions}
          onSaved={handleSaved}
        />
      )}

      {transfer && <TransferDialog instructors={instructors} todayKey={todayKey} defaultFromId={transfer.fromId} onClose={() => setTransfer(null)} />}

      {unavailabilityForm && (
        <UnavailabilityDialog
          key={`indisponibilite-${unavailabilityForm.key}`}
          open={unavailabilityOpen}
          onClose={() => setUnavailabilityOpen(false)}
          rule={unavailabilityForm.rule}
          initialImpacted={unavailabilityForm.conflicts?.[0]?.lessons}
          readOnly={!permissions.canUnavailability}
          canReplace={permissions.canEdit}
          planning={planning}
          defaultInstructorId={unavailabilityForm.defaultInstructorId}
          defaultDate={unavailabilityForm.defaultDate}
          onSaved={(result: { message: string; firstDayKey: string; displaced: number }) => handleUnavailabilitySaved(result)}
        />
      )}

      <UnavailabilityRuleDialog
        key={ruleDialog?.occurrence.id ?? "aucune"}
        open={Boolean(ruleDialog?.open)}
        onClose={() => setRuleDialog((previous) => (previous ? { ...previous, open: false } : previous))}
        occurrence={ruleDialog?.occurrence ?? null}
        planning={planning}
        canManage={permissions.canUnavailability}
        onEdit={(rule: UnavailabilityRule) => {
          setRuleDialog((previous) => (previous ? { ...previous, open: false } : previous));
          openUnavailability(rule);
        }}
        onDone={(message: string) => {
          setRuleDialog((previous) => (previous ? { ...previous, open: false } : previous));
          show({ tone: "success", message });
        }}
      />

      <Dialog
        open={moveRefusal !== null}
        onClose={() => setMoveRefusal(null)}
        title="Déplacement impossible"
        description={
          refusedLesson && moveRefusal
            ? `${refusedLesson.student.firstName} ${refusedLesson.student.lastName} — ${formatDateLong(moveRefusal.start)} à ${formatTime(moveRefusal.start)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setMoveRefusal(null)}>
              Laisser le RDV en place
            </Button>
            {permissions.canEdit && moveRefusal && (
              <Button
                onClick={() => {
                  const lessonId = moveRefusal.lessonId;
                  setMoveRefusal(null);
                  openLessonForm("edit", lessonId);
                }}
              >
                Modifier le rendez-vous
              </Button>
            )}
          </>
        }
      >
        <Alert tone="danger" icon={TriangleAlert} title="Ce créneau n'est pas possible">
          <ul className="list-disc space-y-1 pl-4">
            {moveRefusal?.reasons.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </Alert>
      </Dialog>
    </div>
    </UnavailabilityConflictContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Column headers

function PlanningToggle({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" aria-pressed={pressed} onClick={onClick} className="h-11 gap-1! px-1! text-xs! lg:h-9">
      <span aria-hidden className={cn("flex h-4 w-7 items-center rounded-full px-0.5", pressed ? "bg-brand" : "bg-ink-subtle")}>
        <span className={cn("size-3 rounded-full bg-white transition-transform", pressed && "translate-x-3")} />
      </span>
      {label}
    </Button>
  );
}

function DayHeader({ day, isToday, href }: { day: string; isToday: boolean; href: string }) {
  const weekday = formatWeekdayShort(noonOf(day)).replace(".", "");
  return (
    <Link
      href={href}
      aria-label={`${formatDateLong(noonOf(day))}${isToday ? " (aujourd'hui)" : ""} : voir la journée`}
      aria-current={isToday ? "date" : undefined}
      className="flex items-center justify-center gap-1.5 py-1 transition-colors hover:bg-subtle"
    >
      <span className="text-[11px] font-bold tracking-[0.12em] text-ink-subtle uppercase">{weekday}</span>
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-full text-sm font-extrabold tabular-nums",
          isToday ? "bg-brand text-on-brand" : "text-ink",
        )}
      >
        {Number(day.slice(8))}
      </span>
    </Link>
  );
}

function InstructorHeader({ instructor, vehicleLabel, onTransfer }: { instructor: PlanningInstructor; vehicleLabel: string | null; onTransfer?: () => void }) {
  const details = [
    vehicleLabel,
    instructor.categories.length > 0 ? `Permis ${instructor.categories.join(" / ")}` : null,
    ...instructor.tags,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      <Avatar initials={initials(instructor.firstName, instructor.lastName)} size="sm" className={cn("ring-1", instructorAvatarTone(instructor.firstName, instructor.lastName))} />
      <div className="min-w-0">
        <p className="break-words text-sm font-bold text-ink">
          {instructor.firstName} {instructor.lastName}
        </p>
        {details && <p className="text-xs text-ink-muted">{details}</p>}
      </div>
      {onTransfer && (
        <button type="button" onClick={onTransfer} aria-haspopup="dialog" aria-label={`Transférer les élèves de ${instructor.firstName} ${instructor.lastName}`} title="Transférer ses élèves" className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-subtle hover:text-brand lg:size-8 print:hidden">
          <ArrowLeftRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

function RoomHeader() {
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-motif-code-soft text-motif-code">
        <BookOpen className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-ink">En salle</p>
        <p className="truncate text-xs text-ink-muted">Code de la route sans moniteur</p>
      </div>
    </div>
  );
}
