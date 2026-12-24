"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { FileText, Search, UserRound, X } from "lucide-react";
import { searchStudentsAction } from "@/features/relances/actions";
import type { StudentSuggestion } from "@/lib/api/dossier";
import { cn } from "@/lib/cn";

/**
 * A staff-wide search by name, phone or NEPH. The server searches and answers with names only: no
 * number reaches the browser. A result opens the file; « Factures » opens its financial documents.
 */
export function GlobalStudentSearch({ showInvoices }: { showInvoices: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; results: StudentSuggestion[] } | null>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The open list filters in place as you type (client's review): the page's own search parameter.
  const inPlaceParam = pathname.startsWith("/gestion/planning")
    ? "recherche"
    : pathname === "/gestion/eleves" || pathname === "/gestion/administratif/devis-factures"
      ? "q"
      : null;

  function filterInPlace(value: string) {
    if (!inPlaceParam) return;
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(inPlaceParam, value);
    else params.delete(inPlaceParam);
    params.delete("page");
    const search = params.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  }

  function type(value: string) {
    setQuery(value);
    const q = value.trim();
    setOpen(q !== "");
    clearTimeout(typing.current);
    typing.current = setTimeout(() => {
      filterInPlace(q);
      if (q.length < 2) return setFound(null);
      // An answer that arrives late is dropped by the comparison with the text typed since.
      searchStudentsAction(q).then((results) => setFound({ q, results }), () => setFound({ q, results: [] }));
    }, 250);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    const encoded = encodeURIComponent(value);
    const destination = pathname.includes("/planning")
      ? `/gestion/planning?vue=semaine&recherche=${encoded}`
      : pathname.includes("/devis-factures")
        ? `/gestion/administratif/devis-factures?q=${encoded}`
        : `/gestion/eleves?q=${encoded}`;
    clearTimeout(typing.current);
    setOpen(false);
    router.push(destination);
  }

  const results = found?.q === query.trim() ? found.results : null;

  return (
    <div className="min-w-0 max-w-56 flex-1 text-ink">
      <form onSubmit={submit} role="search" className="relative w-full">
        <label htmlFor="recherche-globale-eleve" className="sr-only">
          Rechercher un élève par son nom, son téléphone ou son NEPH
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          id="recherche-globale-eleve"
          type="search"
          value={query}
          onChange={(event) => type(event.target.value)}
          onFocus={() => setOpen(query.trim() !== "")}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              (event.target as HTMLInputElement).blur();
            }
          }}
          placeholder="Nom, téléphone, NEPH"
          autoComplete="off"
          className={cn(
            "h-9 w-full rounded-full border border-line bg-surface pl-9 text-base text-ink outline-none transition-[border-color,box-shadow] placeholder:text-sm placeholder:text-ink-subtle focus:border-brand focus:ring-4 focus:ring-brand/15 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none",
            query ? "pr-9" : "pr-3",
          )}
        />
        {query && (
          <button
            type="button"
            onClick={() => type("")}
            aria-label="Effacer la recherche"
            className="absolute top-1/2 right-0.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle hover:bg-subtle hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}

        {open && (
          <div className="absolute top-full right-0 z-40 mt-2 max-h-[65dvh] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-raised max-sm:fixed max-sm:inset-x-2 max-sm:top-(--staff-bar-height) sm:w-80">
            {results && results.length > 0 ? (
              <ul aria-label="Élèves trouvés">
                {results.map((student) => (
                  <li key={student.id} className="flex items-center gap-1 rounded-lg hover:bg-subtle">
                    <Link
                      href={student.prospect ? `/gestion/eleves/nouveau?prospect=${encodeURIComponent(student.id)}` : `/gestion/eleves/${student.id}`}
                      onClick={() => setOpen(false)}
                      className="flex min-h-(--button-height) min-w-0 flex-1 items-center gap-2.5 px-2 text-sm font-semibold text-ink hover:text-brand"
                    >
                      <UserRound className="size-4 shrink-0 text-brand" aria-hidden />
                      <span className="truncate">{student.name}{student.prospect && <span className="font-normal text-ink-subtle"> · Prospect</span>}</span>
                    </Link>
                    {showInvoices && !student.prospect && (
                      <Link
                        href={`/gestion/eleves/${student.id}?onglet=finances`}
                        onClick={() => setOpen(false)}
                        aria-label={`Factures de ${student.name}`}
                        className="mr-1 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-ink-muted hover:bg-brand-soft hover:text-brand"
                      >
                        <FileText className="size-3.5" aria-hidden /> Factures
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="px-2 py-2.5 text-sm text-ink-muted">
                {query.trim().length < 2 ? "Tapez au moins 2 caractères." : results ? "Aucun élève trouvé." : "Recherche…"}
              </p>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
