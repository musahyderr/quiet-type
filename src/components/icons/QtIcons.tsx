// Quiet Type: category icons in the orb style. Thin rounded strokes in the text
// colour, each built around a small filled orb.
import React from "react";

type P = {
  width?: number | string;
  height?: number | string;
  className?: string;
};

const Base: React.FC<P & { children: React.ReactNode }> = ({
  width = 20,
  height = 20,
  className,
  children,
}) => (
  <svg
    width={width}
    height={height}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** Talk: an orb sending out two sound ripples. */
export const TalkIcon: React.FC<P> = (p) => (
  <Base {...p}>
    <circle
      cx="8"
      cy="12"
      r="4"
      fill="currentColor"
      stroke="none"
      opacity="0.9"
    />
    <path d="M14.5 8.5a5 5 0 0 1 0 7" />
    <path d="M17.5 6a8.5 8.5 0 0 1 0 12" />
  </Base>
);

/** History: an orbit with a small orb travelling back round it. */
export const HistoryIcon: React.FC<P> = (p) => (
  <Base {...p}>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4.5v3.5h-3.5" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
  </Base>
);

/** Voices: a waveform held in a capsule. */
export const VoicesIcon: React.FC<P> = (p) => (
  <Base {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="6" />
    <path d="M8 10.5v3M11 9v6M14 10v4M17 11v2" />
  </Base>
);

/** Settings: two tracks with orb knobs set to different points. */
export const SettingsIcon: React.FC<P> = (p) => (
  <Base {...p}>
    <path d="M4 8h16M4 16h16" />
    <circle cx="9" cy="8" r="2.4" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="16" r="2.4" fill="currentColor" stroke="none" />
  </Base>
);

/** About: an orb with a small mark of information. */
export const AboutIcon: React.FC<P> = (p) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none" />
  </Base>
);
