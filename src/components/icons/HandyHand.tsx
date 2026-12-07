// Quiet Type: replaces Handy's hand mark with the Quiet Type orb.
// (File name kept so the components that import it stay unchanged.)
import QtMark from "./QtMark";

const HandyHand = ({
  width,
  height,
}: {
  width?: number | string;
  height?: number | string;
  // The sidebar passes a className for its icons; the mark ignores it.
  className?: string;
}) => <QtMark size={width ?? height ?? 24} />;

export default HandyHand;
