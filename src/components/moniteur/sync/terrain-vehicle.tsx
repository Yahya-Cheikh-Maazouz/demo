"use client";

import { useFieldSnapshot, useSync } from "./use-sync";

/**
 * « Clio V · GH-482-TK »: the instructor's vehicle from the tablet's copy (InstructorProfile), for
 * the Terrain header (M9). Nothing in the Bureau view (engine paused) or before a first sync.
 */
export function TerrainVehicle({ className }: { className?: string }) {
  const sync = useSync();
  const { snapshot } = useFieldSnapshot();
  const vehicle = snapshot?.profile.vehicle;
  if (!sync.available || !vehicle) return null;
  return (
    <span className={className}>
      <span className="sr-only">Véhicule : </span>
      {vehicle.label} · {vehicle.plate}
    </span>
  );
}
