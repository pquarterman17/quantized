// The plot-decoration element types (reference lines + XRD sticks, region shades,
// text annotations, drawn shapes), split out of types.ts when it outgrew its line
// pin and re-exported from there verbatim, so no importer changed.

/** Display and provenance carried by an XRD reference-pattern stick. Fractions
 * are relative to the plot frame, so the overlay remains readable on linear
 * and logarithmic intensity axes without pretending the stick intensity is a
 * measured Y value. */
export interface ReferenceStick {
  /** Relative intensity normalized to the strongest imported reflection. */ intensity: number;
  /** Baseline and maximum stick height as fractions of the plot height. */
  baseline: number;
  height: number;
  color: string;
  visible: boolean;
  showLabel: boolean;
}

/** A reference line drawn across the plot at a fixed X or Y value (mark Hc, Tc,
 * zero, a critical edge…), or an XRD reference stick when `stick` is present.
 * Rendered by the uPlot refLinePlugin. */
export interface RefLine {
  id: string;
  /** `"y2"`: a horizontal line on the second Y axis of a double-Y plot (plan item 56, P77). v0.46.0's sanitizeRefLines keeps an entry only
   *  when its axis is "x" or "y" (`git show v0.46.0:frontend/src/lib/plotviewDecor.ts`), so it DROPS such a line on open + save: never drawn on the first
   *  axis, never its neighbour lost (SAFE-DROP, `workspaceForwardCompat.ts`). A plot without a second Y axis draws no such line. */
  axis: "x" | "y" | "y2";
  value: number;
  /** A line ON THE FRAME (an Origin axis begin / end line): drawn on the plot box's left or bottom edge ("from") or its right or top
   *  edge ("to"), whatever the axis shows. `value` is then only the limit the page had at import, read by releases that drop this key
   *  (they draw the line there: on the frame at the page's own range). A value the user types makes it an ordinary line. */
  edge?: "from" | "to";
  /** Optional scientific identity for generated lines (for example hkl). */
  label?: string;
  /** Lines created by one analysis action can be removed as one undo step. */
  groupId?: string;
  groupLabel?: string;
  stick?: ReferenceStick;
  /** The reference line's own look (plan item 56, P77), in ONE nested key as `Annotation.look` is: `c` colour (`#rrggbb`), `w` width
   *  (CSS px on screen, points in the export: the number every drawn shape's width is), `ds` dash ("solid" or a `lib/shapeStyle.ts`
   *  dash; absent = the dashed line every reference line was), `o` opacity 0..1, and the label: `lp` where along the line it stands
   *  ("s" start, "m" middle, "e" end), `la` which side ("a" above a horizontal line / right of a vertical one, "b" the other),
   *  `sv` the value as the text when `label` is empty. All absent = today's pixels. v0.46.0's sanitizer reads none of them and
   *  drops them: a plainer line, never a wrong one (SAFE-DROP, `workspaceForwardCompat.ts`). */
  look?: { c?: string; w?: number; ds?: "solid" | import("./objectLookRead").DashKind; o?: number; lp?: "s" | "m" | "e"; la?: "a" | "b"; sv?: true };
}

/** A filled rectangular region pinned at data coordinates (Origin `Rect*`
 *  region bands — film-stack shading on an SLD profile, decode-plan #41).
 *  Drawn translucently BEHIND the data by the uPlot regionShadePlugin
 *  (Origin's fill-transparency field is undecoded — the render alpha is a
 *  fixed presentation choice, see the plugin). `x1 < x2`, `y1 < y2`. */
export interface RegionShade {
  id: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  /** Fill colour "#RRGGBB", decoded from Origin's ocolor — shades whose
   *  colour didn't decode are never mapped into the store (no guessing). */
  fill: string;
  /** Which Y scale y1/y2 are expressed in: 0/undefined = primary, 1 =
   *  secondary (y2) — same convention as `Annotation.axis`. */
  axis?: 0 | 1;
  /** Span the whole plot height (y1/y2 ignored) — the default for a newly
   *  inserted shade: it reads the same on a linear or log axis and never
   *  depends on the data's y range (publication-figures audit #11). */
  fullHeight?: boolean;
  /** The shade's opacity 0..1 (plan item 56, P76); absent = `REGION_SHADE_ALPHA` (0.25), the one every shade had. v0.46.0 drops it
   *  and draws 0.25: plainer (SAFE-DROP, `workspaceForwardCompat.ts`). */
  opacity?: number;
}

