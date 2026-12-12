"use client";

import { Fragment, useActionState, useEffect, useId, useRef, useState } from "react";
import { CircleAlert, History, Info } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { ROLE_RIGHT_GROUPS } from "@/lib/permissions";
import type { Permission, PlanningRoleMatrix } from "@/lib/types";
import { saveRolePermissionsAction } from "./permissions-actions";
import { INITIAL_ROLE_PERMISSIONS_STATE, type RolePermissionsState } from "./permissions-state";

type Role = "gerant" | "assistante";
type PermissionGroup = (typeof ROLE_RIGHT_GROUPS)[number]["group"];
type Values = Record<Role, Permission[]>;

const ROLES: Array<{ key: Role; label: string; short: string }> = [
  { key: "gerant", label: "Gérant", short: "Gérant" },
  { key: "assistante", label: "Assistante (secrétariat)", short: "Assistante" },
];

const KEEP_VIEW = "Le gérant garde toujours l'accès au planning : laissez « Consulter » coché pour lui.";
const VIEW: Permission = "planning.voir";

function valuesOf(matrix: PlanningRoleMatrix): Values {
  return {
    gerant: matrix.rows.filter((r) => r.gerant).map((r) => r.key),
    assistante: matrix.rows.filter((r) => r.assistante).map((r) => r.key),
  };
}

/** Number of boxes that differ from the saved matrix. */
function changesBetween(values: Values, saved: PlanningRoleMatrix): number {
  let count = 0;
  for (const row of saved.rows) {
    for (const role of ["gerant", "assistante"] as const) if (values[role].includes(row.key) !== row[role]) count += 1;
  }
  return count;
}

/**
 * Settings permissions are edited one module at a time; hidden inputs retain every other group's
 * current choices when the form is saved. The gérant cannot lose « Consulter » the planning.
 */
