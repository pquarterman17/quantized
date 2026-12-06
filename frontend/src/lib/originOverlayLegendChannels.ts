// Which overlay column each plot of the MAIN layer is, for the legend boxes of an Origin layer (`originLegendBoxes`). An overlay holds one
// column per curve in curve order, and a double-Y page appends the right layer's columns AFTER the main layer's, so the main layer's plot p
// is column p whenever its columns are exactly the ones before the right layer's. Anything else (a curve that did not bind, a top-X
// layer's columns) is not proven: no map, and the boxes stay merged in one legend, never half of them.

export function overlayLegendChannels(columns: number, rightColumns: number, mainCurves: number | undefined): Record<number, number> | undefined {
  const main = columns - rightColumns;
  if (mainCurves === undefined || main !== mainCurves || main < 1) return undefined;
  return Object.fromEntries(Array.from({ length: main }, (_, i) => [i, i]));
}
