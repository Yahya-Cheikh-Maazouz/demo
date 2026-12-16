"use client";

import { useSyncExternalStore } from "react";

/** Desktop only (the panel shows from lg); with reduced motion the still image stays. */
const VIDEO_MEDIA = "(min-width: 64rem) and (prefers-reduced-motion: no-preference)";

const watchMedia = (onChange: () => void) => {
  const media = window.matchMedia(VIDEO_MEDIA);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

/**
 * Driving-lesson loop behind the brand panel's copy: the car on the road, then the driver's hands on
 * the wheel. Shown whole (4:3), centered, its edges melting into the panel's color; the veils keep the
 * copy readable. The still image is its first frame, so the loop starts without a jump.
 */
export function CarScene() {
  const play = useSyncExternalStore(watchMedia, () => window.matchMedia(VIDEO_MEDIA).matches, () => false);

  return (
    <div aria-hidden className="absolute inset-0 -z-10 flex items-center justify-center [container-type:size]">
      <div className="aspect-4/3 w-[min(100cqw,133.333cqh)] bg-[url(/conduite.jpg)] bg-cover transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] [mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_14%,black_86%,transparent),linear-gradient(to_bottom,transparent,black_14%,black_86%,transparent)] motion-safe:group-hover/panel:scale-[1.03]">
        {play && <video src="/conduite.mp4" autoPlay muted loop playsInline className="size-full object-cover" />}
      </div>
      <div className="absolute inset-0 bg-linear-to-b from-brand via-brand/60 via-30% to-transparent to-50%" />
      <div className="absolute inset-0 bg-linear-to-t from-brand/80 to-transparent to-20%" />
    </div>
  );
}