export function PermissionsForm({ matrix }: { matrix: PlanningRoleMatrix }) {
  const [values, setValues] = useState<Values>(() => valuesOf(matrix));
  const [activeGroup, setActiveGroup] = useState<PermissionGroup>("planning");
  const [state, formAction] = useActionState(async (previous: RolePermissionsState, formData: FormData) => {
    const attempt = (previous.attempt ?? 0) + 1;
    if (!formData.getAll("gerant").includes(VIEW)) {
      return { status: "error" as const, code: "invalide", message: "Vérifiez les droits signalés.", fieldErrors: { "gerant.planning.voir": KEEP_VIEW }, attempt };
    }
    return saveRolePermissionsAction(previous, formData);
  }, INITIAL_ROLE_PERMISSIONS_STATE);
  const attempt = state.attempt ?? 0;
  const saved = state.status === "success" && state.matrix ? state.matrix : matrix;
  const changes = changesBetween(values, saved);

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "error") return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? alertRef.current)?.focus();
  }, [state]);

  const ids = { error: useId(), status: useId(), heading: useId() };
  const groups = ROLE_RIGHT_GROUPS.map((g) => ({ ...g, rows: matrix.rows.filter((row) => row.group === g.group) })).filter((g) => g.rows.length > 0);
  const activeGroupData = groups.find((group) => group.group === activeGroup) ?? groups[0];
  const hiddenRows = groups.flatMap((group) => group.rows.filter((row) => row.group !== activeGroupData?.group));
  const gerantLosesView = !values.gerant.includes(VIEW);
  const viewError = gerantLosesView ? KEEP_VIEW : undefined;
  const assistanteWithoutView = !values.assistante.includes(VIEW) && values.assistante.length > 0;
  const generalError = state.status === "error" && !state.fieldErrors?.["gerant.planning.voir"] ? state.message : null;

  function toggle(role: Role, key: Permission, on: boolean) {
    setValues((current) => ({
      ...current,
      [role]: on ? [...new Set([...current[role], key])] : current[role].filter((k) => k !== key),
    }));
  }

  return (
    <form ref={formRef} key={attempt} action={formAction} noValidate className="space-y-5">
      <Alert tone="info" icon={Info} title="Les droits sont vérifiés à chaque action">
        <p>
          Le serveur contrôle ces droits à chaque demande, quel que soit le point d&apos;entrée : un droit retiré est refusé dès l&apos;action
          suivante, même sur une page déjà ouverte. Les deux profils ont les mêmes droits à l&apos;ouverture de l&apos;auto-école.
        </p>
        <p className="mt-1">
          Un droit peut encore être ouvert ou fermé pour une personne précise : cet ajustement individuel s&apos;applique par-dessus les
          réglages de son profil.
        </p>
      </Alert>

      {state.status === "success" && (
        <Alert tone="success" title={state.message ?? "Droits enregistrés."}>
          Ils s&apos;appliquent dès maintenant à toutes les personnes de chaque profil.
        </Alert>
      )}
      {generalError && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="danger" role="alert" title="Les droits n'ont pas été enregistrés.">
            {generalError}
          </Alert>
        </div>
      )}

      <div role="group" aria-label="Choisir le module de permissions" className="flex flex-wrap gap-2">
        {groups.map((group) => (
          <button
            key={group.group}
            type="button"
            aria-pressed={activeGroupData?.group === group.group}
            disabled={gerantLosesView && group.group !== "planning"}
            title={gerantLosesView && group.group !== "planning" ? "Rétablissez le droit Consulter du gérant pour changer de module." : undefined}
            onClick={() => setActiveGroup(group.group)}
            className={cn(
              "inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-45",
              activeGroupData?.group === group.group
                ? "border-brand/40 bg-brand-soft text-brand"
                : "border-line-strong bg-surface text-ink-muted hover:bg-subtle",
            )}
          >
            {group.title}
            <span className="rounded-full bg-surface/80 px-2 py-0.5 text-xs tabular-nums">{group.rows.length}</span>
          </button>
        ))}
      </div>

      {activeGroupData && (
        <div key={activeGroupData.group} className="overflow-hidden rounded-2xl border border-line">
          <div className="border-b border-line bg-subtle/60 px-3.5 py-3 sm:px-4">
            <h3 id={`${ids.heading}-${activeGroupData.group}`} className="eyebrow">
              {activeGroupData.title}
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">{activeGroupData.hint}</p>
          </div>
          {/* Column titles for sighted users on wide screens; each checkbox carries its own full label. */}
          <div aria-hidden className="hidden border-b border-line px-4 py-2.5 text-sm font-semibold text-ink-muted sm:grid sm:grid-cols-[1fr_6rem_9rem] sm:gap-3">
            <span>Droit</span>
            {ROLES.map((role) => (
              <span key={role.key} className="text-center">
                {role.label}
              </span>
            ))}
          </div>
          <ul aria-labelledby={`${ids.heading}-${activeGroupData.group}`} className="divide-y divide-line text-sm">
            {activeGroupData.rows.map((row) => {
              const isView = row.key === VIEW;
              return (
                <li key={row.key} className="grid gap-2.5 px-3.5 py-3 sm:grid-cols-[1fr_6rem_9rem] sm:items-start sm:gap-3 sm:px-4">
                  <div>
                    <p className="font-semibold text-ink">{row.label}</p>
                    <p className="mt-0.5 text-ink-muted">{row.description}</p>
                    {isView && viewError && (
                      <p id={ids.error} className="mt-1.5 flex items-start gap-1.5 font-medium text-danger">
                        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {viewError}
                      </p>
                    )}
                    {isView && assistanteWithoutView && (
                      <p className="mt-1.5 flex items-start gap-1.5 font-medium text-warning">
                        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        Sans « Consulter », l&apos;assistante n&apos;ouvre plus le planning : ses autres droits du planning restent sans effet.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:contents">
                    {ROLES.map((role) => {
                      const checked = values[role.key].includes(row.key);
                      const invalid = isView && role.key === "gerant" && Boolean(viewError);
                      return (
                        <label
                          key={role.key}
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 transition-colors hover:bg-subtle",
                            "sm:justify-center sm:px-0",
                            "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
                            invalid ? "border-danger" : "border-line sm:border-transparent",
                          )}
                        >
                          <input
                            type="checkbox"
                            name={role.key}
                            value={row.key}
                            checked={checked}
                            onChange={(event) => toggle(role.key, row.key, event.target.checked)}
                            aria-invalid={invalid || undefined}
                            aria-describedby={invalid ? ids.error : undefined}
                            className="size-5 shrink-0 accent-brand"
                          />
                          <span className="font-semibold text-ink sm:sr-only">{role.short}</span>
                          <span className="sr-only">
                            {role.key === "assistante" ? " (secrétariat)" : ""} : {row.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {hiddenRows.map((row) => (
        <Fragment key={row.key}>
          {values.gerant.includes(row.key) && <input type="hidden" name="gerant" value={row.key} />}
          {values.assistante.includes(row.key) && <input type="hidden" name="assistante" value={row.key} />}
        </Fragment>
      ))}

      <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5 text-sm text-ink-muted">
          <p className="flex items-start gap-1.5">
            <History className="mt-0.5 size-4 shrink-0" aria-hidden />
            {saved.updatedBy && saved.updatedAt
              ? `Modifié par ${saved.updatedBy} le ${formatDate(saved.updatedAt)} à ${formatTime(saved.updatedAt)}.`
              : "Réglages par défaut : mêmes droits pour le gérant et l'assistante."}
          </p>
          <p id={ids.status} aria-live="polite" className={cn(changes > 0 && "font-semibold text-warning")}>
            {changes > 0 ? `${changes} modification${changes > 1 ? "s" : ""} non enregistrée${changes > 1 ? "s" : ""}.` : ""}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {changes > 0 && (
            <Button variant="ghost" onClick={() => setValues(valuesOf(saved))}>
              Annuler les modifications
            </Button>
          )}
          <SubmitButton pendingLabel="Enregistrement…" aria-describedby={ids.status}>
            Enregistrer
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
