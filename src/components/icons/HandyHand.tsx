// Orbit: replaces Handy's hand mark with the Orbit orb.
// (File name kept so the components that import it stay unchanged.)
import OrbitMark from "./OrbitMark";

const HandyHand = ({
  width,
  height,
}: {
  width?: number | string;
  height?: number | string;
  // The sidebar passes a className for its icons; the mark ignores it.
  className?: string;
}) => <OrbitMark size={width ?? height ?? 24} />;

export default HandyHand;
