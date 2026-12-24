// "Split by column value…" dialog (MAIN_PLAN #26). Opened from a
// DatasetRow's context menu or the Analyze-menu/⌘K "Split by column
// value…" command (appCommands.ts) via `useApp.openSplitDialog(id)`, which
// sets `splitDialogTargetId` (store/split.ts). Modal-backdrop convention
// borrowed from ParamDialog/ConfirmDialog, but custom-bodied — neither
// generic dialog fits a column picker + tolerance field + a LIVE preview
// list that recomputes on every keystroke (the plan's discoverability
// requirement: show the detected groups — value -> row count — before
// anything commits). All grouping math is lib/datasetsplit.ts (unit-tested
// there); this file only renders it and calls the store action on confirm.

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";

import {
  autoTolerance,
  columnValues,
  isCategoricalColumn,
  tooManyGroups,
  SPLIT_GROUP_CAP,
} from "../../lib/datasetsplit";
import { pickDefaultSplitColumn } from "../../lib/datasetsplitDefault";
import { withTextGroupChannels } from "../../lib/groupableColumns";
import { computeSplit, splitChildData } from "../../lib/splitCompute";
import TransformPreviewTable from "./TransformPreviewTable";
import TransformWarningList from "./TransformWarningList";
import { NumberField } from "../primitives/NumberField";
import { Button, Select } from "../primitives";
import { useApp } from "../../store/useApp";
import { useDialogFocus } from "./useDialogFocus";
import { useEscapeSurface } from "../../lib/escapeStack";
import { DialogSurface } from "./DialogSurface";

