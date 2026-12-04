// What happens to CHANNEL-INDEX-KEYED state when a column disappears.
//
// A recurring defect class in this repo (three instances fixed 2026-07-05,
// commit 4113104; a fourth found 2026-07-19): state keyed by a column index
// goes stale when the column COUNT changes, so the surviving indices silently
// point at different data.
//
// The 2026-07-05 round fixed the DATASET-scoped half (`channelRoles`,
// `channelTypes`, `filter`) inline in `removeFormula`. It missed the parallel
// VIEW-scoped half -- `xKey`/`yKeys`/`y2Keys`/`seriesStyles`/`seriesLabels`/
// `errKeys`/`seriesOrder`/`hiddenChannels` -- because those live in a
// different store slice that the fixing commit never touched, and the test
// written beside it asserts only the fields that were fixed. Concretely: with
// formulas F1 at column 3 and F2 at column 4, hiding F1 and then removing it
// shifted F2 down into index 3, where the stale `hiddenChannels: [3]` then
// hid F2 -- a column the user never asked to hide silently vanished.
//
// Both halves now live here so the rule is stated ONCE. Pure: plain values in,
// patch out, no store import.
//
// 2026-08-27 (independent review): two more channel-indexed fields had the
// same gap. `Dataset.errorRoles` (dataset-scoped, both `channel` and `target`
// ends) went unremapped -- a removed column shifted a surviving error binding
// onto the wrong column with no error, only a silently-wrong whisker size.
// `groupKey`/`facetKey` (view-scoped, "bindings-owned like xKey/yKeys" per
// `lib/plotview.ts`) had the same gap -- a removed column could leave
// `facetKey` pointing at a different column, re-faceting the grid on the
// wrong data. Both now follow the established patterns exactly (`errKeys`
// for the two-sided case, `xKey` for the single-sided case).
//
// 2026-08-27 (independent review, round 2): a THIRD dataset-scoped field and
// a THIRD channel-indexed surface, both missed by round 1.
// `Dataset.fitSpec.xKey`/`.yKey` (`lib/fitselection.ts`'s recorded fit
// recipe) went unremapped -- and unlike the others, this one doesn't just
// misdraw: `removeFormula`'s trailing `touchDataset` runs
// `recomputeStaleFits` (`store/recalcFits.ts`), which stamps a fresh fit
// result straight back onto `fitSpec`, so a stale `yKey` SILENTLY OVERWRITES
// a saved fit's params with a fit of the wrong column. `yKey` has no honest
// shifted meaning once its column is gone (unlike `xKey`, there's no "fall
// back to time axis" substitute for the fit's own subject), so
// `remapFitSpec` drops the whole spec rather than leaving a shifted-or-
// defaulted `yKey` behind (`fitDataForSpec`'s `spec.yKey ?? 0` default is
// exactly the trap: an untouched `yKey: undefined` there would silently
// refit column 0). `xKey` follows `remapViewChannels`'s own xKey rule, with
// one difference forced by `FitSpec`'s three-state field (`number | null |
// undefined`, vs. `ViewChannelState.xKey`'s two): it clears to `undefined`
// ("no recorded x", the existing legacy-spec state) rather than `null`
// ("deliberately the time axis") -- `fitDataForSpec`'s `xKey ?? null` still
// lands on the time axis either way, but `undefined` doesn't lie about which
// one this was.
//
// `store/figureLifecycle.ts`'s `editableFigures` -- a SAVED FigureDocument,
// "neither the live view nor a bound plotWindows entry"
// (`store/reimport.ts`'s own phrase for the identical gap on its reshape
// path) -- had the same gap for its `bindings` (`lib/figureDocument.ts`):
// `xKey`/`yKeys`/`y2Keys`/`groupKey`/`facetKey`/`errors`. Unlike a reimport's
// possible wholesale reshape, a single removed column's indices are
// provably recoverable, so `remapFigureBindings` REMAPS them (reusing this
// module's own primitives) rather than resetting the document the way
// `lib/figureDocumentReimport.ts`'s `resetFigureDocumentForReshape` does for
// an unrecoverable reshape.
//
// SILENT_STATE_CORRUPTION_PLAN task 3 (2026-08-27): `remapFigureBindings`
// covers a saved document's `bindings`, but its `plot.view` (`FigureViewState`)
// carries its OWN copy of `seriesOrder`/`hiddenChannels`/`seriesStyles`/
// `seriesLabels` -- the live-view analogue of exactly these fields IS handled
// by `remapViewChannels`; this was the saved-document copy. Fixed by
// `remapFigureViewChannels`, which reuses `remapViewChannels` rather than re-deriving them.

