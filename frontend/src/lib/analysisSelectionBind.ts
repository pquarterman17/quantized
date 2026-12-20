// Several worksheets in one analysis (a batch, a peak table, a Magnetometry batch...): the FIRST item of a selection
// is the reference (the plotted worksheet: its X, Y and error columns are what the user picked); every other
// worksheet's columns are bound to the reference's by NAME and unit, through the same comparison as recipes
// (lib/columnMatch.ts `bindColumn` / `xRefusal`, which lib/recipeBatchBind.ts uses too). A worksheet with a missing, doubled or other-unit column is
// listed with the reason and not analysed (`columnBinding.refusal`); the others go on. "position" matches by the
// reference's column positions instead (names not compared, units still are). An item the user set by hand
// (`columnBinding.by === "user"`) and a saved result's selection ("result-rerun") keep exactly the columns they
// recorded. Pure.

import { errKeysFromBindings } from "./errorRoles";
import { bindColumn, xOf, xRefusal, type MatchBy, type WantedColumn } from "./columnMatch";
import type { AnalysisSelection, AnalysisSelectionItem } from "./analysisSelection";
import type { Dataset } from "./types";

const col = (ds: Dataset, k: number): WantedColumn => ({ name: ds.data.labels[k] ?? "", unit: (ds.data.units[k] ?? "").trim() });

/** The X column an item reads: a channel's name and unit, or the worksheet X. */
export function itemX(ds: Dataset, xKey: number | null): WantedColumn {
  return xKey === null ? xOf(ds) : col(ds, xKey);
}

/** "X x (mm); Y signal (cts)": what an item will read, shown before a run. */
export function itemColumnsText(item: AnalysisSelectionItem, ds: Dataset | undefined): string {
  if (!ds) return "—";
  const show = (c: WantedColumn) => (c.unit ? `${c.name} (${c.unit})` : c.name);
  const ys = item.yKeys.map((k) => show(col(ds, k))).join(", ");
  return item.columnBinding?.refusal ? "—" : `X ${show(itemX(ds, item.xKey))}; Y ${ys || "—"}`;
}

function bindItem(ref: { ds: Dataset; item: AnalysisSelectionItem }, item: AnalysisSelectionItem, ds: Dataset, matchBy: MatchBy, units: boolean): AnalysisSelectionItem {
  if (item.columnBinding?.by === "user") return item;
  const refusals: string[] = [];
  const notes: string[] = [];
  // X: the reference's X column, as the worksheet reads it (its designated X channel, or its own X).
  let xKey = item.xKey;
  if (ref.item.xKey !== null) {
    const hit = bindColumn(col(ref.ds, ref.item.xKey), ds.data, matchBy, ref.item.xKey, units);
    if ("refusal" in hit) refusals.push(`X: ${hit.refusal}`);
    else xKey = hit.col;
  } else {
    const why = xRefusal(itemX(ref.ds, null), itemX(ds, item.xKey), matchBy, units);
    if (why) refusals.push(why);
  }
  // Y: the reference's first Y is required; further ones are bound where the worksheet has them.
  const yKeys: number[] = [];
  ref.item.yKeys.forEach((k, i) => {
    const hit = bindColumn(col(ref.ds, k), ds.data, matchBy, k, units);
    if ("refusal" in hit) {
      if (i === 0) refusals.push(`Y: ${hit.refusal}`);
      else notes.push(`${col(ref.ds, k).name} is not bound on this worksheet and was left out (${hit.refusal})`);
    } else if (!yKeys.includes(hit.col)) yKeys.push(hit.col);
  });
  // Error columns: the reference's by name where this worksheet has them, else its own error roles.
  const own = errKeysFromBindings(ds.errorRoles ?? []);
  const errorKeys: Record<number, number> = {};
  ref.item.yKeys.forEach((k, i) => {
    const y = yKeys[i];
    const e = ref.item.errorKeys[k];
    if (y === undefined) return;
    const hit = e === undefined ? null : bindColumn(col(ref.ds, e), ds.data, matchBy, e, units);
    if (hit && "col" in hit) errorKeys[y] = hit.col;
    else if (own[y] !== undefined) errorKeys[y] = own[y]!;
    // The reference carries an error column this worksheet cannot match: keep the fallback, but SAY which, so one
    // batch never mixes weighted and unweighted fits without a word.
    if (e !== undefined && !(hit && "col" in hit)) {
      const name = col(ref.ds, e).name;
      notes.push(own[y] !== undefined
        ? `no error column “${name}” (${(hit as { refusal: string }).refusal}): used its own error column “${ds.data.labels[own[y]!] ?? ""}”`
        : `no error column “${name}” (${(hit as { refusal: string }).refusal}): fitted without weights`);
    }
  });
  const columnBinding = { by: matchBy, ...(refusals.length ? { refusal: [...new Set(refusals)].join("; ") } : {}), ...(notes.length ? { notes } : {}) };
  return refusals.length ? { ...item, yKeys: [], errorKeys: {}, columnBinding } : { ...item, xKey, yKeys, errorKeys, columnBinding };
}

/** Tools whose batch carries each worksheet's own units through to its row (the magnetometry hysteresis batch converts
 *  Oe/T and emu/A·m² per worksheet and shows them beside every row; optical gap flags a worksheet whose X unit differs
 *  from the batch's): their worksheets are bound by name only. */
const UNITS_PER_ROW: ReadonlySet<string> = new Set(["hysteresis", "optical-gap"]);

/** `selection` with every item after the first bound to the first one's columns (see the module note). `toolId`:
 *  the tool's own unit rule (above). */
export function bindSelectionItems(selection: AnalysisSelection, datasets: readonly Dataset[], matchBy: MatchBy, toolId = ""): AnalysisSelection {
  if (selection.source === "result-rerun" || selection.items.length < 2) return selection;
  const first = selection.items[0]!;
  const refDs = datasets.find((d) => d.id === first.datasetId);
  if (!refDs || first.yKeys.length === 0) return selection;
  const ref = { ds: refDs, item: first };
  return {
    ...selection,
    matchBy,
    items: selection.items.map((item, i) => {
      const ds = i === 0 ? undefined : datasets.find((d) => d.id === item.datasetId);
      return ds ? bindItem(ref, item, ds, matchBy, !UNITS_PER_ROW.has(toolId)) : item;
    }),
  };
}
