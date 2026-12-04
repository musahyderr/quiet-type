// Quiet Type: the app mark, the recording pill's mercury drop melted into a filled
// "Q" with a rainbow in the metal (rendered by scripts/render_brand.py; same
// artwork as the app icon).
import React from "react";
import mark from "../../assets/quiet-type-q.png";

const OrbitMark: React.FC<{ size?: number | string }> = ({ size = 24 }) => (
  <img
    src={mark}
    width={size}
    height={size}
    alt=""
    aria-hidden="true"
    draggable={false}
    style={{ display: "block", objectFit: "contain" }}
  />
);

export default OrbitMark;
