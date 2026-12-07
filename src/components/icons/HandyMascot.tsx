// Quiet Type: the onboarding companion is the mercury orb (file name kept so the
// components that import it stay unchanged).
import React, { useId } from "react";

const HandyMascot = ({ className = "" }: { className?: string }) => {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className={className}
      viewBox="0 0 120 130"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`b${id}`} cx="38%" cy="32%" r="72%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.3" stopColor="#e6e8ee" />
          <stop offset="0.66" stopColor="#9da1ad" />
          <stop offset="1" stopColor="#3a3d46" />
        </radialGradient>
        <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4e70e2" />
          <stop offset="0.3" stopColor="#8e68de" />
          <stop offset="0.55" stopColor="#d668a8" />
          <stop offset="0.8" stopColor="#ecba68" />
          <stop offset="1" stopColor="#5cc4b0" />
        </linearGradient>
        <radialGradient id={`s${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="118" rx="38" ry="8" fill={`url(#s${id})`} />
      <circle cx="60" cy="58" r="50" fill={`url(#r${id})`} />
      <circle cx="60" cy="58" r="44" fill={`url(#b${id})`} />
      <ellipse cx="45" cy="38" rx="13" ry="8" fill="#ffffff" opacity="0.85" />
    </svg>
  );
};

export default HandyMascot;
