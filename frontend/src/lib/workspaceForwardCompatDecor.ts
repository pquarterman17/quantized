// The forward-compatibility maps of the drawn decorations: text labels, shapes, reference lines, shaded bands and insets.
// Split from workspaceForwardCompat.ts (its size ceiling); the classes and how each was measured are described there.
import type { InsetView } from "./plotviewDecor";
import type { Annotation, RefLine, RegionShade, Shape } from "./types";
import type { V034Class } from "./workspaceForwardCompat";

type Classify<T> = Record<keyof T, V034Class>;
const V = "v034" as const;
const G = "gated" as const;
const K = "kept-by-034" as const;
const S = "safe-drop" as const;

// A text label. v0.34.0's two annotation sanitizers (plotviewDecor's, used by the
// view, plot-spec decor and recipes, and figureOverridesSanitize's) pick known
// keys, so a `dot` is dropped on open + save, and since an absent `dot` means
// "draw the dot" the loss is permanent and undetectable: gated, and only
// `dot: false` counts (see checkType). Measured against `git archive v0.34.0`.
export const ANNOTATION: Classify<Annotation> = {
  id: V, groupId: V, x: V, y: V, text: V, axis: V, size: V, anchor: V, frame: V,
  dot: G,
  corner: S, look: S, // imported notes (F-347, F-471): SAFE-DROP vs rc3 (it draws the note at the plot's own size and colour), see `Annotation.corner` / `look`
};
// The annotation's text-box backing rect (`Annotation.frame`), in every 0.34 file.
export const ANNOTATION_FRAME: Classify<NonNullable<Annotation["frame"]>> = { fill: V, stroke: V, opacity: V, pad: V };

// The other persisted decoration elements. Each type existed in v0.34.0 with
// exactly these keys (`git show v0.34.0:frontend/src/lib/...`), so a NEW key
// fails `tsc` here until it is classified, instead of being credited to the
// parent list field. The kitchen sink fills one `Required<T>` element of each.
// The measurement kinds (slope, distance, angle, scalebar) and their fields (x3, y3, length, orient, text,
// triangle) are new: 0.34's sanitizeShapes drops any shape of another `kind`, whole. The fields only ever
// ride on such a shape, so the GATED VALUE `Shape.kind=measure` (GATED_VALUES) is what forces v8; the
// fields themselves are "kept-by-034" only in the sense that they need no gate of their own.
export const SHAPE: Classify<Shape> = {
  id: V, groupId: V, kind: V, x1: V, y1: V, x2: V, y2: V, anchor: V, stroke: V, fill: V, opacity: V, width: V, dash: V,
  x3: K, y3: K, length: K, orient: K, text: K, triangle: K, arc: K, originWidth: S, pts: S, look: S, // `look` (heads, dash; plan item 56): rc3 and v0.46.0 read listed keys only and drop it, the popup keeps kind consistent with the head (lib/shapeStyle.ts): plainer, never wrong. originWidth (F-472): rc3's sanitizeShapes reads listed keys only, so it drops it and draws the line at its width: plainer, SAFE-DROP
};
export const REF_LINE: Classify<RefLine> = { id: V, axis: V, value: V, label: V, groupId: V, groupLabel: V, stick: V, look: S, edge: S }; // look (plan item 56): v0.46.0 drops it, a plainer line
// `edge` (an Origin axis begin / end line): SAFE-DROP, classified by hand against `git show v0.61.0:frontend/src/lib/plotviewDecor.ts`: its
// sanitizeRefLines builds a line key by key and reads no `edge`, so it draws the line at `value`, the page's own limit at import: on the
// frame at the page's own range, a plain line at that number after a range change. Only imported Origin pages carry the key.
export const REGION_SHADE: Classify<RegionShade> = { id: V, x1: V, x2: V, y1: V, y2: V, fill: V, axis: V, fullHeight: V, opacity: S }; // opacity (plan item 56): v0.46.0 draws 0.25
// `stat` (the Stat kind a window was zoomed on): SAFE-DROP, measured against `git show v0.46.0-rc2:frontend/src/lib/plotviewDecor.ts`.
// Its sanitizeInset builds the inset key by key and reads no `stat`, so rc2 drops the tag on open + save and shows the window as it did
// before the tag existed. It never widens what is replayed (a window only picks what a Stat plot magnifies); newer builds re-seed an
// untagged window. Not gated.
export const INSET_VIEW: Classify<InsetView> = { x: V, y: V, y2: V, yZoom: V, at: V, lines: V, stat: S };
