// How the menus show STATE (GUI_REDESIGN_PLAN principle 2): a boolean command
// is a check row named for the thing, a cycle command is a radio group of its
// values. The commands themselves keep their ids, palette labels and
// shortcuts; only their menu rows differ. One table here
// (`menuStateRows`, read by components/Shell/appMenuModel.ts, so it also covers
// the commands published outside `buildAppActions`), rather than a field on
// each command module, several of which sit at their line ceilings.
//
// Lazy-only. Evaluated when a menu opens, never at build time.

import type { ContextMenuItem } from "../components/overlays/contextMenuTypes";
import type { StoreGet } from "../lib/exportActive";
import type { TickMode } from "../lib/axisFormat";
import { MAX_LINK_GROUP } from "../lib/plotWindows";
import { plotGridOn } from "../lib/statGridSwitch";
import { formulaView, resolveWorksheetTarget } from "../lib/worksheetTarget";
import type { Action } from "../store/commands";
import { stackLayoutOn } from "../store/plotViewSettings";
import { useApp } from "../store/useApp";

type State = ReturnType<StoreGet>;
const now = () => useApp.getState();
const focused = (s: State) => s.plotWindows.find((w) => w.id === s.focusedWindowId);
const activeSheet = (s: State) => s.datasets.find((d) => d.id === (s.worksheetId ?? s.activeId));

/** id -> the check row's name and state. */
const CHECKS: Readonly<Partial<Record<string, { label: string; on: (s: State) => boolean }>>> = {
  grid: { label: "Grid lines", on: plotGridOn }, // a statistics plot's grid lives on its axes
  legend: { label: "Legend", on: (s) => s.showLegend },
  statMode: { label: "Statistics view", on: (s) => s.statMode },
  stacked: { label: "Stacked layout", on: stackLayoutOn },
  "protect-sheet": { label: "Protect sheet", on: (s) => !!activeSheet(s)?.protectedSheet },
  "show-formulas": {
    label: "Show formulas",
    on: (s) => {
      const t = resolveWorksheetTarget(s);
      return t.kind === "worksheet" && !!formulaView(t.key)?.on;
    },
  },
};

/** One radio group under its header; `values` are [value, label] pairs. `current` is read again on the click:
 *  picking the checked row does nothing (the setters record an undo step, and a macro step, even for no change). */
function radios<T>(header: string, values: readonly (readonly [T, string])[], current: () => T, pick: (v: T) => void): ContextMenuItem[] {
  const checked = current();
  const run = (v: T) => () => {
    if (v !== current()) pick(v);
  };
  return [{ header }, ...values.map(([v, label]): ContextMenuItem => ({ label, radio: true, checked: v === checked, run: run(v) }))];
}

const SCALES = [["linear", "Linear"], ["log", "Log"], ["reciprocal", "Reciprocal"]] as const;
const TICKS = [["auto", "Auto"], ["fixed", "Fixed"], ["sci", "Scientific"], ["eng", "Engineering"]] as const;
/** The modes the radios do not offer (the Axis dialog sets them): named by a checked, disabled row while on. */
const DIALOG_TICKS: Readonly<Partial<Record<TickMode, string>>> = { date: "Date (UTC)", time: "Time (UTC)", datetime: "Date + time (UTC)", clock: "Time of day" };
function tickRadios(header: string, current: () => TickMode, pick: (v: TickMode) => void): ContextMenuItem[] {
  const rows = radios<TickMode>(header, TICKS, current, pick);
  const other = DIALOG_TICKS[current()];
  const title = "Set in the Axis dialog. Picking another format replaces it.";
  return other ? [...rows, { label: other, radio: true, checked: true, disabled: true, title, run: () => {} }] : rows;
}
const RECALC = [["auto", "Automatic"], ["manual", "Manual"], ["off", "Off"]] as const;
const DENSITY = [["compact", "Compact"], ["regular", "Regular"], ["comfy", "Comfortable"]] as const;
const ACCENTS = [["violet", "Violet"], ["teal", "Teal"], ["ocean", "Ocean"], ["amber", "Amber"], ["rose", "Rose"]] as const;
const THEMES = [["system", "System"], ["light", "Light"], ["dark", "Dark"]] as const;
const BACKGROUNDS = [["theme", "Theme"], ["light", "Light"], ["dark", "Dark"]] as const;
const LINKS = [[null, "None"], ...Array.from({ length: MAX_LINK_GROUP }, (_, i) => [i + 1, `Group ${i + 1}`] as const)] as const;

/** Edit one field of the focused window as one undo step. */
function patchWindow(what: string, patch: { linkGroup: number | null }): void {
  const s = now();
  s.recordHistory(what);
  useApp.setState({ plotWindows: s.plotWindows.map((w) => (w.id === s.focusedWindowId ? { ...w, ...patch } : w)) });
}

