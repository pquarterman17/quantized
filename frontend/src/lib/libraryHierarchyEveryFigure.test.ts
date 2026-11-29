// An Origin project's graph pages are all in the Library, even when the tree is
// collapsed (wave 23, opju-lib). Acceptance passes 19 and 20 reported
// `PNR.opj` Graph33 and `MnN_Diffusion_PNR.opj` Graph22 as "not in the
// library": the probe counted the figure rows in the DOM, and a project import
// lands COLLAPSED (UX-R3), so every figure nested under a collapsed workbook has
// no row until its workbook opens. The store held all of them (84 of 84 and 208
// of 208 on those two files). This pins the contract the probe should have
// asked: every imported figure is a node of the hierarchy, whatever it resolves
// to, and a collapsed tree shows only the ones under an opened workbook.
import { describe, expect, it } from "vitest";

import { buildLibraryHierarchy, flattenLibraryHierarchy, type LibraryNodeKey } from "./libraryHierarchy";
import type { OriginFigureEntry } from "./originFigures";
import type { Dataset, OriginFigure } from "./types";
import type { WorkbookNode } from "./workbooks";

const books = ["BookA", "BookB", "BookC"];

function sheet(id: string, workbookId: string, book: string): Dataset {
  return {
    id, name: `${book}:${id}`, workbookId,
    data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: { origin_book: book } },
  };
}

function entry(i: number, name: string, layer: number, curves: string[], resolved: string | null): OriginFigureEntry {
  const figure: OriginFigure = {
    name, layer, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false,
    n_curves: curves.length, annotations: [],
    curves: curves.map((book) => ({ book, x: "A", y: "B" })),
  };
  return { id: `fig-${i}`, stem: "proj", figure, datasetId: resolved, siblingIds: ["d0", "d1", "d2"] };
}

describe("every imported Origin figure is a Library node", () => {
  const workbooks: WorkbookNode[] = books.map((b, i) => ({ id: `w${i}`, name: b }));
  const datasets = books.map((b, i) => sheet(`d${i}`, `w${i}`, b));
  const figures: OriginFigureEntry[] = [
    entry(0, "Graph19", 1, ["BookA"], "d0"),
    entry(1, "Graph21", 1, ["BookB"], "d1"), // a page on a book that is not opened
    entry(2, "Graph22", 2, ["BookB", "BookC"], "d1"), // a layer spanning two books
    entry(3, "Graph22", 3, ["Gone"], null), // a curve whose book did not import
    entry(4, "Graph33", 1, [], null), // no decoded curve at all
  ];
  const hierarchy = buildLibraryHierarchy({ folders: [], workbooks, datasets, originFigures: figures });

  it("holds every figure, resolved or not", () => {
    for (const f of figures) expect(hierarchy.byKey.has(`origin-figure:${f.id}` as LibraryNodeKey)).toBe(true);
  });

  it("shows only the figures under an opened workbook while the tree is collapsed", () => {
    const shown = (open: string[]) => flattenLibraryHierarchy(hierarchy, new Set(open as LibraryNodeKey[]), { collapseSingleSheet: false })
      .filter((r) => r.node.kind === "origin-figure").map((r) => r.node.name);
    // collapsed: the pages nest under workbooks that are shut, so no row (the DOM probe's blind spot)
    expect(shown([])).not.toContain("Graph21");
    expect(shown(["workbook:w1"])).toContain("Graph21");
  });
});
