import type { ContextMenuItem } from "../overlays/ContextMenu";
import { reopenRecent } from "../../lib/reopenRecent";
import type { RecentFile } from "../../lib/recentFiles";
import { recentParentLabel, relativeTime } from "../../lib/recentLabels";
import { recentAnalysisActions, resultsForDataset } from "../../lib/analysisNavigator";
import { useAnalysisCenter } from "../../store/analysisCenter";
import { TECHNIQUE_WORKFLOWS } from "../../lib/techniqueWorkflow";
import { effectiveTechnique } from "../../lib/windowLayout/analysisGuide";
import { techniqueRows } from "./techniqueRows";
import { GENERAL_TOOLS } from "./techniqueMenu";
import { jumpBackInHistory, undoHistoryRows } from "../../lib/undoHistory";
import { type Action } from "../../store/commands";
import { withHookDocs } from "../../commands/hookCommandDocs";
import { useApp } from "../../store/useApp";
import { useRecentProjects } from "../../store/recentProjects";
import { loadMenuRecents } from "../../lib/menuRecents";
import { loadInteractionPrefs } from "../../store/prefs";
import { displayedWindowTitle } from "../../lib/plotWindows";
import { MENU_TREE } from "./menuTree";
import { buildTreeMenu, leaf, menuLeaf } from "./menuTreeBuild";

// Built only when a menu opens, so none of this ships in the eager bundle.

function recentLabel(entry: RecentFile, now: number): string {
  const parent = entry.path ? ` — ${recentParentLabel(entry.path)}` : "";
  return `${entry.name}${parent} · ${relativeTime(entry.at, now)}`;
}

const reopen = (entry: RecentFile) => {
  if (!entry.path)
    useApp.getState().setStatus(`re-select "${entry.name}" to import it`);
  void reopenRecent(useApp.getState(), entry);
};

/** File > Open recent: projects, then data files, then the list's upkeep. */
function openRecentRows(actions: readonly Action[]): ContextMenuItem[] {
  const { recent, clearRecent, removeRecent } = useApp.getState();
  const projects = actions.filter((a) => a.id.startsWith("recent-project-"));
  const now = Date.now();
  const rows: ContextMenuItem[] = [];
  if (projects.length) {
    rows.push({ header: "Projects" });
    for (const p of projects) rows.push({ ...leaf(p, undefined), label: p.label.replace(/^Open recent project: /, "") });
  }
  if (recent.length) {
    rows.push({ header: "Data files" });
    for (const entry of recent) {
      rows.push({
        // A browser keeps no path to a picked file, so a path-less entry can only reopen
        // the import picker (UX10 P2-5): say so instead of promising a reopen.
        label: entry.path ? recentLabel(entry, now) : `Import again: ${recentLabel(entry, now)}`,
        title: entry.path ?? `Opens the import picker: browsers cannot reopen ${entry.name} by path`,
        run: () => reopen(entry),
      });
    }
  }
  // Upkeep covers both lists.
  if (rows.length) {
    const { removeRecentProject, clearRecentProjects } = useRecentProjects.getState();
    const gone = "Remove this entry from the list without deleting its source file";
    rows.push(
      { separator: true },
      {
        label: "Remove from list",
        submenu: [
          ...projects.map((p) => ({ label: p.label.replace(/^Open recent project: /, ""), title: gone, run: () => removeRecentProject(p.id.slice("recent-project-".length)) })),
          ...recent.map((entry) => ({ label: entry.name, title: gone, run: () => removeRecent(entry) })),
        ],
      },
      { label: "Clear recent", run: () => { clearRecent(); clearRecentProjects(); } },
    );
  }
  return rows.length ? [{ label: "Open recent", submenu: rows }] : [];
}

/** Edit's trailing "Undo history" flyout: the last 20 edits, newest first, the
 *  current state marked; a click jumps back to the state after that edit (the
 *  redo stack stays intact). Built per menu open, like Recent. */
export function undoHistoryMenuItems(): ContextMenuItem[] {
  const rows = undoHistoryRows(useApp.getState().history, undefined, useApp.getState().datasets);
  if (!rows.length) {
    return [{ separator: true }, { label: "History", submenu: [], disabled: true, title: "Nothing to undo yet" }];
  }
  return [
    { separator: true },
    {
      label: "History",
      submenu: rows.map((r) => ({
        label: r.label,
        checked: r.current,
        radio: true,
        title: r.current ? "Current state" : `Jump back ${r.stepsBack} step${r.stepsBack === 1 ? "" : "s"} (Redo returns)`,
        run: () => void jumpBackInHistory(useApp.getState, r.stepsBack, r.seq),
      })),
    },
  ];
}

/** Analyze > Recent and suggested: the last five tools run, up to four for
 *  the active worksheet's technique, the correction, and its saved results. Disabled tools stay
 *  listed with their reason (`leaf`). */
