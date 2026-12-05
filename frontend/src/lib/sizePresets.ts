// The common values offered under a size or width box (components/primitives/SizeCombo.tsx), in points. A box takes any number
// in its own range; the list is only a shortcut. One list per KIND of quantity so the same quantity offers the same values
// everywhere (a title size, a legend size and a note size all read FONT).

export const SIZE_PRESETS = {
  /** Font sizes. */
  font: [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72],
  /** Line, edge, frame, axis and grid widths. */
  line: [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6],
  /** Symbol sizes. */
  symbol: [3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 20, 24],
  /** Tick lengths. */
  tick: [2, 3, 4, 5, 6, 8, 10],
  /** Error-bar cap widths (a cap is a short stroke: half a symbol at most). */
  cap: [0, 2, 3, 4, 5, 6, 8, 10],
  /** Gaps and spacing between parts (a bracket and what it spans, a symbol and its line, legend rows). */
  gap: [0, 1, 2, 3, 4, 6, 8, 10, 12, 16],
} as const;

export type SizePresetKind = keyof typeof SIZE_PRESETS;
