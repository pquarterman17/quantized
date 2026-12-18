// The first plot of a freshly imported dataset (UX audit 8, lane UX8-A), the
// lazy half: `withFirstPlot` runs `lib/firstPlot.ts` once at import (and on a
// re-import) and stores the picks as `metadata.first_plot`, which the eager
// `datasetViewDefaults` (store/windowDefaults.ts) only has to read; and
// `presentFirstPlot` says in the import toast what was picked, with a
// one-click way back, and opens a gridded x, y, z table as a map. Reached
// only from the lazy import / re-import chunks.
import { firstPlot, xLogSpan, type FirstPlotHint, type OmitReason } from "../lib/firstPlot";
import { monitorWhy } from "../lib/firstPlotMonitorWhy";
import { ensureMapGate } from "../lib/mapdata";
import { textAxisFallbackChannel } from "../lib/modeling";
import { confirmErrorBindings } from "../lib/errorRoleConfirm";
import { figureSeedErrorBindings } from "../lib/errorRoles";
import { defaultDenseChannels } from "../lib/plotdata";
import { techniqueOf, techniqueViewDefaults } from "../lib/techniqueDefaults";
import type { Dataset } from "../lib/types";
import { xErrorCandidate } from "../lib/xErrorCandidate";
import { TOAST_ACTION_TTL, toast, type ToastAction } from "./toasts";
import type { AppState } from "./useApp";
import { bookErrorLayer } from "./windowDefaults";

/** The notice's "Line plot": classic goes back to the Plot tab; the window layout (no stage tabs,
 *  WORKSPACE_LAYOUT_PLAN P5) closes the map window the import opened, leaving the line plot's window. */
export function lineInsteadOfMap(s: AppState, datasetId: string): void {
  if (s.layoutMode !== "windows") return s.setStageTab("plot");
  const map = s.plotWindows.find((w) => w.kind === "map" && w.datasetId === datasetId);
  if (map) s.closeWindow(map.id);
}

/** Most series an Origin worksheet's first plot draws. */
export const MAX_BOOK_SERIES = 8;
/** Most series any other import's first plot draws (a 49-channel file drew
 *  ~5M points per frame): the rest stay in Channels, and the import toast
 *  says "N more not plotted" with a "Plot all" button. */
export const MAX_AUTO_SERIES = 12;

/** The `why` / `capped` of the hint: monitors and extra units by column, the series cap as a count. */
function omittedHint(omitted: Record<number, OmitReason>): Pick<FirstPlotHint, "why" | "capped"> {
  const why: NonNullable<FirstPlotHint["why"]> = {};
  let capped = 0;
  for (const [c, r] of Object.entries(omitted)) {
    if (r === "cap") capped++;
    else why[Number(c)] = r;
  }
  return { ...(Object.keys(why).length ? { why } : {}), ...(capped ? { capped } : {}) };
}

/** `ds` with its first plot stored in `metadata.first_plot` (any earlier one
 *  dropped; none stored when nothing changes). Never for a parser-flagged 2-D
 *  map. An Origin book gets it too (its designations still decide the hidden
 *  channels, via `bookErrorLayer`), capped at MAX_BOOK_SERIES: a raw project
 *  worksheet is not a graph, and 33 columns against the first is noise. Its
 *  recovered graphs, when it has any, replace this view on import. */
export function withFirstPlot(ds: Dataset): Dataset {
  const { first_plot: _earlier, ...md } = ds.data.metadata ?? {};
  const plain = { ...ds, data: { ...ds.data, metadata: md } };
  if (md.is2D === true || ds.data.labels.length === 0) return plain;
  const xKey = textAxisFallbackChannel(ds);
  const hidden = bookErrorLayer(ds).hiddenChannels;
  const fp = firstPlot(ds.data, xKey, hidden, md.origin_book != null ? MAX_BOOK_SERIES : MAX_AUTO_SERIES);
  if (!fp.yKeys && !fp.y2Keys && !fp.logDecades) return plain;
  const hint: FirstPlotHint = {
    of: ds.data.labels,
    ...(fp.yKeys ? { y: fp.yKeys } : {}),
    ...(fp.y2Keys ? { y2: fp.y2Keys } : {}),
    ...(fp.logDecades ? { log: fp.logDecades } : {}),
    ...omittedHint(fp.yKeys ? fp.omitted : {}),
  };
  const monitors = Object.entries(hint.why ?? {}).filter(([, r]) => r === "monitor").map(([c]) => Number(c));
  if (monitors.length) hint.detail = Object.fromEntries(monitors.map((c) => [c, monitorWhy(ds.data, c, xKey)]));
  return { ...ds, data: { ...ds.data, metadata: { ...md, first_plot: hint } } };
}

