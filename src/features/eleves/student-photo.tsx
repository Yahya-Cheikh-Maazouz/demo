import { cn } from "@/lib/cn";

/** The profile photo, or the initials. Always next to the name: nothing to read out. */
export function StudentPhoto({ src, initials, className }: { src: string | null; initials: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- local preview or a private route
    <img src={src} alt="" className={cn("shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full", className)}>{initials}</span>
  );
}