/** id -> the rows the menu shows in place of the command ([] = none: another row covers it). */
const GROUPS: Readonly<Partial<Record<string, (chord: string | undefined) => ContextMenuItem[]>>> = {
  xLog: () => radios("X axis scale", SCALES, () => now().xScale, (v) => now().setXScale(v)),
  yLog: () => radios("Y axis scale", SCALES, () => now().yScale, (v) => now().setYScale(v)),
  "scale-x-log": () => [],
  "scale-x-linear": () => [],
  "scale-y-log": () => [],
  "scale-y-linear": () => [],
  xTickFormat: () => [
    {
      label: "Tick format",
      submenu: [
        ...tickRadios("X axis", () => now().xFmt.mode, (mode) => now().setXFmt({ ...now().xFmt, mode })),
        ...tickRadios("Y axis", () => now().yFmt.mode, (mode) => now().setYFmt({ ...now().yFmt, mode })),
      ],
    },
  ],
  yTickFormat: () => [],
  "panel-fit": () => [
    {
      label: "Panel fit",
      submenu: radios(
        "Multi-panel fit",
        [["frames", "Letterbox"], ["window", "Fill the window"], ...(now().pageSetup ? [["page", "Origin page"] as const] : [])] as const,
        () => now().panelFit,
        (v) => now().setPanelFit(v),
      ),
    },
  ],
  "recalc-mode": () =>
    radios("Recalculation mode", RECALC, () => now().recalcMode, (v) => {
      now().setRecalcMode(v);
      now().setStatus(`recalc mode: ${v === "off" ? "off (nothing is tracked)" : v}`);
    }),
  theme: (chord) => {
    const rows = radios("Theme", THEMES, () => now().themeMode, (v) => now().setThemeMode(v));
    // The chord flips light / dark: it sits on the row it would pick.
    const next = now().theme === "dark" ? "Light" : "Dark";
    return rows.map((r) => ("label" in r && r.label === next && chord ? { ...r, shortcutLabel: chord } : r));
  },
  density: () => radios("Density", DENSITY, () => now().density, (v) => now().setDensity(v)),
  accent: () => [{ label: "Accent color", submenu: radios("Accent color", ACCENTS, () => now().accent, (v) => now().setAccent(v)) }],
  "window-bg-cycle": () =>
    radios("Window background", BACKGROUNDS, () => focused(now())?.bg ?? "theme", (v) => {
      const id = now().focusedWindowId;
      if (id) now().setWindowBg(id, v);
    }),
  "window-link-cycle": () =>
    radios<number | null>("Link window group", LINKS, () => focused(now())?.linkGroup ?? null, (linkGroup) => patchWindow("change window link", { linkGroup })),
};

/** Every command whose menu rows differ from its palette entry. */
export const MENU_STATE_IDS: readonly string[] = [...Object.keys(CHECKS), ...Object.keys(GROUPS)];

/** The menu presentation of command `id`: a renamed check row, a radio group
 *  in its place, or undefined for an ordinary command row. */
export function menuState(
  id: string,
  chord?: string,
): { check: { label: string; checked: boolean } } | { rows: ContextMenuItem[] } | undefined {
  const check = CHECKS[id];
  if (check) return { check: { label: check.label, checked: check.on(now()) } };
  const group = GROUPS[id];
  return group ? { rows: group(chord) } : undefined;
}

/** Old menu labels of non-core commands (shortened, UX menus audit N5): kept as search terms. Lazy here,
 *  not in the eager legacyLabels.ts. */
const OLD_LABELS: Readonly<Record<string, string>> = {
  "map-analysis": "Map peaks 2D peak fit volume integrate ROI integ2",
  "map-ops": "Map operations crop flip rotate level map math levelling leveling",
  "map-grid": "XYZ gridding kriging shepard renka-cline log grid map formula pixel",
  magtools: "Magnetometry background units Curie-Weiss",
  reflview: "Reflectometry view data model SLD",
  digitizer: "Graph digitizer trace a curve from an image",
  distribution: "Distribution histogram normality of a column",
  multivar: "Multivariate correlation SPLOM PCA",
  "variability-chart": "Variability chart nested ANOVA variance components",
  "stats-chooser": "Test chooser which stats test run it",
  "stats-tests": "Statistical tests normality paired Dunnett regression power control charts capability life data",
  "fit-y-by-x": "Fit Y by X oneway bivariate contingency",
  "fit-model": "Fit model least squares effects LS means",
  profiler: "Profiler prediction contour desirability",
  doe: "Design of experiments factorial screening response surface",
  "graph-builder": "Graph Builder drag columns into X Y Group wells",
  calculators: "DiraCulator materials calculators",
};

/** `actions` with the old menu labels as search terms. */
export function withMenuState(actions: Action[]): Action[] {
  return actions.map((a) => {
    const old = OLD_LABELS[a.id];
    return old ? { ...a, keywords: a.keywords ? `${a.keywords} ${old}` : old } : a;
  });
}
