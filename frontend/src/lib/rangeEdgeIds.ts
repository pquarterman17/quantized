// Ids of the screen-only range edge lines every range tool draws (store/rangeEdges). Apart from the lazy chunks that
// draw and drag them so the eager plot options (uplotOpts) can name them without importing either.

/** Id prefix of the range edge lines: never picked as the user's own reference lines. */
export const RANGE_EDGE_PREFIX = "__fit-range-";
/** The two edges of an X range (`lo` / `hi`); the ends of a ROW range (`rows-lo` / `rows-hi`) have no X position of
 *  their own, so they are drawn but never dragged. */
export const RANGE_EDGE_LO = `${RANGE_EDGE_PREFIX}lo`;
export const RANGE_EDGE_HI = `${RANGE_EDGE_PREFIX}hi`;

/** Id prefix of the reference lines an Origin apply creates (lib/originRefLines): the page's own, silent when out of range. */
export const FIGURE_REF_PREFIX = "figref-";