import type { LegendLook } from "./legendLookRead";
import type { MoreLegend } from "./moreLegends";
import type { OriginDesignation } from "./columnmeta";
import type { ErrorBinding } from "./errorRoles";
import type { FigureBindings, FigureViewState } from "./figureDocument";
import type { FigureEncoding } from "./figureEncoding";
import { remapStyleChannels } from "./styleChannelRemap";
import type { PointLabels } from "./pointLabels";
import type { ColumnProps } from "./columnProps";
import type { CellRules } from "./worksheetRulesModel";
import type { ColumnFormulas } from "./columnFormulas";
const CELL_MASK_KEY = "__quantized_masked_cells"; // = lib/cellMask.CELL_MASK_KEY (not imported: that module is worksheet-only code)
const IMAG_KEY = "__quantized_imaginary"; // = lib/complexColumn.IMAG_KEY
import { CELL_NOTES_KEY } from "./rowSidecars";
import { TEXT_FACET_BASE } from "./textFacet";
import type { ChannelRole, ColumnFilter, DataStruct, Dataset, FitSpec, LinkedCurve, ModelingType, SeriesStyle } from "./types";

/** One column-count change: a plain number is the REMOVED column (every
 *  helper below was written for that case); `{ inserted }` is a column added
 *  AT that index, which shifts every later one up and drops nothing;
 *  `{ from, to }` is the worksheet's Move Column — the column at `from` now
 *  sits at `to`, the ones between close the gap, and nothing is dropped. */
export type ColumnShift = number | { readonly inserted: number } | ColumnMove;

/** Move Column (store/worksheetColumns.ts): `from` lands at `to`. */
export interface ColumnMove {
  readonly from: number;
  readonly to: number;
}

/** Shift one channel index past a removed (down), inserted (up) or moved
 *  column. `null` = the index WAS the removed column and the caller must drop
 *  it; a move never returns `null`. */
export function remapChannel(c: number, shift: ColumnShift): number | null {
  if (c >= TEXT_FACET_BASE) return c; // a text-column facet key (lib/textFacet.ts) is no channel number
  if (typeof shift !== "number" && "from" in shift) {
    const { from, to } = shift;
    if (c === from) return to;
    if (from < to && c > from && c <= to) return c - 1;
    if (to < from && c >= to && c < from) return c + 1;
    return c;
  }
  if (typeof shift !== "number") return c >= shift.inserted ? c + 1 : c;
  if (c === shift) return null;
  return c > shift ? c - 1 : c;
}

/** Remap a `Record<number, T>` keyed by column index, dropping the removed
 *  column's entry. Returns `undefined` when nothing survives, matching the
 *  store's "absent rather than empty" convention for these optional fields. */
export function remapKeyedRecord<T>(
  rec: Record<number, T> | undefined,
  removedCol: ColumnShift,
): Record<number, T> | undefined {
  if (!rec) return rec;
  const out: Record<number, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    const c = remapChannel(Number(k), removedCol);
    if (c !== null) out[c] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Same, keeping an empty record rather than `undefined`: the VIEW fields are non-optional. */
function remapKeyedRecordDense<T>(rec: Record<number, T>, removedCol: ColumnShift): Record<number, T> {
  const out: Record<number, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    const c = remapChannel(Number(k), removedCol);
    if (c !== null) out[c] = v;
  }
  return out;
}

