"use client";

import { useEffect, useState } from "react";

/** Decorative, top-facing car that travels up the road on the sign-in brand panel. */
export function DrivingCar() {
  const [motionAllowed, setMotionAllowed] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setMotionAllowed(!preference.matches);

    updateMotionPreference();
    preference.addEventListener("change", updateMotionPreference);
    return () => preference.removeEventListener("change", updateMotionPreference);
  }, []);

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 800 560"
      preserveAspectRatio="xMaxYMax slice"
      className="pointer-events-none absolute right-0 bottom-0 h-[48%] w-[82%] overflow-visible opacity-90 [mask-image:linear-gradient(to_top,black,transparent_96%)]"
    >
      <defs>
        <linearGradient id="auth-car-paint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5fff9" />
          <stop offset="0.34" stopColor="#c8f6e8" />
          <stop offset="0.7" stopColor="#5dcab1" />
          <stop offset="1" stopColor="#137f75" />
        </linearGradient>
        <linearGradient id="auth-car-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9fff7" />
          <stop offset="0.42" stopColor="#78cfc1" />
          <stop offset="1" stopColor="#155c59" />
        </linearGradient>
        <linearGradient id="auth-car-roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#a5e9d8" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <g transform={motionAllowed ? undefined : "translate(568 505)"} opacity={0.88}>
        {motionAllowed && (
          <animateMotion
            path="M568 505C563 405 552 310 550 222S568 78 600 14"
            dur="20s"
            rotate="0"
            repeatCount="indefinite"
          />
        )}

        {/* Front is at the top of the drawing, matching the road's upward direction. */}
        <ellipse cx="2" cy="4" rx="28" ry="42" fill="#042b28" opacity="0.34" />
        <rect x="-23" y="-29" width="9" height="19" rx="4" fill="#102f2c" />
        <rect x="17" y="-29" width="9" height="19" rx="4" fill="#102f2c" />
        <rect x="-23" y="17" width="9" height="19" rx="4" fill="#102f2c" />
        <rect x="17" y="17" width="9" height="19" rx="4" fill="#102f2c" />
        <path
          d="M-13-39Q-8-44 0-44H8Q18-43 22-34L27-23V24Q25 37 16 42L8 46H-8L-17 41Q-25 35-27 24V-22L-22-34Q-19-39-13-39Z"
          fill="#0a514b"
          opacity="0.7"
          transform="translate(1 3)"
        />
        <path
          d="M-13-40Q-8-45 0-45H8Q18-44 22-35L27-24V23Q25 36 16 41L8 45H-8L-17 40Q-25 34-27 23V-23L-22-35Q-19-40-13-40Z"
          fill="url(#auth-car-paint)"
          stroke="#effff8"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M-18-32Q-15-38-8-39H7Q15-38 18-31L21-24H-21Z"
          fill="url(#auth-car-glass)"
          stroke="#f4fffb"
          strokeOpacity="0.65"
          strokeWidth="0.9"
        />
        <path
          d="M-21 18H21V25Q19 33 13 37L8 39H-8L-13 36Q-19 32-21 25Z"
          fill="url(#auth-car-glass)"
          stroke="#f4fffb"
          strokeOpacity="0.65"
          strokeWidth="0.9"
        />
        <path d="M-16-32Q-12-37-6-37H7Q13-36 16-31" fill="none" stroke="url(#auth-car-roof)" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M-21-21H21M-21 15H21" fill="none" stroke="#f3fff9" strokeOpacity="0.72" strokeWidth="1.2" />
        <path d="M-18-3H18M-18 2H18" fill="none" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M-13-43H-6M7-43H14" fill="none" stroke="#fff4ce" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M-13 42H-7M7 42H13" fill="none" stroke="#f5a6a0" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M-22-27l3-7M22-27l-3-7" fill="none" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1" strokeLinecap="round" />
      </g>
    </svg>
  );
}
