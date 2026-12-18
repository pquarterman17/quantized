// Keeps the VIEWS of a live graph in step with its error block (lib/linkedCurvesErrors.ts): the graph dataset's
// `errorRoles` are re-derived from its curves' sources on every build, but the live view's `errKeys` / hidden
// channels and every bound window's document carry channel indices of their own. When the graph's error layout
// changes (a source gains or loses an error pairing, a curve is added, removed or re-bound) they are re-pointed at the
// new error columns, and anything still naming a column beyond the curves that is no longer an error column is dropped:
// no bars rather than bars on the wrong column. Layer Contents' shifts (store/layerContentsApply.ts) already moved
// every reference with its column; this is the net under the cases a shift cannot express.

import { errKeysFromBindings } from "../lib/errorRoles";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";
import { syncDatasetWindowDocuments } from "./windowDocuments";

const seen = new Map<string, string>();

const layoutKey = (g: Dataset): string => {
  const n = g.linkedCurves?.length ?? 0;
  return `${n}|${JSON.stringify((g.errorRoles ?? []).filter((b) => b.channel >= n))}`;
};

/** Re-point the views of every live graph whose error layout changed since it was last seen. */
export function reconcileLinkedErrorViews(): void {
  const graphs = useApp.getState().datasets.filter((d) => d.linkedCurves);
  for (const id of [...seen.keys()]) if (!graphs.some((g) => g.id === id)) seen.delete(id);
  for (const g of graphs) {
    const key = layoutKey(g);
    if (seen.get(g.id) === key) continue;
    const first = !seen.has(g.id);
    seen.set(g.id, key);
    const n = g.linkedCurves!.length;
    const derived = (g.errorRoles ?? []).filter((b) => b.channel >= n);
    if (first && derived.length === 0) continue; // a graph with no error block and nothing seen: nothing to correct
    useApp.setState((s) => {
      const pairs = errKeysFromBindings(derived);
      const errChannels = derived.map((b) => b.channel);
      const live =
        s.activeId === g.id
          ? {
              errKeys: {
                ...Object.fromEntries(Object.entries(s.errKeys).filter(([k, e]) => Number(k) < n && e < n)),
                ...pairs,
              },
              hiddenChannels: [...new Set([...s.hiddenChannels.filter((c) => c < n), ...errChannels])].sort((a, b) => a - b),
            }
          : {};
      return { plotWindows: syncDatasetWindowDocuments(s.plotWindows, g.id, g.errorRoles), ...live };
    });
  }
}
