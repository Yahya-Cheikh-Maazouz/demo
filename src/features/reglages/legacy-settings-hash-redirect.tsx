"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const SECTION_BY_HASH: Record<string, string> = {
  regles: "reservations",
  lieux: "lieux",
  identite: "identite",
  conformite: "conformite",
  "tarifs-hors-forfait": "facturation",
  formules: "facturation",
  droits: "droits",
};

/** Keep previously shared /gestion/reglages#... links opening the matching editor. */
export function LegacySettingsHashRedirect() {
  const router = useRouter();

  useEffect(() => {
    const redirect = () => {
      const url = new URL(window.location.href);
      const section = SECTION_BY_HASH[url.hash.slice(1)];
      if (!section || url.searchParams.get("section") === section) return;
      url.searchParams.set("section", section);
      router.replace(`${url.pathname}${url.search}${url.hash}`);
    };

    redirect();
    window.addEventListener("hashchange", redirect);
    return () => window.removeEventListener("hashchange", redirect);
  }, [router]);

  return null;
}
