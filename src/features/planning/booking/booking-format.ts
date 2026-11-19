// Small display helpers of section 1 « Réserver une leçon », on top of src/lib/format.ts. Pure.

import { formatDateLong } from "@/lib/format";
import type { Instructor } from "@/lib/types";

/** Calendar day "2026-11-16" as an instant safe to format in Paris (noon UTC is the same day there). */
export const noon = (key: string) => `${key}T12:00:00.000Z`;

/** "lundi 16 novembre", for use inside a sentence. */
export const dayLabel = (key: string) => formatDateLong(noon(key)).toLowerCase();

/** "Sophie Laurent" */
export const fullName = (person: Pick<Instructor, "firstName" | "lastName">) => `${person.firstName} ${person.lastName}`;
