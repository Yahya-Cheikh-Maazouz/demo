"use client";

import { useState, type RefObject } from "react";
import { ArrowRight, ChevronDown, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DemoAccount } from "@/lib/api/auth";

/** Development helper: choose a profile, then explicitly prefill the sign-in form. */
export function DemoAccounts({
  accounts,
  formRef,
}: {
  accounts: DemoAccount[];
  formRef: RefObject<HTMLFormElement | null>;
}) {
  const [selectedEmail, setSelectedEmail] = useState(accounts[0]?.email ?? "");

  function fill() {
    const account = accounts.find((item) => item.email === selectedEmail);
    const form = formRef.current;
    if (!account || !form) return;

    const email = form.elements.namedItem("email");
    const password = form.elements.namedItem("password");
    if (email instanceof HTMLInputElement) email.value = account.email;
    if (password instanceof HTMLInputElement) password.value = account.password;
    form.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
  }

  return (
    <section aria-labelledby="demo-accounts-title" className="overflow-hidden rounded-2xl border border-line bg-subtle/45 shadow-card">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <FlaskConical className="size-4.5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span id="demo-accounts-title" className="block text-sm font-semibold text-ink">
              Accès de démonstration
            </span>
            <span className="block text-xs text-ink-subtle">Choisissez un profil pour préremplir la connexion.</span>
          </span>
          <span className="hidden rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted ring-1 ring-line sm:inline-flex">
            Développement
          </span>
          <ChevronDown className="size-4 shrink-0 text-ink-subtle transition-transform duration-200 group-open:rotate-180" aria-hidden />
        </summary>

        <div className="border-t border-line px-4 py-4 sm:px-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="block min-w-0 space-y-1.5" htmlFor="demo-profile">
              <span className="block text-xs font-semibold text-ink-muted">Profil à tester</span>
              <select
                id="demo-profile"
                value={selectedEmail}
                onChange={(event) => setSelectedEmail(event.target.value)}
                className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink outline-none transition-[border-color,box-shadow] focus:border-brand focus:ring-4 focus:ring-brand/15"
              >
                {accounts.map((account) => (
                  <option key={account.email} value={account.email}>
                    {account.label}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              size="md"
              onClick={fill}
              icon={<ArrowRight className="size-4" aria-hidden />}
            >
              Remplir le formulaire
            </Button>
          </div>
          <p className="mt-2 text-xs leading-5 text-ink-subtle">
            Les identifiants de test restent masqués jusqu&apos;au choix du profil.
          </p>
        </div>
      </details>
    </section>
  );
}
