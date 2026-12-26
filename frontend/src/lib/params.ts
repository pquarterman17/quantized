// Ported from fermiviewer frontend/src/lib/params.ts (shared platform code —
// keep in sync). Parameter-field schema for the modal ParamDialog.

export interface ParamField {
  key: string;
  label: string;
  /** "snap": the page-size "Snap to" control (width / height / unit keys of
   *  lib/pageSizeFields.ts); it holds no value of its own. */
  type: "number" | "select" | "radio" | "boolean" | "text" | "snap";
  default: number | string | boolean;
  options?: string[]; // for select and radio
  /** A select option's display text, by value (absent: the value itself). */
  optionLabels?: Record<string, string>;
  /** A radio option's one-line consequence, shown under it, by value. */
  optionHints?: Record<string, string>;
  /** Select / radio options shown but not choosable, by value: the reason (a tooltip, and the text after the option). */
  disabledOptions?: Record<string, string>;
  hint?: string;
  /** Shown in an EMPTY number / text field: what a blank answer means
   *  (re-audit #15: the Export dialog's blank Width / Height gave no hint of
   *  the size a blank exports at). */
  placeholder?: string;
  /** A "text" field shown as a multi-line box: Enter inserts a newline and Ctrl/Cmd+Enter confirms the dialog. */
  multiline?: boolean;
  /** Shown but not editable while the field `key` holds one of `is` (the value still comes back). */
  disabledIf?: { key: string; is: readonly (number | string | boolean)[] };
  /** A live sample line under the fields: called with the dialog's current values on every change. */
  preview?: (values: ParamValues) => string;
  /** The words before that line (default "Sample:"); "" prints the line alone. */
  previewPrefix?: string;
  /** Shown only while the field `key` holds one of `is`; hidden, the field keeps its value (and still comes back from the dialog). */
  showIf?: { key: string; is: readonly (number | string | boolean)[] };
  /** A select's option labels as the dialog's CURRENT answers make them (over `optionLabels`): the Export dialog's Style row
   *  stops naming a preset's size once the page fields changed it. */
  labelsFor?: (values: ParamValues) => Record<string, string>;
}

export type ParamValues = Record<string, number | string | boolean>;

/** Coerce in-progress number strings to numbers (falling back to the field
 *  default) before a command consumes the values. NB: a valid typed 0 must
 *  survive (do not use `Number(v) || default`).
 *
 *  Guarantees the output has EVERY field's key, even if `values` is missing
 *  one (falls back to `f.default`) — the shape a caller's `params.someKey`
 *  can rely on regardless of how `values` got built. ParamDialog's own local
 *  state is normally fully populated before a user can interact with it, but
 *  this is the last chokepoint before a command consumes the result, so it
 *  stays defensive: a caller like runExportFigureCommand does
 *  `(params.x_label as string).trim()` with no guard of its own, and an
 *  `undefined` there throws OUTSIDE exportActive's try/catch — silently,
 *  since store/commands.ts's runAction swallows a command's own rejection
 *  (P0.4 finding 15, 2026-07-27: traced to a ParamDialog render race, now
 *  fixed at the source — this guard is defense in depth for every OTHER
 *  askParams() caller, not a substitute for that fix). */
export function coerceParams(
  values: ParamValues,
  fields: ParamField[],
): ParamValues {
  const out: ParamValues = {};
  for (const f of fields) {
    const v = values[f.key];
    if (v === undefined) {
      out[f.key] = f.default;
    } else if (f.type === "number" && typeof v === "string") {
      const n = Number(v);
      out[f.key] = Number.isFinite(n) ? n : (f.default as number);
    } else {
      out[f.key] = v;
    }
  }
  return out;
}
