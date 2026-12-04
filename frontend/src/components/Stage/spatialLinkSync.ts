// The live half of the shared and linked ranges of an imported page (docs/panels_own_contract.md, step 3). The page already draws a linked axis
// at the range its source draws (`lib/panelLinks.applyLinks`, the one resolver); this keeps the panels that share a range in step while the
// user zooms, pans or resets. Two kinds of group, ONE mechanism: panels linked to each other (`SpatialPanel.links`, straight or factor and
// offset) and the panels of a flush stack, which draw one X axis (`sharedXRun`: an identity link to the stack's bottom panel). A zoom of ANY
// member moves the whole group: the new range is carried back to the group's root through each link and out to every follower. A panel that
// is in no group zooms alone (uPlot's own sync of scales is switched off for these panels, `spatialPanelOpts`). Lazy (the stage chunk).

import type uPlot from "uplot";

import type { SpatialPanel } from "../../lib/multipanel";
import type { ResolvedLink } from "../../lib/panelLinks";
import { sharedXRun } from "../../lib/panelViews";

type Axis = "x" | "y";
type Edges = readonly (ResolvedLink | undefined)[];

/** Each panel's edge to the panel it follows, on `axis`: its link, else (X) the identity edge of a flush stack to its bottom panel. */
function edgesOf(panels: readonly SpatialPanel[], axis: Axis): Edges {
  return panels.map((p, i) => {
    const link = p.links?.[axis];
    if (link || axis !== "x" || p.stat) return link;
    const run = sharedXRun(panels, i);
    const last = run[run.length - 1];
    return run.length > 1 && last !== i ? { to: last, factor: 1, offset: 0 } : undefined;
  });
}

/** The root of panel `i`'s group and `[lo, hi]` expressed in the root's units (each link inverted on the way up). */
function toRoot(edges: Edges, i: number, lo: number, hi: number): { root: number; lo: number; hi: number } {
  let [a, b, at] = [lo, hi, i];
  for (let guard = 0; guard < edges.length; guard++) {
    const l = edges[at];
    if (!l) break;
    a = (a - l.offset) / l.factor;
    b = (b - l.offset) / l.factor;
    at = l.to;
  }
  return { root: at, lo: Math.min(a, b), hi: Math.max(a, b) };
}

/** Every panel that follows `at`, directly or through others. */
const followers = (edges: Edges, at: number): number[] => edges.flatMap((e, i) => (e?.to === at ? [i, ...followers(edges, i)] : []));

/** `[lo, hi]` of the root, carried out to panel `j`. */
function toPanel(edges: Edges, root: number, j: number, lo: number, hi: number): [number, number] {
  const chain: number[] = [];
  for (let at = j, guard = 0; at !== root && guard < edges.length; guard++) {
    chain.unshift(at);
    at = edges[at]!.to;
  }
  let [a, b] = [lo, hi];
  for (const c of chain) [a, b] = [edges[c]!.factor * a + edges[c]!.offset, edges[c]!.factor * b + edges[c]!.offset];
  return [Math.min(a, b), Math.max(a, b)];
}

/** Put the zoom of the panels that share a range in step. `plots[i]` is panel i's uPlot (absent for a statistics panel). */
export function linkPanelZoom(plots: readonly (uPlot | undefined)[], panels: readonly SpatialPanel[]): void {
  const all: Record<Axis, Edges> = { x: edgesOf(panels, "x"), y: edgesOf(panels, "y") };
  if (!all.x.some(Boolean) && !all.y.some(Boolean)) return;
  let busy = false;
  panels.forEach((_p, i) => {
    const u = plots[i];
    if (!u || !(["x", "y"] as const).some((a) => all[a][i] || all[a].some((e) => e?.to === i))) return;
    const hooks = u.hooks as uPlot["hooks"] | undefined; // a stand-in plot in a test has none
    if (!hooks) return;
    (hooks.setScale ??= []).push((self, key) => {
      if (busy || (key !== "x" && key !== "y")) return;
      const axis: Axis = key;
      const edges = all[axis];
      const { min, max } = self.scales[axis];
      if (min == null || max == null) return;
      const { root, lo, hi } = toRoot(edges, i, min, max);
      const group = [root, ...followers(edges, root)];
      if (group.length < 2) return;
      busy = true;
      try {
        for (const j of group) {
          if (j === i) continue;
          const [a, b] = toPanel(edges, root, j, lo, hi);
          plots[j]?.setScale(axis, { min: a, max: b });
        }
      } finally {
        busy = false;
      }
    });
  });
}