/** Remap an index LIST, dropping the removed column. */
export function remapChannelList(list: number[], removedCol: ColumnShift): number[] {
  return list.map((c) => remapChannel(c, removedCol)).filter((c): c is number => c !== null);
}

/** Remap `Dataset.errorRoles` -- index-keyed on BOTH ends: `channel` (the
 *  error column) is always a real column index, but `target` (the column the
 *  error describes) carries the `-1` "bound to the x axis" sentinel
 *  (`lib/errorRoles.ts`'s `ErrorBinding` doc), which is never a column index
 *  and must pass through untouched rather than being treated as channel 0. A
 *  binding whose `channel` or non-sentinel `target` WAS the removed column is
 *  dropped, mirroring `remapViewChannels`'s `errKeys` treatment below.
 *
 *  Preserves the explicit-`[]`-vs-`undefined` distinction the O1 marker relies
 *  on (`lib/originBookRoles.ts`): an absent `errorRoles` stays absent, but an
 *  explicit array that remaps down to zero surviving bindings stays `[]`,
 *  never collapses to `undefined` -- doing so would silently re-enable the
 *  label-guesser fallback (`dataset.errorRoles ?? inferErrorBindings(...)`)
 *  for a dataset that had deliberately opted out of it. */
export function remapErrorRoles(
  roles: readonly ErrorBinding[] | undefined,
  removedCol: ColumnShift,
): ErrorBinding[] | undefined {
  if (!roles) return undefined;
  const out: ErrorBinding[] = [];
  for (const r of roles) {
    const channel = remapChannel(r.channel, removedCol);
    if (channel === null) continue;
    const target = r.target < 0 ? r.target : remapChannel(r.target, removedCol);
    if (target === null) continue;
    out.push(channel === r.channel && target === r.target ? r : { ...r, channel, target });
  }
  return out;
}

/** Remap `Dataset.fitSpec`'s recorded `xKey`/`yKey` (round 2 finding 1 --
 *  see module header for why `yKey` drops the whole spec rather than
 *  shifting, and why `xKey` clears to `undefined` rather than `null`). A
 *  legacy spec with no recorded `yKey` at all has nothing channel-indexed to
 *  remap and passes through untouched (its own `xKey`, if any, is meaningless
 *  without a `yKey` -- `fitselection.ts`'s own `xKey === undefined && yKey
 *  === undefined` fallback check treats the pair as a unit).
 *
 *  F2 (SILENT_STATE_CORRUPTION_PLAN, 2026-08-27): `weight.errKey` is a
 *  channel index too -- `lib/fitweights.ts`'s `dyForFit` reads it
 *  positionally and its only guard is `errKey < 0 || errKey >= width`, so an
 *  in-range but now-WRONG index passes silently and `stampRecompute` then
 *  writes the wrong-column fit's params back onto the saved spec. Shifted
 *  the same way `xKey`/`yKey` are; when the removed column WAS the errKey
 *  column there is no honest shifted substitute (unlike `xKey`, which can
 *  fall back to the time axis), so the whole `weight` is dropped -- the fit
 *  reverts to unweighted rather than silently reading whatever shifted into
 *  that slot. */
export function remapFitSpec(spec: FitSpec | undefined, removedCol: ColumnShift): FitSpec | undefined {
  if (!spec) return undefined;
  if (spec.yKey === undefined) return spec;
  const yKey = remapChannel(spec.yKey, removedCol);
  if (yKey === null) return undefined; // the fit's subject column is gone -- the spec is meaningless
  let weight = spec.weight;
  if (weight?.errKey != null) {
    const errKey = remapChannel(weight.errKey, removedCol);
    weight = errKey === null ? undefined : errKey === weight.errKey ? weight : { ...weight, errKey };
  }
  return {
    ...spec,
    yKey,
    ...(spec.xKey != null ? { xKey: remapChannel(spec.xKey, removedCol) ?? undefined } : {}),
    weight,
  };
}

