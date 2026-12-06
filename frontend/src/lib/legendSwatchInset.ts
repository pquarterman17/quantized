// Where a legend swatch starts from the swatch's own ends, in SVG units: the line's stroke runs from `INSET` to `wide - INSET`
// (`LegendSample`) and a bar's box stands in the same place (`lib/barSwatch`), so a bar and a line of one legend are the same
// length. Own module: `LegendSample` is eager and `barSwatch` is the lazy marks chunk.
export const LEGEND_SWATCH_INSET = 1;