/** A text annotation pinned at a data coordinate (label a peak, a feature, a
 *  transition…). Drawn by the uPlot annotationPlugin as a dot + label.
 *  `y` is always in the coordinate space named by `axis`. */
export interface Annotation {
  id: string;
  /** Optional persistent Object Manager group. Grouping changes selection and
   *  bulk-edit behavior only; it never changes rendering coordinates. */
  groupId?: string;
  x: number;
  y: number;
  text: string;
  /** Which Y scale `y` is expressed in: 0/undefined = primary, 1 = secondary
   *  (y2). Only ever set for the upper layer's marks in an Origin double-Y
   *  apply (`originFigureAnnotations`); manual annotations never set it, so
   *  they always plot on the primary axis. Ignored (falls back to the
   *  primary axis) when the plot has no y2 scale. */
  axis?: 0 | 1;
  /** Font size override, px (MAIN #18 — the pointer tool's corner-handle
   *  resize gesture). Absent = the plot's default annotation font size (the
   *  axis tick font — see `uplotOpts.buildOpts`'s `font`). Clamped to
   *  [MIN_ANNOTATION_SIZE, MAX_ANNOTATION_SIZE] (`lib/uplotOverlays.ts`)
   *  wherever it's set. */
  size?: number;
  /** Coordinate space for `x`/`y` (MAIN #21 — Origin's page-text model).
   *  Absent/"data" (the default, back-compat with every annotation created
   *  before this field existed): `x`/`y` are data coordinates through
   *  `valToPos`/`posToVal` — the annotation moves with zoom/pan, exactly
   *  today's behaviour. "page": `x`/`y` are CANVAS FRACTIONS in [0, 1] (x
   *  rightward, y downward — canvas convention, NOT matplotlib's
   *  figure-fraction convention, which grows upward — see
   *  `calc/figure_overrides.py`'s y-flip for the export-parity boundary
   *  between the two) — the annotation stays pinned to the same spot on the
   *  PAGE through zoom/pan, resize-stable the same way `PlotView.legendXY`
   *  is. The right-click object menu's "Pin to page/data" toggle
   *  (`useAnnotationEdit.openMenu`) converts `x`/`y` in place when flipping
   *  this field so the label never visibly jumps. */
  anchor?: "data" | "page";
  /** A rect drawn BEHIND this annotation's text (MAIN #27's "text box" —
   *  NOT a sixth `Shape` kind: it rides the annotation's own anchor/size/
   *  drag, just with a filled/stroked backing rect). Absent = no frame (the
   *  pre-#27 look). `pad` is CSS px around the measured text box on every
   *  side; `opacity`/`fill`/`stroke` default the same way a `Shape`'s do
   *  (see `lib/uplotShapes.ts`'s `resolveShapeOpacity`) when a preset is
   *  picked without a custom color. */
  frame?: { fill?: string; stroke?: string; opacity?: number; pad?: number };
  /** Anchor dot: only an explicit `false` hides it (absent = shown, the legacy look). */
  dot?: boolean;
  /** An imported Origin note (F-347): a plain text box. `x`/`y` are the TOP-LEFT corner of its text, there is no
   *  dot, and a line break in `text` starts a new line. Absent = the dot-and-label look every other annotation
   *  keeps (peak and point labels, text the user adds). `"tc"` / `"bc"` (F-365): the point is the top / bottom CENTRE of the box (Origin's anchor 4 / 6: the stars of a
   *  significance plot); rc3 drops the key like `true` and draws the dot and label at the point, a plainer figure. Forward compatibility, measured
   *  against `git show v0.46.0-rc3:frontend/src/lib/plotviewDecor.ts` and `figureOverridesSanitize.ts`: both build an
   *  annotation key by key and read no `corner`, so rc3 drops it on open + save and draws the dot and the label at
   *  the same point as it always did, lines flattened. A plainer figure, never a wrong value or a wider range:
   *  SAFE-DROP (workspaceForwardCompat.ts), so no new rung. */
  corner?: true | "tc" | "bc" | "cc" | "tr" | "bl" | "br";
  /** An imported Origin note's look (F-471), in ONE key so the eager sanitizer needs one line: `pt` is its font size in
   *  points of Origin's page (an export draws it at Origin's size times the page scale, `calc/figure_page_scale.py`; the
   *  screen at that size over the frame's width, never below the plot's own note size) and `color` its text colour
   *  (`#RRGGBB`, absent = the plot's text colour); `fw` the width of Origin's frame in points of its page, which `pt` is scaled by on screen. Absent = a note of the plot's own size and colour, as before.
   *  rc3 reads no `look` and drops it on open + save: it draws the note at the plot's size in the plot's colour, a
   *  plainer figure, never a wrong value or a wider range (SAFE-DROP, `workspaceForwardCompat.ts`). */
  look?: {
    pt?: number;
    color?: string;
    fw?: number;
    /** The import pulled this note's corner inside its frame: it has no place of Origin's to keep, so where it lies on
     *  another note it stands beside it (`lib/noteApart.ts`). */
    pulled?: true;
    /** The font size, in points of Origin's page, of the page's own axis title next to this note (`figure.text_pt`): a statistics plot draws the
     *  note at `pt / tp` times ITS axis-title size (Origin's letters over bars are a little smaller than its axis titles), so a note keeps its place
     *  among the plot's own texts at the app's sizes. Absent = sized by `pt` and `fw`. v0.46.0 ignores it (SAFE-DROP). */
    tp?: number;
    /** The page's tick-number size, points of Origin's page (`figure.text_pt.tick`, else the axis title's times 0.9): an imported note draws at its FIXED size,
     *  `pt / tk` (clamped, `lib/originTextSize.ts`) times the app's tick size, whatever the page or the window. Absent (saved before it) = `tp` times 0.9, else 1.
     *  v0.52.0 ignores it (SAFE-DROP, `workspaceForwardCompat.ts`). */
    tk?: number;
    /** The note popup's own look (plan item 56, P62 to P65): font family, bold, italic, rotation in degrees (counter-clockwise,
     *  as matplotlib's `rotation`, about the point the note is placed by) and the frame's line width in points. Every key
     *  absent = today's pixels. Kept as they are by the eager sanitizer (`look` is passed through whole). v0.46.0 keeps `look`
     *  whole too and reads `pt`, `color` and `fw` only, so it draws such a note horizontal, upright, in the plot's font and
     *  with a one-pixel frame: a plainer figure, never a wrong value (SAFE-DROP, `workspaceForwardCompat.ts`). */
    family?: string;
    b?: true;
    i?: true;
    rot?: number;
    bw?: number;
    /** The text's offset from its dot, in em (multiples of the note's own font size; `dy` UP), so a note moved off its dot reads the same
     *  at any size, on screen and in an export. The text's pivot (the left-bottom of its unrotated box, the point `rot` turns about) stands at
     *  dot + (dx, -dy) instead of the usual 6 px right and 2 px above, and a thin leader line joins dot and text when they are further apart
     *  than a few px (lib/noteLeader.ts: straight, or one elbow). Absent = the note as it always drew. Dragging such a note's text moves
     *  these; dragging its dot moves the dot. v0.57 and earlier keep `look` whole and draw the note at the usual place (SAFE-DROP). */
    dx?: number;
    dy?: number;
    /** The note was placed by Label peaks, and this is its peak's height over its own background, negative for a dip: an export lays
     *  such notes out again at its own size, strongest first (calc/figure_peak_labels.py). */
    auto?: number;
    /** The text with colour / size / font / underline span tags (`lib/richSpans.ts`), beside the plain `text`; used only while it is that text. */
    rich?: string;
    /** On a statistics plot's category axis: the slot the note follows, `<place at pin time>|<slot key>` (`lib/statNotePin.ts`).
     *  A key that is not on the axis hides the note; it is never drawn over another slot. v0.46.0 keeps `look` whole, reads
     *  no `pin`, and draws the note at its x on a line plot (SAFE-DROP). */
    pin?: string;
  };
}

