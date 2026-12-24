"use client";

import { BadgeCheck, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatFileSize } from "@/lib/format";
import type { SchoolCertification } from "@/lib/types";
import { INITIAL_IDENTITY_STATE, type IdentityActionState } from "./identite-action-state";
import { addLabelAction, logoAction, removeLabelAction } from "./identite-actions";
import { LABEL_IMAGE_MAX_BYTES, LOGO_MAX_BYTES, LOGO_TYPES } from "./identite-meta";

/** Checks a chosen image before sending it (the API checks its real content again). */
export function checkFile(file: File | undefined, maxBytes: number): string | null {
  if (!file) return null;
  if (!LOGO_TYPES.includes(file.type)) return "Choisissez une image PNG, JPG ou WebP.";
  if (file.size > maxBytes) return `Cette image fait ${formatFileSize(file.size)} : ${formatFileSize(maxBytes)} au plus.`;
  return null;
}

/** Local preview URL of a chosen file: the previous one is revoked on change and on unmount. */
function usePreview(): [string | null, (file: File | null) => void] {
  const [url, setUrl] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
    },
    [],
  );
  function set(file: File | null) {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = file ? URL.createObjectURL(file) : null;
    setUrl(current.current);
  }
  return [url, set];
}

/** The visible "Choisir une image" button of a visually hidden file input (its previous sibling). */
function FileChooser({ htmlFor, fileName }: { htmlFor: string; fileName: string | null }) {
  return (
    <>
      <label
        htmlFor={htmlFor}
        className={cn(
          buttonStyles({ variant: "secondary" }),
          "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand",
        )}
      >
        <ImagePlus className="size-4" aria-hidden />
        Choisir une image
      </label>
      <span className="min-w-0 truncate text-sm text-ink-muted">{fileName ?? "Aucun fichier choisi"}</span>
    </>
  );
}

function Message({ state }: { state: IdentityActionState }) {
  if (state.status === "success") return <Alert tone="success">{state.message}</Alert>;
  if (state.status === "error" && state.code !== "champs")
    return (
      <Alert tone="danger" role="alert">
        {state.message}
      </Alert>
    );
  return null;
}

/** The logo printed at the top of the documents: upload with a preview, or remove. */
export function LogoForm({ logoUrl, initials }: { logoUrl: string | null; initials: string }) {
  const [state, formAction] = useActionState(logoAction, INITIAL_IDENTITY_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusAfterError(formRef, state);
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preview, setPreview] = usePreview();
  const error = localError ?? (state.status === "error" ? state.fieldErrors?.logo : undefined);

  // Every submit remounts the form (key), which empties its file input: forget the chosen file
  // too, so the button and the preview never refer to a file that is no longer there. After a
  // success the new logo comes from the school's route.
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    setFile(null);
    setLocalError(null);
  }
  const local = file ? preview : null;
  const shown = local ?? logoUrl;
  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-4">
      <Message state={state} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-24 w-full shrink-0 items-center justify-center rounded-2xl border border-dashed border-line-strong bg-subtle/60 p-3 sm:w-48">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview or the school's own route
            <img src={shown} alt={local ? "Aperçu du nouveau logo" : "Logo actuel"} className="max-h-full max-w-full object-contain" />
          ) : (
            <span
              className="flex size-14 items-center justify-center rounded-2xl bg-brand text-lg font-extrabold text-on-brand"
              aria-label="Pas de logo : les initiales sont imprimées"
            >
              {initials}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <label htmlFor={inputId} className="text-sm font-semibold text-ink">
            Fichier du logo
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              id={inputId}
              type="file"
              name="logo"
              accept={LOGO_TYPES.join(",")}
              aria-describedby={`${inputId}-hint${error ? ` ${inputId}-error` : ""}`}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                const problem = checkFile(chosen, LOGO_MAX_BYTES);
                setLocalError(problem);
                setFile(chosen && !problem ? chosen : null);
                setPreview(chosen && !problem ? chosen : null);
              }}
              className="peer sr-only"
            />
            <FileChooser htmlFor={inputId} fileName={file?.name ?? null} />
          </div>
          {error && (
            <p id={`${inputId}-error`} className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <p id={`${inputId}-hint`} className="text-sm text-ink-subtle">
            PNG, JPG ou WebP, 500 Ko au plus. Un fond transparent rend mieux à l&apos;impression.
          </p>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {logoUrl && !file && (
          <SubmitButton
            name="intent"
            value="retirer"
            variant="danger-ghost"
            icon={<Trash2 className="size-4" aria-hidden />}
            pendingLabel="Retrait…"
          >
            Retirer le logo
          </SubmitButton>
        )}
        <SubmitButton
          name="intent"
          value="envoyer"
          variant="secondary"
          icon={<Upload className="size-4" aria-hidden />}
          disabled={!file}
          pendingLabel="Envoi…"
        >
          Enregistrer le logo
        </SubmitButton>
      </div>
    </form>
  );
}

