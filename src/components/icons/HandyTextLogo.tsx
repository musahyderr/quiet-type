// Quiet Type: the wordmark, the mercury Q mark followed by "uiet type".
// (File name kept so the components that import it stay unchanged.)
import QtMark from "./QtMark";

// Product name (a brand, not translated).
const APP_NAME = "Quiet Type";
const TAIL = "uiet type";

const HandyTextLogo = ({
  width,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}) => {
  const w = width ?? 120;
  // As on the website: the mercury drop is the "Q", the rest is set in the
  // interface face, lowercase, tight against it.
  return (
    <div
      className={className}
      style={{ display: "flex", alignItems: "center", width: w }}
      role="img"
      aria-label={APP_NAME}
    >
      <QtMark size={w * 0.21} />
      <span
        aria-hidden="true"
        style={{
          marginLeft: -w * 0.012,
          fontSize: w * 0.17,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          color: "var(--color-text)",
          whiteSpace: "nowrap",
          lineHeight: 1,
        }}
      >
        {TAIL}
      </span>
    </div>
  );
};

export default HandyTextLogo;
