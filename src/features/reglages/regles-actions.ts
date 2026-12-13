"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { defaultReminderRules, reminderReasons, type ReminderChannel } from "@/lib/student-reminders";
import { updateRules } from "@/lib/api/gestion";
import type { BookingRules, PaymentControlMode } from "@/lib/types";
import type { RulesActionState } from "./regles-action-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const WHOLE = /^\d{1,4}$/;
/** "1", "1,5" or "1.5": hours by half-hour steps (the API checks the step and the bounds). */
const DECIMAL_HOURS = /^\d{1,3}([.,]\d{1,2})?$/;
const AMOUNT = /^\d{1,6}([.,]\d{1,2})?$/;
const POLICIES: BookingRules["lateCancellationPolicy"][] = ["blocage", "justificatif"];
const CONTROL_MODES: PaymentControlMode[] = ["controle_paiements", "sans_blocage"];

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** A checkbox sends its value only when it is checked. */
const checked = (formData: FormData, name: string) => read(formData, name) === "oui";

/**
 * Booking and cancellation rules, the payment control (« Contrôle selon les paiements », C13) with
 * its alert threshold, and the cash-validation threshold. The form sends every rule (the API
 * replaces the whole set and logs one line per changed rule in the audit journal).
 */
export async function saveRulesAction(prev: RulesActionState, formData: FormData): Promise<RulesActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const fieldErrors: Record<string, string> = {};

  const whole = (name: string, message: string): number => {
    const raw = read(formData, name).replace(/[\s  h]/g, "");
    if (!WHOLE.test(raw)) {
      fieldErrors[name] = message;
      return Number.NaN;
    }
    return Number(raw);
  };
  const decimal = (name: string, pattern: RegExp, message: string): number => {
    const raw = read(formData, name).replace(/[\s  h€]/g, "");
    if (!pattern.test(raw)) {
      fieldErrors[name] = message;
      return Number.NaN;
    }
    return Number(raw.replace(",", "."));
  };

  const minNoticeHours = whole("booking.minNoticeHours", "Indiquez un nombre d'heures, par exemple 24.");
  const freeCancellationHours = whole("booking.freeCancellationHours", "Indiquez un nombre d'heures, par exemple 48.");
  const maxLessonsPerWeek = whole("booking.maxLessonsPerWeek", "Indiquez un nombre de rendez-vous, par exemple 3.");
  const maxHoursPerWeek = decimal("booking.maxHoursPerWeek", DECIMAL_HOURS, "Indiquez un nombre d'heures, par exemple 4 ou 4,5.");
  const codeUnregisterHours = whole("booking.codeUnregisterHours", "Indiquez un nombre d'heures, par exemple 24.");
  const lowBalanceThresholdHours = decimal("lowBalanceThresholdHours", DECIMAL_HOURS, "Indiquez un nombre d'heures, par exemple 2 ou 1,5.");
  const cashValidationThreshold = decimal("cashValidationThreshold", AMOUNT, "Indiquez un montant en euros, par exemple 300.");
  const policy = read(formData, "booking.lateCancellationPolicy") as BookingRules["lateCancellationPolicy"];
  if (!POLICIES.includes(policy)) {
    fieldErrors["booking.lateCancellationPolicy"] = "Choisissez ce que l'élève peut faire après le délai d'annulation gratuite.";
  }
  const controlMode = read(formData, "paymentControl.mode") as PaymentControlMode;
  if (!CONTROL_MODES.includes(controlMode)) {
    fieldErrors["paymentControl.mode"] = "Choisissez le contrôle des réservations : selon les paiements, ou sans blocage.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  }

  try {
    const reminders = defaultReminderRules();
    reminders.enabled = checked(formData, "reminders.enabled");
    reminders.inactivityDays = Number(read(formData, "reminders.inactivityDays"));
    for (const reason of reminderReasons) {
      const prefix = `reminders.${reason}`;
      reminders[reason] = {
        automatic: checked(formData, `${prefix}.automatic`),
        days: Number(read(formData, `${prefix}.days`)),
        channel: read(formData, `${prefix}.channel`) as ReminderChannel,
      };
    }
    const result = await updateRules({
      reminders,
      booking: {
        minNoticeHours,
        freeCancellationHours,
        maxLessonsPerWeek,
        maxHoursPerWeek,
        lateCancellationCharged: checked(formData, "booking.lateCancellationCharged"),
        restrictedToReferent: checked(formData, "booking.restrictedToReferent"),
        requireInstructorConfirmation: checked(formData, "booking.requireInstructorConfirmation"),
        lateCancellationPolicy: policy,
        requireValidatedEvaluation: checked(formData, "booking.requireValidatedEvaluation"),
        requireTheoryExam: checked(formData, "booking.requireTheoryExam"),
        codeUnregisterHours,
      },
      lowBalanceThresholdHours,
      cashValidationThreshold,
      paymentControl: {
        mode: controlMode,
        blockAtZeroWhenPaymentDue: checked(formData, "paymentControl.blockAtZeroWhenPaymentDue"),
        allowManualUnblock: checked(formData, "paymentControl.allowManualUnblock"),
      },
    });
    if (!result.ok) {
      return {
        status: "error",
        code: result.code === "invalide" ? "champs" : result.code,
        message: result.error,
        fieldErrors: result.fieldErrors,
        attempt,
      };
    }
    refresh();
    return {
      status: "success",
      message: "Règles enregistrées. Elles s'appliquent aux prochaines réservations ; le délai d'annulation des leçons déjà réservées ne change pas.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
