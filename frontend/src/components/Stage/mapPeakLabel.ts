// Where a peak's name goes beside its marker on the map canvas. It goes right of
// and above the cross, unless that would cross the plot's right edge (the colour
// bar stands there) or its top; then it goes left and / or below.

export interface PeakLabelPlace {
  align: "left" | "right";
  baseline: "top" | "bottom";
  x: number;
  y: number;
}

export function peakLabelPlace(
  sx: number,
  sy: number,
  textWidth: number,
  textHeight: number,
  rect: { x: number; y: number; w: number; h: number },
): PeakLabelPlace {
  const left = sx + 8 + textWidth > rect.x + rect.w - 2;
  const below = sy - 2 - textHeight < rect.y;
  return {
    align: left ? "right" : "left",
    baseline: below ? "top" : "bottom",
    x: left ? sx - 8 : sx + 8,
    y: below ? sy + 2 : sy - 2,
  };
}
