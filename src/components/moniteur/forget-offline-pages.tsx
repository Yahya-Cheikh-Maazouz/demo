"use client";

import { useEffect } from "react";
import { forgetFieldSnapshots } from "@/lib/offline/db";
import { forgetOfflinePages } from "./offline-pages";

/**
 * Rendered on /connexion, where every sign-out and every lost session lands: the instructor pages
 * saved on this device for offline use are deleted, so they never outlive the session. The local
 * databases of the Terrain view lose their planning copy and drafts too; operations not sent yet
 * (and their proofs) stay, so the instructor who signs in again sends them.
 */
export function ForgetOfflinePages() {
  useEffect(() => {
    void forgetOfflinePages();
    void forgetFieldSnapshots();
  }, []);
  return null;
}
