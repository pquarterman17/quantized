// The rule's constants, the screen's copy of calc/figure_table_legend.py (one shared fixture, tests/fixtures/wire/table_legend_rule.json,
// is asserted on both sides: tableLegendRule.test.ts and tests/test_table_legend_rule.py). An auto legend that cannot clear a
// results table moves to one of these spots or shrinks through these text scales and column counts, never under the floor; then the
// table's text drops to these shares of its usual size. Loaded only by the lazy table code.

export const LEGEND_SCALES = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5] as const;
export const LEGEND_COLUMNS = [1, 2] as const;
/** The legend text's floor, in points (6.67 px). */
export const LEGEND_FLOOR_PT = 5;
export const LEGEND_FLOOR_PX = (LEGEND_FLOOR_PT * 96) / 72;
export const TABLE_TEXT_RATIOS = [0.9, 0.8] as const;
/** The export's legend `loc` names and the screen's spot keys (lib/legendObstacles `legendSpots`), in the order both try them. */
export const LEGEND_SPOTS = [
  ["upper right", "ne"], ["upper left", "nw"], ["lower right", "se"], ["lower left", "sw"],
  ["center right", "er"], ["center left", "el"], ["upper center", "nc"], ["lower center", "sc"],
] as const;
/** The share of its width a plot keeps when a table beside it is the only way not to cover a legend (0.6 is the usual share, lib/tableBeside). */
export const BESIDE_RELAXED_SHARE = 0.4;
/** Said (status line here, a warning in the export) when the table still covers part of the legend. */
export const COVERS_MESSAGE = "A results table and the legend cannot both fit inside the plot at this size: the table keeps the least-covered place and covers part of the legend. Enlarge the figure, or move or resize the table or the legend.";
