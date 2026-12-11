"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarDays, FileText, Search, UserRound, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateLong } from "@/lib/format";

export type GlobalStudentSearchRow = {
  id: string;
  firstName: string;
  lastName: string;
  neph: string | null;
  phone: string;
  email: string;
  nextLesson: string | null;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("fr");

const digits = (value: string) => value.replace(/\D/g, "");

function matches(row: GlobalStudentSearchRow, query: string): boolean {
  const needle = normalize(query.trim());
  if (!needle) return false;
  const text = normalize(`${row.firstName} ${row.lastName} ${row.lastName} ${row.firstName} ${row.email}`);
  if (text.includes(needle)) return true;
  const numeric = digits(needle);
  return numeric.length >= 3 && (row.neph?.includes(numeric) === true || digits(row.phone).includes(numeric));
}

function fullName(row: GlobalStudentSearchRow) {
  return `${row.firstName} ${row.lastName}`;
}

function planningHref(row: GlobalStudentSearchRow) {
  return `/gestion/planning?vue=semaine&recherche=${encodeURIComponent(fullName(row))}`;
}

function invoicesHref(row: GlobalStudentSearchRow) {
  return `/gestion/administratif/devis-factures?q=${encodeURIComponent(fullName(row))}`;
}

/** A staff-wide search with contextual shortcuts to the dossier, planning and invoices. */
export function GlobalStudentSearch({ students }: { students: GlobalStudentSearchRow[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The open list filters in place as you type (client's review): the page's own search parameter.
  const inPlaceParam = pathname.startsWith("/gestion/planning")
    ? "recherche"
    : pathname === "/gestion/eleves" || pathname === "/gestion/administratif/devis-factures"
      ? "q"
      : null;
  function filterInPlace(value: string) {
    if (!inPlaceParam) return;
    clearTimeout(typing.current);
    typing.current = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (value.trim()) params.set(inPlaceParam, value.trim());
      else params.delete(inPlaceParam);
      params.delete("page");
      const search = params.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    }, 300);
  }
  const results = useMemo(() => (query.trim() ? students.filter((student) => matches(student, query)).slice(0, 6) : []), [query, students]);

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
    setOpen(false);
    router.push(destination);
  }

  return (
    <div className="min-w-0 max-w-56 flex-1 text-ink">
      <form onSubmit={submit} role="search" className="relative w-full">
        <label htmlFor="recherche-globale-eleve" className="sr-only">
          Rechercher un élève par son nom, son NEPH ou son téléphone
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          id="recherche-globale-eleve"
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            filterInPlace(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              (event.target as HTMLInputElement).blur();
            }
          }}
          placeholder="Rechercher un élève"
          autoComplete="off"
          className={cn(
            "h-9 w-full rounded-full border border-line bg-surface pl-9 text-base text-ink outline-none transition-[border-color,box-shadow] placeholder:text-sm placeholder:text-ink-subtle focus:border-brand focus:ring-4 focus:ring-brand/15 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none",
            query ? "pr-9" : "pr-3",
          )}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setOpen(false);
              filterInPlace("");
            }}
            aria-label="Effacer la recherche"
            className="absolute top-1/2 right-0.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle hover:bg-subtle hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}

        {open && query.trim() && (
          <div className="absolute top-full right-0 z-40 mt-2 max-h-[65dvh] sm:w-md overflow-y-auto rounded-2xl max-sm:fixed max-sm:inset-x-2 max-sm:top-(--staff-bar-height) border border-line bg-surface p-2 shadow-raised">
            {results.length > 0 ? (
              <ul className="divide-y divide-line" aria-label="Élèves trouvés">
                {results.map((student) => (
                  <li key={student.id} className="p-2">
                    <div className="flex items-start gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                        <UserRound className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/gestion/eleves/${student.id}`}
                          onClick={() => setOpen(false)}
                          className="block truncate font-semibold text-ink hover:text-brand hover:underline"
                        >
                          {student.lastName} {student.firstName}
                        </Link>
                        <p className="truncate text-xs text-ink-muted">
                          {student.neph ? `NEPH ${student.neph}` : "NEPH en attente"}
                          {student.nextLesson ? ` · Prochaine leçon ${formatDateLong(student.nextLesson)}` : " · Aucune prochaine leçon"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Link
                            href={planningHref(student)}
                            onClick={() => setOpen(false)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-subtle px-2.5 text-xs font-semibold text-ink-muted hover:bg-brand-soft hover:text-brand"
                          >
                            <CalendarDays className="size-3.5" aria-hidden /> Planning
                          </Link>
                          <Link
                            href={invoicesHref(student)}
                            onClick={() => setOpen(false)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-subtle px-2.5 text-xs font-semibold text-ink-muted hover:bg-brand-soft hover:text-brand"
                          >
                            <FileText className="size-3.5" aria-hidden /> Factures
                          </Link>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-4 text-sm text-ink-muted">Aucun élève trouvé. Essayez un nom, un NEPH ou un téléphone.</p>
            )}
            {results.length > 0 && <p className={cn("border-t border-line px-3 pt-2 text-xs text-ink-subtle")}>Entrée : ouvrir la recherche · Échap : fermer</p>}
          </div>
        )}
      </form>
    </div>
  );
}
