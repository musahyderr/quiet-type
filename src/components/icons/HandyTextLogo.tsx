// Quiet Type: the wordmark, "Quiet Type" beside the mercury Q mark.
// (File name kept so the components that import it stay unchanged.)
import OrbitMark from "./OrbitMark";

// Product name (a brand, not translated).
const APP_NAME = "Quiet Type";

const HandyTextLogo = ({
  width,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}) => {
  const w = width ?? 120;
  return (
    <div
      className={className}
      style={{ display: "flex", alignItems: "center", gap: w * 0.07, width: w }}
      aria-label={APP_NAME}
    >
      <OrbitMark size={w * 0.24} />
      <span
        style={{
          fontSize: w * 0.19,
          fontWeight: 400,
          fontFamily: '"Instrument Serif", Georgia, serif',
          letterSpacing: "0",
          color: "var(--color-text)",
          whiteSpace: "nowrap",
        }}
      >
        {APP_NAME}
      </span>
    </div>
  );
};

export default HandyTextLogo;