export default function SplitDatasetDialog() {
  const targetId = useApp((s) => s.splitDialogTargetId);
  const datasets = useApp((s) => s.datasets);
  const close = useApp((s) => s.closeSplitDialog);
  const splitDatasetByColumn = useApp((s) => s.splitDatasetByColumn);
  const dataset = datasets.find((d) => d.id === targetId);
  // The sheet with its CSV text columns appended as categorical channels: the split column choices.
  // Only the column list and the grouping read it; the children are cut from `dataset` itself.
  const grouped = dataset ? withTextGroupChannels(dataset) : undefined;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const [col, setCol] = useState(0);
  const [toleranceText, setToleranceText] = useState("0");
  // Which group's rows the preview table shows (P2.5 live data preview),
  // tagged with the split it indexes: the dialog is keep-mounted, so a pick
  // must not carry to another dataset, column or tolerance.
  const [focusPick, setFocusPick] = useState({ split: "", index: 0 });

  // Re-seed the column every time the dialog opens for a (possibly different)
  // dataset — never carry a stale pick from the last time it was open on some
  // other row. The tolerance follows the COLUMN, in the effect below.
  // Only on a genuine open (targetId change), not every dataset edit.
  const seedColumn = useEffectEvent(() => {
    if (dataset) setCol(pickDefaultSplitColumn(dataset));
  });
  useEffect(() => seedColumn(), [targetId]);

  // A tolerance is a distance in the CHOSEN COLUMN's own units, so it is
  // meaningless the moment the column changes and has to be re-derived (found
  // in the BUG-008 review round, MEDIUM 5): since the default column is now
  // frequently a categorical one — whose tolerance field is HIDDEN — the seed
  // could be `autoTolerance` over dimensionless level codes, and switching to
  // a physical column then presented that index-scale number as, say, Tesla.
  // Measured before the fix: a field column arrived pre-filled "1 T" (from
  // codes [0,1,2]) and previewed six one-row groups where its own
  // `autoTolerance` of 1.8 previews one group. Re-seeding discards whatever
  // the user typed for the PREVIOUS column, which is correct — that number
  // described a different quantity.
  //
  // NO `col < 0` SPECIAL CASE (round-2 review, HIGH 1 — this fix's own
  // regression). The predecessor effect read `def < 0 ? "0" : ...`, where
  // `def` was `pickDefaultSplitColumn`'s return and `-1` could ONLY mean "this
  // dataset has no channels at all". Here `col` is the USER's pick, and -1 is
  // a first-class option the Select offers ("x (time/axis)"), so carrying that
  // guard over seeded tolerance 0 for a perfectly ordinary continuous x sweep:
  // measured on a PPMS-shaped x (4 setpoints x 5 wobble reads) it previewed 20
  // groups instead of 4, and Confirm was ENABLED, so it committed 20 singleton
  // datasets. `columnValues` already handles -1 (it returns a copy of
  // `data.time`), so the x column needs no special case — it needs the same
  // treatment as any other.
  //
  // Keyed on the column INDEX, not on the column's identity: if the dataset is
  // replaced while the dialog is open and a different quantity lands at the
  // same index, the tolerance stays in the old column's units. Keying on the
  // dataset as well would fix that but re-seed on EVERY edit, wiping a
  // tolerance the user typed while a recalc lands — the worse of the two, so
  // this is a deliberate trade, not an oversight.
  const seedTolerance = useEffectEvent((column: number) => {
    if (!dataset) return;
    setToleranceText(String(autoTolerance(columnValues(withTextGroupChannels(dataset).data, column))));
  });
  // Keyed on the column (and the open), not on every dataset edit.
  useEffect(() => seedTolerance(col), [targetId, col]);

  // Esc closes even when focus isn't inside the dialog. R1 (P3.3): a `modal`
  // surface in `lib/escapeStack.ts` — a true backdrop modal outranks every
  // other registry surface, and the registry is what orders two of these
  // against EACH OTHER, which window-capture could not.
  // FIXED 2026-09-19 (BUG-018, P3.3 round 9) — see `lib/escapeStack.ts`'s
  // `modal` layer. That layer also suspends the registry's `isEditingTarget`
  // bail, which matters here: this dialog's landing spot is the Column
  // `<select>`, and on the `window` layer Escape from there did nothing.
  //
  // Gated on the SAME condition as the render below and as `useDialogFocus`,
  // not on `targetId` alone (round 9 review). A stale or missing id renders
  // nothing, and a surface registered with nothing on screen is a modal that
  // eats the keystroke — and since nothing below a modal is offered the key,
  // the surface underneath never acts either, so Escape would simply do
  // nothing while the user looks at an unobstructed app. The gating mismatch
  // predates this fix; the modal layer is what makes the swallow total, so it
  // is closed here.
  useEscapeSurface(
    "modal",
    () => {
      close();
      return true;
    },
    targetId !== null && dataset !== undefined,
  );

  // R1: focus-in, Tab trap, restore-to-opener. Landing spot: the Column
  // select — it's the FIRST decision (it also decides whether Tolerance even
  // renders below it), so the hook's default first-focusable is already the
  // meaningful one.
  useDialogFocus(dialogRef, targetId !== null && dataset !== undefined);

  // Derived values + the live-preview memo run UNCONDITIONALLY (same hook
  // count every render) — the "no dataset" case is handled by returning an
  // empty result, not by skipping the hook, so toggling the dialog
  // open/closed across renders of this ALWAYS-MOUNTED component (see
  // AppOverlays.tsx) never changes React's hook call order.
  const categorical = dataset ? isCategoricalColumn(grouped!, col) : false;
  const tolerance = Number(toleranceText);
  const validTolerance = Number.isFinite(tolerance) && tolerance >= 0;
  // Non-empty text that fails to parse (or is negative) is a hard error, not
  // a silent "use auto" — the Confirm button is disabled for it below rather
  // than substituting a value the label wouldn't reflect.
  const toleranceInvalid = !categorical && toleranceText.trim() !== "" && !validTolerance;
  // ONE canonical resolved tolerance, fed to BOTH the live preview and the
  // commit call below — they can never disagree (bug: invalid tolerance
  // text used to preview as "auto" but commit as the raw NaN/negative
  // number, since `splitColumn`'s `tolerance ?? autoTolerance(...)` only
  // catches null/undefined, not NaN/negative).
  const resolvedTolerance = categorical || !validTolerance ? undefined : tolerance;
  // P2.5: the SAME compute the commit runs (lib/splitCompute.ts, called by
  // store/split.ts's splitDatasetByColumn) — groups AND warnings.
  const result = useMemo(() => {
    if (!dataset) return { groups: [], warnings: [] };
    return computeSplit(dataset, col, resolvedTolerance);
  }, [dataset, col, resolvedTolerance]);
  const split = `${targetId}|${col}|${resolvedTolerance}`;
  const focus = focusPick.split === split ? Math.min(focusPick.index, result.groups.length - 1) : 0;
  const focusGroup = result.groups[focus];
  const child = useMemo(
    () => (dataset && focusGroup ? splitChildData(dataset.data, focusGroup, result.warnings) : null),
    [dataset, focusGroup, result.warnings],
  );

  if (!targetId || !dataset) return null;

  const groups = result.groups;
  const overCap = tooManyGroups(groups);
  const canSplit = groups.length >= 2 && !overCap && !toleranceInvalid;

  const columnOptions = [
    { value: "-1", label: "x (time/axis)" },
    ...grouped!.data.labels.map((label, i) => ({ value: String(i), label: label || `column ${i + 1}` })),
  ];

  const runSplit = (): void => {
    if (!canSplit) return;
    void splitDatasetByColumn(targetId, col, resolvedTolerance);
  };

  return (
    <DialogSurface>
    <div className="qz-overlay-backdrop" onMouseDown={close}>
      <div
        className="qzk-glass qz-dialog"
        role="dialog"
        aria-labelledby={titleId}
        ref={dialogRef}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && canSplit) runSplit();
          // Escape is deliberately let through (BUG-018): it belongs to the
          // `modal` surface registered above, and that dispatcher listens on
          // `window` in the BUBBLE phase. Measured — a React synthetic
          // `stopPropagation()` calls `stopPropagation()` on the native event
          // at the React root container, so stopping Escape here made the
          // registry's listener unreachable from inside this dialog.
          if (e.key !== "Escape") e.stopPropagation();
        }}
      >
        <h2 id={titleId}>Split by column value</h2>
        <div className="qz-ws-row">
          <span className="k">Column</span>
          <Select
            aria-label="Split column"
            options={columnOptions}
            value={String(col)}
            onChange={(e) => setCol(Number(e.target.value))}
          />
        </div>
        {!categorical && (
          <div className="qz-ws-row">
            <span className="k">Tolerance</span>
            <NumberField
              aria-label="Tolerance"
              aria-invalid={toleranceInvalid}
              value={toleranceText}
              onChange={setToleranceText}
              unit={col >= 0 ? grouped!.data.units[col] : undefined}
            />
            {toleranceInvalid && (
              <span className="qzk-ds-meta" style={{ color: "var(--danger, #d33)" }}>
                enter a number ≥ 0
              </span>
            )}
          </div>
        )}
        <div role="group" aria-label="Detected groups" style={{ maxHeight: 260, overflowY: "auto", marginTop: 8, display: "grid", gap: 4 }}>
          {overCap ? (
            <div className="qzk-ds-meta" style={{ color: "var(--danger, #d33)" }}>
              {groups.length} groups detected — too many to split at once (cap {SPLIT_GROUP_CAP}).{" "}
              {/* BUG-008 review, MEDIUM 3: a categorical column has no
                  tolerance field (it is hidden right above), so telling the
                  user to widen one is impossible advice — and this case became
                  reachable exactly when the fix started routing level-table
                  and overridden columns to exact-value grouping. Recovery for
                  a categorical column is fewer levels, i.e. Recode. */}
              {categorical
                ? "Pick a different column, or use Recode… to combine levels first."
                : "Pick a different column, or widen the tolerance."}
            </div>
          ) : groups.length === 0 ? (
            <div className="qzk-ds-meta">No groups detected.</div>
          ) : groups.length === 1 ? (
            <div className="qzk-ds-meta">
              Only one group detected ({groups[0].rowIndexes.length} rows) — nothing to split.
            </div>
          ) : (
            groups.map((g) => (
              // Keyed on the group's VALUE, not its label: labels are display
              // text and need not be unique (a malformed level table with two
              // identical names, or two distinct numbers that format to the
              // same string), while `value` is the distinct grouping key by
              // construction — NaN for the single "(other)" catch-all.
              <div key={String(g.value)} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span>{g.label}</span>
                <span className="qzk-ds-meta">{g.rowIndexes.length} rows</span>
              </div>
            ))
          )}
        </div>
        {canSplit && child && (
          <div role="group" aria-label="Split preview" style={{ marginTop: 8 }}>
            <div className="qz-ws-row">
              <span className="k">Preview</span>
              <Select
                aria-label="Preview group"
                options={groups.map((g, i) => ({ value: String(i), label: `group ${i + 1}: ${g.label}` }))}
                value={String(focus)}
                onChange={(e) => setFocusPick({ split, index: Number(e.target.value) })}
              />
            </div>
            <div className="qzk-ds-meta" aria-label="Preview size">
              {`${dataset.name}: ${dataset.data.time.length} rows × ${dataset.data.labels.length} columns → ${groups.length} datasets; this one: ${child.time.length} rows × ${child.labels.length} columns`}
            </div>
            {dataset.pending && (
              <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
                Preview only: counted on the loaded preview of a book that is still loading; the full data is split when you confirm.
              </div>
            )}
            <TransformPreviewTable data={child} />
          </div>
        )}
        {canSplit && <TransformWarningList warnings={result.warnings} />}
        <div className="qz-btn-row">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!canSplit} disabledReason={!canSplit && "The chosen column does not split the data into groups."} onClick={runSplit}>
            Split into {groups.length} datasets
          </Button>
        </div>
      </div>
    </div>
    </DialogSurface>
  );
}
