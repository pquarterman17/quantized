// Which overlay column each plot of the MAIN layer is, for the legend boxes of an Origin layer (`originLegendBoxes`). An overlay holds one
// column per curve in curve order, and a double-Y page appends the right layer's columns AFTER the main layer's, so the main layer's plot p
// is column p whenever its columns are exactly the ones before the right layer's. Anything else (a curve that did not bind, a top-X
// layer's columns) is not proven: no map, and the boxes stay merged in one legend, never half of them.

export function overlayLegendChannels(columns: number, rightColumns: number, mainCurves: number | undefined): Record<number, number> | undefined {
  const main = columns - rightColumns;
  if (mainCurves === undefined || main !== mainCurves || main < 1) return undefined;
  return Object.fromEntries(Array.from({ length: main }, (_, i) => [i, i]));
}

/** The legend state of a layer whose boxes were told apart, with the right layer's columns left out of its legends when that layer names
 *  none of its own (Raman `Graph2`: the green curve is named by a note, and Origin lists it in no legend). A state with merged boxes is returned as it was. */
export function withoutUnnamedRight<T extends { moreLegends?: unknown; legendLook?: { hide?: number[] } | undefined }>(
  state: T,
  rightColumns: readonly number[],
  rightNamesItsPlots: boolean,
): T {
  if (!state.moreLegends || rightNamesItsPlots || !rightColumns.length) return state;
  return { ...state, legendLook: { ...state.legendLook, hide: [...new Set([...(state.legendLook?.hide ?? []), ...rightColumns])] } };
}
