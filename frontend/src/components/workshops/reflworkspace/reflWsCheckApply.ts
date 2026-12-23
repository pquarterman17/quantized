// "Remove it": the part goes out of the table and the refitted smaller model's values go in, as ONE Undo step. The server's
// smaller fit names its values as the smaller model does (the layers below renumbered), which is how the workspace's own
// delete renumbers them, so the values land by name.

import type { LayerCheckPart, LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { undeclareDead } from "../../../lib/reflWsSharing";
import { applyFitted } from "./reflWsModelOps";
import { setGraded } from "./modelPaneEdits";
import { end, record } from "./reflWsUndo";

const valuesOf = (r: LayerCheckResult): Record<string, number> => Object.fromEntries(r.fits.without.parameters.map((p) => [p.name, p.value]));

export function applyRemoval(part: LayerCheckPart, layerId: string, result: LayerCheckResult): void {
  const ws = useReflWorkspace.getState();
  end();
  record(part.kind === "layer" ? "Remove layer" : part.kind === "dead_layers" ? "Remove dead layers" : "Remove gradient");
  if (part.kind === "layer") ws.removeLayer(layerId);
  else if (part.kind === "dead_layers") {
    for (const f of ["dead_above", "dead_below"] as const) {
      const m = useReflWorkspace.getState().model;
      if (m) useReflWorkspace.setState({ model: undeclareDead(m, layerId, f) });
    }
  } else if (part.kind === "gradient") setGraded(layerId, undefined);
  const m = useReflWorkspace.getState().model;
  if (m) useReflWorkspace.setState({ model: applyFitted(m, valuesOf(result)) });
  end();
}
