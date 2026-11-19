"use client";

import { useEffect, type RefObject } from "react";

/**
 * Like useFocusAfterError (components/ui), for forms with radio groups: after a failed submit,
 * focus goes to the first invalid field in document order, a text field (`aria-invalid="true"`)
 * or the first enabled radio of a group marked `data-invalid` (a radio cannot carry aria-invalid:
 * the error is tied to its fieldset by aria-describedby). Otherwise to the first link or button of
 * `alertRef`, or to `alertRef` itself.
 */
export function useFocusFirstInvalid(
  formRef: RefObject<HTMLFormElement | null>,
  state: { status: string; attempt?: number },
  alertRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (state.status !== "error") return;
    const form = formRef.current;
    if (!form) return;
    const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[data-invalid] input:not(:disabled)');
    const alert = alertRef?.current;
    const alertTarget = alert ? (alert.querySelector<HTMLElement>("a[href], button") ?? alert) : null;
    (invalid ?? alertTarget)?.focus();
  }, [formRef, state, alertRef]);
}
