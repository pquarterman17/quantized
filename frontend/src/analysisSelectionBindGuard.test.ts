// A batch over several worksheets must bind every worksheet after the first to the first one's columns by name and
// unit (lib/analysisSelectionBind.ts). The binding is applied where a selection is READ, so a new batch could forget
// it and silently analyse each sheet's default first channel (the noise column, kilocounts, a resistance).
// This guard fails until a new reader is reviewed:
//   1. every non-test file that calls resolveAnalysisSelection() must also call bindSelectionItems();
//   2. every non-test file that reads the columns (xKey / yKeys / errorKeys) of the items of a selection must be in
//      the reviewed list below, with why it is safe. Add a file here only after checking that it reads ONE item
//      (the active worksheet's own) or binds the others.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname);
const files: string[] = [];
(function walk(dir: string): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.|\.d\.ts$/.test(name)) files.push(p);
  }
})(ROOT);
const rel = (p: string) => relative(ROOT, p).replace(/\\/g, "/");
const text = (p: string) => readFileSync(p, "utf8");

const REVIEWED: Record<string, string> = {
  "components/workshops/analysisselection/AnalysisBatchControls.tsx": "binds (bindSelectionItems) before running and listing",
  "components/workshops/analysisselection/AnalysisInputReview.tsx": "binds for batch tools (supportsBatch)",
  "components/workshops/hysteresis/HysteresisBatchSection.tsx": "only maps item ids to worksheets; the run goes through AnalysisBatchControls",
  "components/workshops/analysisselection/useAnalysisRange.ts": "reads the X range of the active worksheet's own item",
  "components/workshops/baseline/BaselineInputSummary.tsx": "summary of the active worksheet's own item",
  "components/workshops/curvefit/advancedFitInputs.ts": "reads the one item of the dataset being fitted (items.find by id)",
  "components/workshops/curvefit/curveFitRun.ts": "the single run reads the item of the dataset it fits (items.find by id)",
  "components/workshops/curvefit/useEquationFit.ts": "single run: items[0] / the fitted dataset's own item",
  "components/workshops/curvefit/useGlobalFit.ts": "the active dataset's own item; other datasets go through datasetMembers (lib/columnMatch)",
  "components/workshops/fitmodel/useFitModelRange.ts": "the active worksheet's own item",
  "components/workshops/signalprocessing/useSignalRange.ts": "the active worksheet's own item",
  "lib/analysisSelection.ts": "the selection model itself",
  "lib/analysisSelectionBind.ts": "the binder",
  "store/analysisSelection.ts": "the store (updates items, never analyses)",
};

describe("analysis selection binding guard", () => {
  it("every caller of resolveAnalysisSelection() also calls bindSelectionItems()", () => {
    const bad = files.filter((p) => rel(p) !== "lib/analysisSelection.ts" && /resolveAnalysisSelection\(/.test(text(p)) && !/bindSelectionItems\(/.test(text(p))).map(rel);
    expect(bad, "bind with bindSelectionItems(selection, datasets, selection.matchBy ?? \"name\", toolId) before resolving").toEqual([]);
  });

  it("no new file reads the columns of several selection items without being reviewed", () => {
    const readers = files.filter((p) => {
      const t = text(p);
      return /toolSelectionOf|useAnalysisSelection|AnalysisSelectionItem/.test(t) && /\.yKeys|\.xKey\b|\.errorKeys/.test(t)
        && /\.items\.(map|forEach|filter|some|every|flatMap|find|reduce)|of [A-Za-z.]*\.items|\.items\[[1-9]/.test(t);
    }).map(rel).sort();
    expect(readers.filter((f) => !(f in REVIEWED)), "review it (one item, or bound), then add it to REVIEWED with the reason").toEqual([]);
    expect(Object.keys(REVIEWED).filter((f) => !readers.includes(f) && !files.map(rel).includes(f)), "a reviewed file no longer exists").toEqual([]);
  });
});
