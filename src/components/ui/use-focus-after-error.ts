"use client";

import { useEffect, type RefObject } from "react";

/**
 * The first invalid control, in document order: a field with `aria-invalid="true"`, the first
 * enabled control of a group marked `data-invalid` (radios, toggle chips: they cannot carry
 * aria-invalid, the group ties the error with aria-describedby), or a button marked `data-invalid`
 * (a disclosure that holds the invalid choices).
 */
export const INVALID_CONTROL_SELECTOR =
  '[aria-invalid="true"], fieldset[data-invalid] :is(input, select, textarea, button):not(:disabled), button[data-invalid]:not(:disabled)';

/**
 * After a failed submit, moves focus to the first invalid control of the form (INVALID_CONTROL_SELECTOR), or to the field
 * named `fallback` when the error is not tied to a field (e.g. wrong password). Otherwise focus
 * goes to the first link or button of `alertRef` (e.g. "Réinitialiser mon mot de passe" after a
 * lockout), or to `alertRef` itself: the submit button was disabled while pending, so without
 * this the focus would fall back to the top of the page.
 */
export function useFocusAfterError(
  formRef: RefObject<HTMLFormElement | null>,
  state: { status: string; attempt?: number },
  fallback?: string,
  alertRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (state.status !== "error") return;
    const form = formRef.current;
    if (!form) return;
    const invalid = form.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR);
    const field = fallback ? form.querySelector<HTMLElement>(`[name="${fallback}"]`) : null;
    const alert = alertRef?.current;
    const alertTarget = alert ? (alert.querySelector<HTMLElement>("a[href], button") ?? alert) : null;
    (invalid ?? field ?? alertTarget)?.focus();
  }, [formRef, state, fallback, alertRef]);
}
