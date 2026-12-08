// Quiet Type: the onboarding companion is the app's own Q mark (file name kept so
// the components that import it stay unchanged). A soft shadow sits under it so
// it reads as floating, and the theme's colours glow faintly behind it.
import React, { useId } from "react";
import mark from "../../assets/quiet-type-q.png";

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
        <radialGradient id={`s${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`g${id}`} cx="50%" cy="50%" r="50%">
          <stop
            offset="0"
            stopColor="var(--qt-a-models, #8e68de)"
            stopOpacity="0.35"
          />
          <stop
            offset="1"
            stopColor="var(--qt-a-models, #8e68de)"
            stopOpacity="0"
          />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="118" rx="34" ry="7" fill={`url(#s${id})`} />
      <circle cx="60" cy="58" r="58" fill={`url(#g${id})`} />
      <image href={mark} x="8" y="6" width="104" height="104" />
    </svg>
  );
};

export default HandyMascot;