/** `hidden` after `shift`, sorted and unique; `undefined` when none remain
 *  (the store's "absent rather than empty" convention). */
export function remapHiddenCols(hidden: readonly number[] | undefined, shift: ColumnShift): number[] | undefined {
  if (!hidden?.length) return undefined;
  const next = [...new Set(remapChannelList([...hidden], shift))].sort((a, b) => a - b);
  return next.length ? next : undefined;
}

/** The frozen-prefix length after `shift`: a column inserted inside the prefix
 *  or moved into it widens it, one deleted or moved out of it narrows it. A
 *  column inserted right AT the boundary stays outside. */
export function remapFrozenCols(frozen: number | undefined, shift: ColumnShift): number | undefined {
  if (!frozen) return undefined;
  let n = frozen;
  if (typeof shift === "number") {
    if (shift < frozen) n -= 1;
  } else if ("inserted" in shift) {
    if (shift.inserted < frozen) n += 1;
  } else {
    const { from, to } = shift;
    if (from < frozen && to >= frozen) n -= 1;
    else if (from >= frozen && to < frozen) n += 1;
  }
  return n > 0 ? n : undefined;
}

/** The dataset-scoped index-keyed fields (the half fixed in 2026-07-05). */
export interface DatasetChannelState {
  channelRoles?: Record<number, ChannelRole>;
  channelTypes?: Record<number, ModelingType>;
  columnDesignations?: Record<number, OriginDesignation>;
  filter?: ColumnFilter[];
  errorRoles?: ErrorBinding[];
  fitSpec?: FitSpec;
  /** A live graph's curves: curve i IS the graph's column i (lib/linkedCurves.ts). */
  linkedCurves?: LinkedCurve[];
  /** Worksheet column comments + display number formats (lib/columnProps.ts). */
  columnProps?: Record<number, ColumnProps>;
  /** Worksheet view: hidden columns and the frozen prefix length (lib/worksheetColumnView.ts). */
  hiddenCols?: number[];
  frozenCols?: number;
  /** Conditional-format rules by column (lib/worksheetRulesModel.ts). */
  cellRules?: CellRules;
  colFormulas?: ColumnFormulas; // kept formula: follows its column, re-lettered
  /** The cell-notes sidecar is keyed by channel (`CELL_NOTES_KEY`, -1 is X), so it follows a column change
   *  here. Input: the dataset AFTER the caller rebuilt its data. Output: a new `data`, present ONLY when notes
   *  exist, so spreading the result over the dataset never replaces a newer `data` with a stale one. */
  data?: DataStruct;
}

/** `data` with its cell notes moved past `shift` (a removed column's notes are dropped), or undefined when it has none. */
function remapNotesData(data: DataStruct | undefined, shift: ColumnShift): DataStruct | undefined {
  if (!data || !(data.metadata?.[CELL_NOTES_KEY] || data.metadata?.[CELL_MASK_KEY] || data.metadata?.[IMAG_KEY])) return undefined;
  const metadata = { ...data.metadata }; // the masked-cell sidecar is keyed by channel too
  for (const key of [CELL_NOTES_KEY, CELL_MASK_KEY, IMAG_KEY]) {
    if (!metadata[key]) continue;
    metadata[key] = remapKeyedRecord(metadata[key] as Record<number, unknown>, shift);
    if (!metadata[key]) delete metadata[key];
  }
  return { ...data, metadata };
}

