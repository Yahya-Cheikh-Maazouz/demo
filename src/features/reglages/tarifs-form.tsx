"use client";

import { CalendarRange, Euro } from "lucide-react";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { centsToInput, formatVatRate, parseEuros, toEuros } from "@/lib/billing-amounts";
import { priceHtOf } from "@/lib/contract-rules";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ContractDefaults, UnitPriceKind } from "@/lib/types";
import { INITIAL_SETTINGS_STATE } from "./settings-action-state";
import { saveContractDefaultsAction } from "./tarifs-actions";

function Group({ title, icon, description, children }: { title: string; icon: ReactNode; description: string; children: ReactNode }) {
  return (
    <fieldset className="border-0 p-0 sm:rounded-2xl sm:border sm:border-line sm:p-5">
      <legend className="mb-1 flex items-center gap-2 text-base font-bold text-ink sm:mb-0 sm:px-1 sm:text-sm">
        <span className="text-brand">{icon}</span>
        {title}
      </legend>
      <p className="-mt-1 mb-4 text-sm text-ink-muted">{description}</p>
      <div className="grid gap-4 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}

/** Short labels for the form; the contract prints UNIT_PRICE_LABELS. */
const LABELS: Record<UnitPriceKind, string> = {
  heure_conduite: "Heure de conduite supplémentaire",
  heure_evaluation: "Heure d'évaluation hors forfait",
  accompagnement_examen: "Accompagnement à l'examen",
};

const HINTS: Record<UnitPriceKind, string> = {
  heure_conduite: "Une heure de conduite au-delà du forfait.",
  heure_evaluation: "Une évaluation faite en dehors du forfait.",
  accompagnement_examen: "Une présentation supplémentaire à l'examen.",
};

/**
 * « Tarifs hors forfait » (prices TTC, the HT shown as you type with the school's VAT rate) and
 * the default duration of a contract. Copied into each new contract, editable there.
 */
export function ContractDefaultsForm({ defaults }: { defaults: ContractDefaults }) {
  const [state, formAction] = useActionState(saveContractDefaultsAction, INITIAL_SETTINGS_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusAfterError(formRef, state);
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(defaults.unitPrices.map((u) => [u.kind, centsToInput(u.priceTtc)])),
  );
  const [months, setMonths] = useState(String(defaults.durationMonths));
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const monthsNumber = Number(months);

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {state.status === "error" && (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      )}

      <Group
        title="Tarifs unitaires hors forfait"
        icon={<Euro className="size-4" aria-hidden />}
        description="Imprimés à l'article 3 du contrat : ce que coûte une prestation en plus du forfait. Prix TTC."
      >
        {defaults.unitPrices.map((unit) => {
          const name = `unitPrices.${unit.kind}`;
          const cents = parseEuros(prices[unit.kind] ?? "");
          const ht = cents !== null && cents >= 0 ? formatCurrency(toEuros(priceHtOf(cents, unit.vatRate))) : null;
          return (
            <TextField
              key={unit.kind}
              label={`${LABELS[unit.kind]} (€ TTC)`}
              name={name}
              required
              inputMode="decimal"
              autoComplete="off"
              maxLength={9}
              value={prices[unit.kind] ?? ""}
              onChange={(e) => setPrices((p) => ({ ...p, [unit.kind]: e.target.value }))}
              error={errors?.[name]}
              hint={ht ? `${HINTS[unit.kind]} Soit ${ht} HT (TVA ${formatVatRate(unit.vatRate)}).` : HINTS[unit.kind]}
            />
          );
        })}
      </Group>

      <Group
        title="Durée du contrat"
        icon={<CalendarRange className="size-4" aria-hidden />}
        description="Proposée à chaque nouveau contrat, modifiable contrat par contrat."
      >
        <TextField
          label="Durée par défaut (mois)"
          name="durationMonths"
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
          error={errors?.durationMonths}
          hint={
            Number.isInteger(monthsNumber) && monthsNumber >= 1 && monthsNumber <= 36
              ? `Le contrat court ${monthsNumber} mois à partir de la date de début prévue. Entre 1 et 36 mois.`
              : "Entre 1 et 36 mois ; 12 mois en général."
          }
        />
      </Group>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-subtle">
          {defaults.updatedAt ? (
            <>
              Modifiés le <time dateTime={defaults.updatedAt}>{formatDate(defaults.updatedAt)}</time>
              {defaults.updatedBy ? ` par ${defaults.updatedBy}` : ""}. Les contrats déjà créés gardent leurs tarifs.
            </>
          ) : (
            "Les contrats déjà créés gardent leurs tarifs."
          )}
        </p>
        <SubmitButton size="lg" pendingLabel="Enregistrement…" className="shrink-0">
          Enregistrer les tarifs
        </SubmitButton>
      </div>
    </form>
  );
}