/** A drawn shape pinned on the plot (MAIN #27): mark Hc2 with an arrow, box a
 *  transition region, circle an outlier. `anchor` follows `Annotation`'s
 *  convention — "data" (default) coordinates run through valToPos/posToVal
 *  (the shape stretches/moves with zoom+pan, e.g. a rect marking a field
 *  range); "page" coordinates are canvas fractions in [0, 1], resize-stable
 *  like `PlotView.legendXY` / a page-anchored annotation. `opacity` is ONE
 *  knob (0..1) for the WHOLE shape (fill AND stroke) — default 1 for
 *  line/arrow, 0.35 for rect/ellipse (so a freshly drawn box is visibly
 *  translucent over the data it's marking) — see `lib/uplotShapes.ts`'s
 *  `resolveShapeOpacity`. `fill` only applies to rect/ellipse (arrow/line
 *  ignore it); default stroke = the plot's annotation ink color, default
 *  fill = the shape's own (resolved) stroke — both resolved at draw/export
 *  time, never stored unless the user picks a custom color. */
export interface Shape {
  id: string;
  /** Optional persistent Object Manager group; see `Annotation.groupId`. */
  groupId?: string;
  /** `slope` | `distance` | `angle` | `scalebar` are MEASUREMENTS (`lib/annotationMeasure.ts`):
   *  always data-anchored, labelled in data units. angle: vertex (x1,y1), arms to (x2,y2) and (x3,y3);
   *  scalebar: from (x1,y1) `length` data units along `orient`, ending at (x2,y2). */
  kind: "arrow" | "line" | "rect" | "ellipse" | "slope" | "distance" | "angle" | "scalebar" | "polyline" | "polygon" | "curve" | "freehand";
  /** A polyline, polygon, curve (one smooth line through the points) or freehand stroke: its points in the shape's own coordinates (data,
   *  or page fractions when `anchor` is "page"), 2 to 1000 of them; `x1`..`y2` are its first and last point. v0.46.0's sanitizeShapes
   *  knows no such kind and drops the whole shape on open + save: never drawn wrong (SAFE-DROP, `workspaceForwardCompat.ts`). */
  pts?: [number, number][];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** angle: the second arm's end. */
  x3?: number;
  y3?: number;
  /** scalebar: length in data units, direction, and a label that replaces the length. */
  length?: number;
  orient?: "h" | "v";
  text?: string;
  /** slope: draw the right-triangle slope marker. */
  triangle?: boolean;
  /** angle: draw an arc between the arms (off unless set: saved figures stay as they were). */
  arc?: boolean;
  anchor?: "data" | "page";
  stroke?: string;
  fill?: string;
  opacity?: number;
  width?: number;
  dash?: boolean;
  /** An imported Origin line's `width` as imported, in points of its page (F-472): the page export draws `width` times the
   *  page scale while it still equals this, and as typed once the user changed it. */
  originWidth?: number;
  /** The shape's own arrow heads and dash (plan item 56, P69 and P72), in ONE nested key as `Annotation.look` is: `hd` the ends
   *  that carry a head ("s", "e" or "se"; absent = an arrow's end head, a line none), `hl` / `hw` the head's length and full width in
   *  points, `ho` an open head (two strokes, not a filled triangle; an outline for a shape head), `hk` a head of another shape than the arrow (`bar` a cross bar `hw` long, `sq` square, `ci` circle, `di` diamond: centred on the end point, `hl` along the line and `hw` across; absent = the arrow), `ds` the dash (`lib/shapeStyle.ts`). All absent = today's pixels.
   *  v0.46.0's sanitizer reads no `look` and drops it; the popup keeps the kind consistent with `hd` so that an older release never
   *  draws a head at the wrong end, and writes a head of another shape as kind "line" so that it draws a plain line, never an arrowhead where a bar was (a plainer figure only). SAFE-DROP, `workspaceForwardCompat.ts`. */
  look?: { hd?: "s" | "e" | "se"; hl?: number; hw?: number; ho?: true; hk?: "bar" | "sq" | "ci" | "di"; ds?: import("./objectLookRead").DashKind; /** As `Annotation.look.pin`: the slot the shape follows (its first point). */ pin?: string };
}