export function remapDatasetChannels(
  d: DatasetChannelState,
  removedCol: ColumnShift,
): DatasetChannelState {
  const filter = d.filter?.flatMap((f) => {
    const col = remapChannel(f.col, removedCol);
    return col === null ? [] : [col === f.col ? f : { ...f, col }];
  });
  const data = remapNotesData(d.data, removedCol);
  return {
    ...(data ? { data } : {}),
    channelRoles: remapKeyedRecord(d.channelRoles, removedCol),
    channelTypes: remapKeyedRecord(d.channelTypes, removedCol),
    columnDesignations: remapKeyedRecord(d.columnDesignations, removedCol),
    filter: filter && filter.length ? filter : undefined,
    errorRoles: remapErrorRoles(d.errorRoles, removedCol),
    fitSpec: remapFitSpec(d.fitSpec, removedCol),
    // A removed graph column drops its curve; an inserted one is no curve.
    linkedCurves:
      typeof removedCol === "number" && d.linkedCurves
        ? d.linkedCurves.filter((_, i) => i !== removedCol)
        : d.linkedCurves,
    columnProps: remapKeyedRecord(d.columnProps, removedCol),
    hiddenCols: remapHiddenCols(d.hiddenCols, removedCol),
    frozenCols: remapFrozenCols(d.frozenCols, removedCol),
    cellRules: remapKeyedRecord(d.cellRules, removedCol),
    colFormulas: remapKeyedRecord(d.colFormulas, removedCol),
  };
}

/** Remap a saved `FigureDocument`'s `bindings` (round 2 finding 2 -- see
 *  module header). Field-for-field the same rule `remapViewChannels` applies
 *  to the live view's identically-named fields: `xKey`/`groupKey`/`facetKey`
 *  null out when they WERE the removed column (matches `FigureBindings`'
 *  own `number | null` field type, so no `undefined` distinction to make
 *  here unlike `remapFitSpec`'s `xKey`); `yKeys`/`y2Keys` drop the removed
 *  entry via `remapChannelList`; `errors` reuses `remapErrorRoles` (the same
 *  `ErrorBinding` shape as `Dataset.errorRoles` above). */
export function remapFigureBindings(b: FigureBindings, removedCol: ColumnShift): FigureBindings {
  // P1.4: each encoding pick follows the same null-on-removed rule; the key is
  // omitted when none survives (`FigureBindings.encoding`'s own contract).
  const { encoding: picks, ...rest } = b;
  const encoding = remapEncoding(picks, removedCol);
  return {
    ...rest,
    xKey: b.xKey === null ? null : remapChannel(b.xKey, removedCol),
    yKeys: b.yKeys === null ? null : remapChannelList(b.yKeys, removedCol),
    y2Keys: b.y2Keys === null ? null : remapChannelList(b.y2Keys, removedCol),
    groupKey: b.groupKey === null ? null : remapChannel(b.groupKey, removedCol),
    facetKey: b.facetKey === null ? null : remapChannel(b.facetKey, removedCol),
    errors: remapErrorRoles(b.errors, removedCol) ?? [],
    ...(encoding ? { encoding } : {}),
  };
}