function analyzeRecentRows(actions: readonly Action[], formatShortcut: (shortcut: string) => string): ContextMenuItem[] {
  const { analysisResults, activeId, datasets } = useApp.getState();
  const row = (action: Action) => menuLeaf(action, "Analyze", formatShortcut);
  const rows: ContextMenuItem[] = [];
  const recent = recentAnalysisActions(actions, useAnalysisCenter.getState().recent);
  if (recent.length) rows.push({ header: "Recent" }, ...recent.map(row));
  const active = datasets.find((d) => d.id === activeId);
  if (active) {
    const workflow = TECHNIQUE_WORKFLOWS[effectiveTechnique(active).technique];
    const byId = new Map(actions.filter((a) => a.group === "Analyze").map((a) => [a.id, a]));
    // The technique's own tools first; the general ones are in the Analyze menu itself too.
    const suggested = [...new Set(workflow.stages.flatMap((stage) => stage.actions))]
      .sort((a, b) => Number(GENERAL_TOOLS.includes(a)) - Number(GENERAL_TOOLS.includes(b)))
      .flatMap((id) => byId.get(id) ?? [])
      .slice(0, 4);
    if (suggested.length) rows.push({ header: `For ${workflow.label}` }, ...suggested.map(row));
    rows.push({ separator: true }, { label: "Set technique", submenu: techniqueRows(active) });
  }
  const results = resultsForDataset(analysisResults, activeId);
  if (results.length) {
    const open = (id: string) => () => useApp.setState({ openAnalysisResultId: id });
    const title = "Reveal saved results for the active worksheet";
    const label = `Open results (${results.length})`;
    rows.push(
      { separator: true },
      results.length === 1
        ? { label, title, run: open(results[0]!.id) }
        : { label, title, submenu: results.map((r) => ({ label: `${r.name} · ${r.producer.label}`, run: open(r.id) })) },
    );
  }
  return rows.length ? [{ label: "Recent and suggested", submenu: rows }] : [];
}

const MAX_LISTED_WINDOWS = 16;

/** Window > one row per open window, the focused one checked. */
export function windowListItems(): ContextMenuItem[] {
  const { plotWindows, focusedWindowId, datasets, focusWindow, setStageTab } = useApp.getState();
  if (plotWindows.length === 0) return [];
  const rows: ContextMenuItem[] = plotWindows.slice(0, MAX_LISTED_WINDOWS).map((w) => ({
    label: displayedWindowTitle(w, datasets),
    checked: w.id === focusedWindowId,
    radio: true,
    title: w.kind === "plot" ? "Bring this window to the front" : `Bring this ${w.kind} window to the front`,
    run: () => {
      setStageTab("plot");
      focusWindow(w.id);
    },
  }));
  return [{ separator: true }, { header: "Open windows" }, ...rows];
}

/** Preferences > Interaction > "Recent commands in menus": the last few commands run from
 *  this menu, newest first, at its bottom. Only what the menu itself lists, so a command
 *  that left the menu (or is palette-only) never reappears here. */
function recentCommandItems(
  group: string,
  listed: ReadonlyMap<string, Action>,
  formatShortcut: (shortcut: string) => string,
): ContextMenuItem[] {
  if (group === "Help" || loadInteractionPrefs().menuRecents !== true) return []; // Help ends with About (MenuBar)
  const rows = (loadMenuRecents()[group] ?? []).flatMap((id) => {
    const action = listed.get(id);
    return action ? [menuLeaf(action, group, formatShortcut)] : [];
  });
  return rows.length ? [{ separator: true }, { header: "Recent commands" }, ...rows] : [];
}

/** A rule after a radio group that plain rows follow, so they do not read as part of it (flyouts too). */
function closeRadioGroups(items: readonly ContextMenuItem[]): ContextMenuItem[] {
  const isRadio = (it: ContextMenuItem | undefined) => !!it && "radio" in it && !!it.radio;
  return items.flatMap((it, i): ContextMenuItem[] => {
    const row = "submenu" in it ? { ...it, submenu: closeRadioGroups(it.submenu) } : it;
    const open = !isRadio(it) && !("separator" in it) && !("header" in it) && isRadio(items[i - 1]);
    return open ? [{ separator: true }, row] : [row];
  });
}

/** One menu, built from its tree (menuTree.ts). `actions` is every command. */
export function buildAppMenuItems(
  group: string,
  actions: readonly Action[],
  formatShortcut: (shortcut: string) => string,
): ContextMenuItem[] {
  const tree = MENU_TREE[group] ?? [];
  const { items, listed } = buildTreeMenu(group, tree, withHookDocs(actions), formatShortcut, { openRecent: openRecentRows, history: undoHistoryMenuItems, analyzeRecent: (all) => analyzeRecentRows(all, formatShortcut), windows: windowListItems });
  return closeRadioGroups([...items, ...recentCommandItems(group, listed, formatShortcut)]);
}