const same = (a: readonly unknown[] | null | undefined, b: readonly unknown[] | null | undefined): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Toast what the first plot of the just-imported `id` did, if anything:
 *  "opened as a map" (Line plot), "log Y" (Linear Y), "Voltage on the right Y
 *  axis", "Temperature not plotted" (Plot all). Only while `id` is still
 *  active and each pick is still in the view; false when there was nothing
 *  to say (the caller then shows its plain toast). */
export async function presentFirstPlot(get: () => AppState, lead: string, id: string): Promise<boolean> {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds || get().activeId !== id) return false;
  const notes: string[] = [];
  const actions: ToastAction[] = [];
  const d = ds.data;
  const md = d.metadata;
  // An x, y, z table opens as a map when its two axes share a non-empty unit (x, y
  // in mm; 2θ, ω in deg) and cover a regular grid: the Map tab's own gate
  // (lib/mapdata), so the tab exists. Never for a parser-hinted or
  // technique-tagged file: "Field, Moment, Temperature" at a few setpoints
  // is a grid too, but its plot is M(H).
  const mapLike =
    d.labels.length === 2 && get().xKey === null && (d.units[0] ?? "").trim() !== "" &&
    (d.units[0] ?? "") === String(md.x_column_unit ?? "") &&
    md.origin_book == null && md.default_value_channels === undefined && techniqueOf(ds) === "generic";
  let mapped = false;
  // The table's grid gate is not enough (any two repeating columns pass it):
  // x and y1 themselves must tile.
  if (
    mapLike && get().stageTab === "plot" && (await ensureMapGate(d)) && (await import("../lib/mapGate")).hasGridPair(d, 0) &&
    get().activeId === id && get().stageTab === "plot"
  ) {
    get().setStageTab("map");
    mapped = true;
    notes.push("opened as a map");
    actions.push({ label: "Line plot", onClick: () => lineInsteadOfMap(get(), id) });
  }
  const s = get();
  const fp = md.first_plot as FirstPlotHint | undefined;
  // A log-spaced sweep (frequency, q) opens linear: OFFER log X by the Y rule, never apply it.
  const xDecades = !mapped && s.activeId === id && s.xScale !== "log" ? xLogSpan(d, s.xKey) : 0;
  if (xDecades) {
    notes.push(`X spans ${xDecades} decades`);
    actions.push({ label: "Log X", onClick: () => get().setXScale("log") });
  }
  if (s.activeId !== id || !fp || !same(fp.of, d.labels)) return finish(lead, notes, actions);
  if (fp.log && s.yScale === "log" && techniqueViewDefaults(ds).yScale !== "log") {
    notes.push(`log Y (data spans ${fp.log} decades)`);
    actions.push({ label: "Linear Y", onClick: () => get().setYScale("linear") });
  }
  if (fp.y2 && same(s.y2Keys, fp.y2)) notes.push(`${fp.y2.map((c) => d.labels[c]).join(", ")} on the right Y axis`);
  // On a map the Plot tab's columns are a detail; Line plot is the way back.
  if (fp.y && same(s.yKeys, fp.y) && !mapped) {
    const shown = fp.y;
    const left = defaultDenseChannels(d, s.xKey).filter((c) => !shown.includes(c) && !s.hiddenChannels.includes(c));
    if (left.length > 0) {
      const names = left.slice(0, 3).map((c) => d.labels[c]).join(", ");
      notes.push(`${names}${left.length > 3 ? ` and ${left.length - 3} more` : ""} not plotted`);
      // One left-off quantity (Temperature) gets the free right axis; more
      // than one unit is never crammed onto one Y2, so those join Y1.
      const oneUnit = !fp.y2 && new Set(left.map((c) => d.units[c] ?? "")).size === 1;
      actions.push({
        label: "Plot all",
        onClick: () => {
          get().setYKeys(null);
          if (oneUnit) get().setY2Keys(left);
        },
      });
      // A left-off column named like the X axis's error ("dq" beside "q") is offered, never bound on its own.
      const xErr = xErrorCandidate(ds, left);
      if (xErr !== null) {
        actions.push({
          label: "Bind as X error",
          onClick: () => {
            const cur = get().datasets.find((x) => x.id === id);
            if (!cur) return;
            const roles = cur.errorRoles ?? figureSeedErrorBindings(cur);
            if (roles.some((r) => r.channel === xErr)) return;
            const added = { channel: xErr, target: -1, axis: "x" as const, side: "both" as const };
            get().setErrorRoles(id, [...roles, added]);
            confirmErrorBindings(id, [added]);
          },
        });
      }
    }
  }
  return finish(lead, notes, actions);
}

function finish(lead: string, notes: string[], actions: ToastAction[]): boolean {
  if (notes.length === 0) return false;
  toast(`${lead} — ${notes.join("; ")}`, "ok", { actions, ttlMs: TOAST_ACTION_TTL * 2, replaces: "import" });
  return true;
}