function remapEncoding(e: FigureEncoding | undefined, removedCol: ColumnShift): FigureEncoding | undefined {
  if (!e) return undefined;
  // Text-column picks are by name, so a channel removal leaves them as they are.
  const out: FigureEncoding = e.text ? { text: { ...e.text } } : {};
  for (const k of ["color", "symbol", "label"] as const) {
    const c = e[k] === undefined ? null : remapChannel(e[k], removedCol);
    if (c !== null) out[k] = c;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The view-scoped index-keyed fields (the half that was missing). */
export interface ViewChannelState {
  xKey: number | null;
  yKeys: number[] | null;
  y2Keys: number[] | null;
  /** "Group" well channel -- bindings-owned like `xKey`/`yKeys` (`lib/plotview.ts`). */
  groupKey: number | null;
  /** Facet-by-column binding -- bindings-owned like `groupKey` (`lib/plotview.ts`). */
  facetKey: number | null;
  hiddenChannels: number[];
  seriesOrder: number[] | null;
  seriesStyles: Record<number, SeriesStyle>;
  seriesLabels: Record<number, string>;
  errKeys: Record<number, number>;
  /** Channel -> extra Y axis number (lib/multiY.ts); optional for older callers. */
  yAxisOf?: Record<number, number>;
  /** Point labels (lib/pointLabels.ts): `key` is the label COLUMN; optional for older callers. */
  pointLabels?: PointLabels | null;
  /** The legend's left-out rows and row order are channel lists (lib/legendLookRead.ts); optional for older callers. */
  legendLook?: LegendLook;
  /** The legends after the first list curves by channel (lib/moreLegends.ts); optional for older callers. */
  moreLegends?: MoreLegend[];
}

/** The label column follows a shift; when it WAS the removed column there is no
 *  honest substitute, so the labels turn off. */
export function remapPointLabels(p: PointLabels | null | undefined, removedCol: ColumnShift): PointLabels | null {
  if (!p || p.text !== undefined) return p ?? null; // a text column is picked by name: no channel index to follow
  const key = remapChannel(p.key, removedCol);
  return key === null ? null : key === p.key ? p : { ...p, key };
}

/** Remap the live plot view after `removedCol` disappears from its dataset.
 *
 *  `xKey` deliberately becomes `null` when it WAS the removed column: there is
 *  no honest substitute, and null is the store's existing "no explicit x"
 *  state (row index), which every consumer already handles. `groupKey` and
 *  `facetKey` are "bindings-owned like xKey/yKeys" (`lib/plotview.ts`'s own
 *  field docs) and follow the exact same null-on-removed pattern. `errKeys`
 *  is remapped on BOTH sides -- its keys are Y channels and its values are
 *  error channels, so a removed column can invalidate either end. */
export function remapViewChannels(v: ViewChannelState, removedCol: ColumnShift): ViewChannelState {
  const errKeys: Record<number, number> = {};
  for (const [k, val] of Object.entries(v.errKeys)) {
    const key = remapChannel(Number(k), removedCol);
    const value = remapChannel(val, removedCol);
    if (key !== null && value !== null) errKeys[key] = value;
  }
  return {
    xKey: v.xKey === null ? null : remapChannel(v.xKey, removedCol),
    yKeys: v.yKeys === null ? null : remapChannelList(v.yKeys, removedCol),
    y2Keys: v.y2Keys === null ? null : remapChannelList(v.y2Keys, removedCol),
    groupKey: v.groupKey === null ? null : remapChannel(v.groupKey, removedCol),
    facetKey: v.facetKey === null ? null : remapChannel(v.facetKey, removedCol),
    hiddenChannels: remapChannelList(v.hiddenChannels, removedCol),
    seriesOrder: v.seriesOrder === null ? null : remapChannelList(v.seriesOrder, removedCol),
    seriesStyles: remapStyleChannels(remapKeyedRecordDense(v.seriesStyles, removedCol), (c) => remapChannel(c, removedCol)),
    seriesLabels: remapKeyedRecordDense(v.seriesLabels, removedCol),
    errKeys,
    ...(v.yAxisOf ? { yAxisOf: remapKeyedRecordDense(v.yAxisOf, removedCol) } : {}),
    ...(v.pointLabels !== undefined ? { pointLabels: remapPointLabels(v.pointLabels, removedCol) } : {}),
    ...(v.legendLook ? { legendLook: remapLegendLook(v.legendLook, removedCol) } : {}),
    ...(v.moreLegends ? { moreLegends: v.moreLegends.map((m) => ({ ...m, rows: remapChannelList(m.rows ?? [], removedCol) })) } : {}),
  };
}

/** The legend's channel lists follow a column removal: a row stays with its curve, the row of the removed column goes. */
function remapLegendLook(l: LegendLook, removedCol: ColumnShift): LegendLook {
  const { hide, order, ...rest } = l;
  const h = hide && remapChannelList(hide, removedCol);
  const o = order && remapChannelList(order, removedCol);
  return { ...rest, ...(h?.length ? { hide: h } : {}), ...(o?.length ? { order: o } : {}) };
}

/** Remap a saved `FigureDocument`'s `plot.view` copy of its still-channel-
 *  indexed fields (SILENT_STATE_CORRUPTION_PLAN task 3): `remapFigureBindings`
 *  above covers `FigureBindings` (`xKey`/`yKeys`/`y2Keys`/`groupKey`/
 *  `facetKey`/`errors`), but `FigureViewState` (`lib/figureDocument.ts`'s
 *  `Omit<PlotView, ...those bindings-owned fields>`) still carries its OWN
 *  copy of `seriesOrder`/`hiddenChannels`/`seriesStyles`/`seriesLabels` --
 *  exactly the fields `remapViewChannels` above remaps for the LIVE view.
 *  Reuses that function (padding in inert values for the bindings-owned
 *  fields `FigureViewState` omits, which are never read back out) rather
 *  than re-deriving the same four rules a second time. Severity here is
 *  cosmetic -- a style/hidden/label/order entry follows the shifted column,
 *  unlike `fitSpec`'s or `errorRoles`' silent-wrong-data class above. */
export function remapFigureViewChannels(view: FigureViewState, removedCol: ColumnShift): FigureViewState {
  const remapped = remapViewChannels(
    {
      xKey: null,
      yKeys: null,
      y2Keys: null,
      groupKey: null,
      facetKey: null,
      errKeys: {},
      hiddenChannels: view.hiddenChannels,
      seriesOrder: view.seriesOrder,
      seriesStyles: view.seriesStyles,
      seriesLabels: view.seriesLabels,
      yAxisOf: view.yAxisOf,
      pointLabels: view.pointLabels,
      legendLook: view.legendLook,
      moreLegends: view.moreLegends,
    },
    removedCol,
  );
  return {
    ...view,
    yAxisOf: remapped.yAxisOf ?? view.yAxisOf,
    pointLabels: remapped.pointLabels ?? null,
    ...(remapped.legendLook ? { legendLook: remapped.legendLook } : {}),
    ...(remapped.moreLegends ? { moreLegends: remapped.moreLegends } : {}),
    hiddenChannels: remapped.hiddenChannels,
    seriesOrder: remapped.seriesOrder,
    seriesStyles: remapped.seriesStyles,
    seriesLabels: remapped.seriesLabels,
  };
}

/** Remap the channel-keyed view state of every window bound to `datasetId`
 *  after `removedCol` disappears — the per-window analogue of `remapViewChannels`.
 *  A background `PlotWindow` keeps its OWN PlotView copy of these fields, so
 *  remapping only the live singleton leaves those stale (a hidden/styled channel
 *  in an unfocused window would follow the shifted column). Generic over the
 *  window shape so this module stays store-free; windows with a `null` datasetId
 *  (panels, snapshots) are left untouched. */
export function remapWindowViews<W extends { datasetId: string | null; view: ViewChannelState }>(
  windows: readonly W[],
  datasetId: string,
  removedCol: ColumnShift,
): W[] {
  return windows.map((w) =>
    w.datasetId === datasetId
      ? { ...w, view: { ...w.view, ...remapViewChannels(w.view, removedCol) } }
      : w,
  );
}

/** A source column removed (or inserted) in dataset `id`: every graph curve
 *  reading that source follows its column. A curve whose X or Y WAS the
 *  removed column is marked missing (-1) and drawn empty -- never shifted onto
 *  the neighbouring column (fail closed). `null` when no graph reads `id`. */
export function remapLinkedCurveSources(
  datasets: readonly Dataset[],
  id: string,
  shift: ColumnShift,
): Dataset[] | null {
  const move = (c: number): number => (c < 0 ? c : (remapChannel(c, shift) ?? -1));
  let changed = false;
  const next = datasets.map((d) => {
    if (!d.linkedCurves?.some((c) => c.datasetId === id)) return d;
    changed = true;
    const linkedCurves = d.linkedCurves.map((c) =>
      c.datasetId !== id ? c : { ...c, yKey: move(c.yKey), xKey: c.xKey === null ? null : move(c.xKey) },
    );
    return { ...d, linkedCurves };
  });
  return changed ? next : null;
}