/** Labels and certifications printed at the bottom of the documents (text badges, optional images). */
export function LabelsForm({ certifications }: { certifications: SchoolCertification[] }) {
  const [removeState, removeAction] = useActionState(removeLabelAction, INITIAL_IDENTITY_STATE);
  const [addState, addAction] = useActionState(addLabelAction, INITIAL_IDENTITY_STATE);
  const addRef = useRef<HTMLFormElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  useFocusAfterError(addRef, addState);
  const [label, setLabel] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const imageId = useId();
  const listId = useId();

  // Every submit remounts the form (key), which empties its file input: forget the file name too.
  const [handled, setHandled] = useState(addState);
  if (addState !== handled) {
    setHandled(addState);
    setImageName(null);
    setImageError(null);
    if (addState.status === "success") {
      setLabel("");
      setAdding(false);
    }
  }
  // Added or removed: the button that was used is gone, put the focus back on "Ajouter…".
  useEffect(() => {
    if (addState.status === "success") openRef.current?.focus();
  }, [addState]);
  useEffect(() => {
    if (removeState.status === "success") openRef.current?.focus();
  }, [removeState]);

  const errors = addState.status === "error" ? addState.fieldErrors : undefined;
  const fileError = imageError ?? errors?.image;
  const full = certifications.length >= 8;

  return (
    <div className="space-y-4">
      <Message state={removeState} />
      {certifications.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-ink-muted">
          Aucun label pour l&apos;instant. Ajoutez par exemple « Certifiée Qualiopi ».
        </p>
      ) : (
        <form action={removeAction}>
          <ul id={listId} aria-label="Labels imprimés en bas des documents" className="flex flex-wrap gap-2">
            {certifications.map((c) => (
              <li
                key={c.id}
                className="flex min-h-12 items-center gap-2 rounded-full border border-line-strong bg-surface py-0.5 pr-0.5 pl-3 text-sm font-semibold text-ink"
              >
                {c.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the school's own route
                  <img src={c.imageUrl} alt="" className="h-6 w-auto max-w-16 object-contain" />
                ) : (
                  <BadgeCheck className="size-4 shrink-0 text-brand" aria-hidden />
                )}
                <span className="min-w-0">{c.label}</span>
                <SubmitButton
                  name="id"
                  value={c.id}
                  variant="ghost"
                  size="sm"
                  className="size-11 shrink-0 rounded-full p-0 hover:bg-danger-soft hover:text-danger"
                  aria-label={`Retirer « ${c.label} »`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </SubmitButton>
              </li>
            ))}
          </ul>
        </form>
      )}

      {addState.status === "success" && <Alert tone="success">{addState.message}</Alert>}
      {adding ? (
        <form ref={addRef} key={addState.attempt ?? 0} action={addAction} noValidate className="space-y-4 rounded-2xl bg-subtle/70 p-4">
          {addState.status === "error" && addState.code !== "champs" && (
            <Alert tone="danger" role="alert">
              {addState.message}
            </Alert>
          )}
          <TextField
            label="Libellé"
            name="label"
            required
            maxLength={80}
            autoComplete="off"
            placeholder="Certifiée Qualiopi"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            error={errors?.label}
          />
          <div className="space-y-1.5">
            <label htmlFor={imageId} className="text-sm font-semibold text-ink">
              Image du label <span className="font-normal text-ink-subtle">(facultatif)</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id={imageId}
                type="file"
                name="image"
                accept={LOGO_TYPES.join(",")}
                aria-describedby={`${imageId}-hint${fileError ? ` ${imageId}-error` : ""}`}
                aria-invalid={fileError ? true : undefined}
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  const problem = checkFile(chosen, LABEL_IMAGE_MAX_BYTES);
                  setImageError(problem);
                  setImageName(chosen && !problem ? chosen.name : null);
                  if (problem) e.target.value = "";
                }}
                className="peer sr-only"
              />
              <FileChooser htmlFor={imageId} fileName={imageName} />
            </div>
            {fileError && (
              <p id={`${imageId}-error`} className="text-sm font-medium text-danger">
                {fileError}
              </p>
            )}
            <p id={`${imageId}-hint`} className="text-sm text-ink-subtle">
              Sans image, le libellé est imprimé comme un badge. PNG, JPG ou WebP, 300 Ko au plus.
            </p>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="ghost"
              onClick={() => {
                setAdding(false);
                requestAnimationFrame(() => openRef.current?.focus());
              }}
            >
              Annuler
            </Button>
            <SubmitButton icon={<Plus className="size-4" aria-hidden />} pendingLabel="Ajout…">
              Ajouter le label
            </SubmitButton>
          </div>
        </form>
      ) : (
        <Button
          ref={openRef}
          variant="secondary"
          onClick={() => {
            setAdding(true);
            requestAnimationFrame(() => addRef.current?.querySelector("input")?.focus());
          }}
          disabled={full}
          icon={<ImagePlus className="size-4" aria-hidden />}
        >
          {full ? "8 labels au plus" : "Ajouter un label ou une certification"}
        </Button>
      )}
    </div>
  );
}
