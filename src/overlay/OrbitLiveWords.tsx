// Orbit: live words that type themselves in instead of popping in whole.
//
// Each new word is revealed left to right with a soft edge at a natural pace
// (longer words take a little longer). Words that arrive together queue up and
// type one after another, so a burst from the speech model still reads like
// writing. Each span carries data-start / data-dur (performance.now() clock) so
// the mercury bead in OrbitOrb can ride along the letters being revealed.
import React, { useRef } from "react";

const CHAR_MS = 34;
const MIN_MS = 140;
const MAX_MS = 480;
const MAX_LAG_MS = 650; // never fall further behind the speech than this

type Timing = { start: number; dur: number; mounted: number };

const split = (s: string) => s.split(/\s+/).filter(Boolean);

const OrbitLiveWords: React.FC<{ committed: string; tentative: string }> = ({
  committed,
  tentative,
}) => {
  const words: [string, "committed" | "tentative"][] = [
    ...split(committed).map((w) => [w, "committed"] as [string, "committed"]),
    ...split(tentative).map((w) => [w, "tentative"] as [string, "tentative"]),
  ];
  const timings = useRef<Timing[]>([]);
  const queueEnd = useRef(0);
  const now = performance.now();

  // A new session (or the model dropping words) starts the queue again.
  if (words.length < timings.current.length)
    timings.current = timings.current.slice(0, words.length);
  if (words.length === 0) queueEnd.current = 0;

  for (let i = timings.current.length; i < words.length; i++) {
    const start = Math.min(Math.max(now, queueEnd.current), now + MAX_LAG_MS);
    const dur = Math.min(
      MAX_MS,
      Math.max(MIN_MS, words[i][0].length * CHAR_MS),
    );
    timings.current.push({ start, dur, mounted: now });
    queueEnd.current = start + dur;
  }

  return (
    <>
      {words.map(([word, kind], i) => {
        const tm = timings.current[i];
        const style = {
          "--type-delay": `${Math.max(0, tm.start - tm.mounted)}ms`,
          "--type-dur": `${tm.dur}ms`,
        } as React.CSSProperties;
        return (
          <span
            key={i}
            className={`ow ${kind}`}
            style={style}
            data-start={tm.start}
            data-dur={tm.dur}
          >
            {word}{" "}
          </span>
        );
      })}
    </>
  );
};

export default OrbitLiveWords;
