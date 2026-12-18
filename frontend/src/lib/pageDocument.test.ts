// Covers BOTH halves of the C2 eager/lazy split: `pageDocument.ts`
// (eager schema/parse half) and `pageDocumentActions.ts` (lazy actions).
// Pure PageDocument tests (FIGURE_AUTHORING_WORKFLOW_PLAN F3.1) — schema,
// sanitization/migration, serialization round-trip, and the fail-closed
// missing-reference contract (F3.2).

import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { defaultPlotView } from "./plotview";
import {
  PAGE_DOCUMENT_SCHEMA,
  sanitizeLayout,
  PAGE_DOCUMENT_VERSION,
  emptyPagePanels,
  sanitizePageDocument,
  sanitizePageDocuments,
  type PageDocument,
  type PageLayoutSettings,
} from "./pageDocument";
import {
  createPageDocument,
  deserializePageDocument,
  pageDocumentDirty,
  pageDocumentHasUnsavedEdits,
  pagePanelLabels,
  pagePanelLifecycle,
  pagesReferencingFigure,
  resolvePagePanel,
  serializePageDocument,
} from "./pageDocumentActions";

const FIGURE = createFigureDocument({
  id: "figure-1",
  name: "MvsH loop",
  datasetId: "d1",
  view: defaultPlotView(),
});

const FROZEN_FIGURE = createFigureDocument({
  id: "figure-frozen",
  name: "frozen snapshot fig",
  datasetId: null,
  view: defaultPlotView(),
  data: {
    mode: "frozen",
    snapshot: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} },
  },
});

describe("createPageDocument", () => {
  it("builds a rows x cols grid of empty panels by default", () => {
    const doc = createPageDocument({ id: "p1", name: "Untitled page" });
    expect(doc.schema).toBe(PAGE_DOCUMENT_SCHEMA);
    expect(doc.version).toBe(PAGE_DOCUMENT_VERSION);
    expect(doc.rows).toBe(2);
    expect(doc.cols).toBe(2);
    expect(doc.panels).toEqual(emptyPagePanels(2, 2));
    expect(doc.output).toMatchObject({ format: "pdf", stylePreset: "default", dpi: 300 });
  });

  it("pads/truncates a supplied panel list to rows*cols", () => {
    const doc = createPageDocument({
      id: "p1",
      name: "Two panels",
      rows: 1,
      cols: 3,
      panels: [{ figureId: "figure-1", label: null, title: null }],
    });
    expect(doc.panels).toHaveLength(3);
    expect(doc.panels[0].figureId).toBe("figure-1");
    expect(doc.panels[1]).toEqual({ figureId: null, label: null, title: null });
  });

  it("floors rows/cols at 1 (never a degenerate empty grid)", () => {
    const doc = createPageDocument({ id: "p1", name: "x", rows: 0, cols: -3 });
    expect(doc.rows).toBe(1);
    expect(doc.cols).toBe(1);
  });

  it("stamps createdAt/modifiedAt to now by default, or a caller's exact values", () => {
    const fresh = createPageDocument({ id: "p1", name: "x" });
    expect(fresh.createdAt).toBe(fresh.modifiedAt); // same instant, both "now"
    expect(() => new Date(fresh.createdAt).toISOString()).not.toThrow();

    const restored = createPageDocument({
      id: "p1",
      name: "x",
      createdAt: "2026-01-01T00:00:00.000Z",
      modifiedAt: "2026-02-02T00:00:00.000Z",
    });
    expect(restored.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(restored.modifiedAt).toBe("2026-02-02T00:00:00.000Z");
  });
});

describe("createdAt/modifiedAt sanitization (F3.3 — additive, no version bump)", () => {
  it("defaults an absent createdAt/modifiedAt to the epoch (pre-F3.3 document)", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
    });
    expect(restored).not.toBeNull();
    expect(restored!.createdAt).toBe(new Date(0).toISOString());
    expect(restored!.modifiedAt).toBe(new Date(0).toISOString());
  });

  it("preserves real timestamps through sanitization", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
      createdAt: "2026-01-01T00:00:00.000Z",
      modifiedAt: "2026-03-03T00:00:00.000Z",
    });
    expect(restored!.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(restored!.modifiedAt).toBe("2026-03-03T00:00:00.000Z");
  });

  it("falls back modifiedAt to createdAt when only modifiedAt is malformed", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
      createdAt: "2026-01-01T00:00:00.000Z",
      modifiedAt: 12345,
    });
    expect(restored!.modifiedAt).toBe("2026-01-01T00:00:00.000Z");
  });
});

const DEFAULT_LAYOUT: PageLayoutSettings = {
  rowGap: null,
  colGap: null,
  linkX: false,
  linkY: false,
  alignLabels: false,
  resizeMode: "constrained",
};

describe("layout (F3.5 — v1->v2, render-semantics version bump)", () => {
  it("createPageDocument defaults to DEFAULT_LAYOUT (today's exact rendering)", () => {
    const doc = createPageDocument({ id: "p1", name: "x" });
    expect(doc.version).toBe(2);
    expect(doc.layout).toEqual(DEFAULT_LAYOUT);
  });

  it("createPageDocument accepts a partial layout override", () => {
    const doc = createPageDocument({ id: "p1", name: "x", layout: { linkX: true, rowGap: 0.3 } });
    expect(doc.layout).toEqual({ ...DEFAULT_LAYOUT, linkX: true, rowGap: 0.3 });
  });

  it("a v1 document (no layout field at all) migrates to DEFAULT_LAYOUT, version 2", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
    });
    expect(restored).not.toBeNull();
    expect(restored!.version).toBe(2);
    expect(restored!.layout).toEqual(DEFAULT_LAYOUT);
  });

  it("a v1 document's layout-shaped junk is IGNORED, not read — v1 never wrote that field", () => {
    // Proves the version gate, not just a missing-field default: a v1
    // envelope carrying a `layout` key (as if hand-crafted or corrupted)
    // must still migrate to DEFAULT_LAYOUT, never read the attacker/legacy-
    // supplied value.
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
      layout: { linkX: true, resizeMode: "tight", rowGap: 5 },
    });
    expect(restored!.layout).toEqual(DEFAULT_LAYOUT);
  });

  it("sanitizes a valid v2 layout through untouched", () => {
    const doc = createPageDocument({
      id: "p1",
      name: "x",
      layout: { rowGap: 0.5, colGap: 0.25, linkX: true, linkY: true, alignLabels: true, resizeMode: "tight" },
    });
    const restored = sanitizePageDocument(doc);
    expect(restored!.layout).toEqual(doc.layout);
  });

  it("degrades a malformed v2 layout to DEFAULT_LAYOUT field-by-field", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 2,
      id: "p1",
      name: "x",
      layout: { rowGap: -5, colGap: "big", linkX: "yes", resizeMode: "auto" },
    });
    expect(restored!.layout).toEqual(DEFAULT_LAYOUT);
  });

  it("preserves an explicit null gap (auto) as null, not a fallback number", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 2,
      id: "p1",
      name: "x",
      layout: { rowGap: null, colGap: 0.4 },
    });
    expect(restored!.layout.rowGap).toBeNull();
    expect(restored!.layout.colGap).toBe(0.4);
  });

  it("round-trips a non-default layout through JSON serialize/deserialize", () => {
    const doc = createPageDocument({
      id: "p1",
      name: "x",
      layout: { rowGap: 0.1, colGap: 0.2, linkX: true, linkY: false, alignLabels: true, resizeMode: "none" },
    });
    const restored = deserializePageDocument(serializePageDocument(doc));
    expect(restored).toEqual(doc);
  });
});

describe("pageDocumentDirty / pageDocumentHasUnsavedEdits (F3.3)", () => {
  it("dirty is true for a page never saved at all; hasUnsavedEdits is false", () => {
    const draft = createPageDocument({ id: "draft-1", name: "Untitled page" });
    expect(pageDocumentDirty(draft, [])).toBe(true);
    expect(pageDocumentHasUnsavedEdits(draft, [])).toBe(false);
  });

  it("both are false immediately after reopening an unmodified saved page", () => {
    const saved = createPageDocument({ id: "p1", name: "Results" });
    expect(pageDocumentDirty(saved, [saved])).toBe(false);
    expect(pageDocumentHasUnsavedEdits(saved, [saved])).toBe(false);
  });

  it("both are true once a SAVED page drifts from its saved copy", () => {
    const saved = createPageDocument({ id: "p1", name: "Results" });
    const edited: PageDocument = { ...saved, name: "Results (edited)" };
    expect(pageDocumentDirty(edited, [saved])).toBe(true);
    expect(pageDocumentHasUnsavedEdits(edited, [saved])).toBe(true);
  });
});

describe("serialize / sanitize round trip", () => {
  it("round-trips an equivalent page through JSON", () => {
    const doc = createPageDocument({
      id: "p1",
      name: "Figure 1",
      rows: 2,
      cols: 2,
      panels: [
        { figureId: "figure-1", label: "(i)", title: "custom title" },
        { figureId: null, label: null, title: null },
        { figureId: "figure-2", label: null, title: null },
        { figureId: null, label: null, title: null },
      ],
      output: { format: "svg", stylePreset: "aps", dpi: 600, labelFormat: "A)", labelPos: "outside" },
    });
    const restored = deserializePageDocument(serializePageDocument(doc));
    expect(restored).toEqual(doc);
  });

  it("drops a bad envelope/identity outright", () => {
    expect(sanitizePageDocument(null)).toBeNull();
    expect(sanitizePageDocument({})).toBeNull();
    expect(sanitizePageDocument({ schema: PAGE_DOCUMENT_SCHEMA, version: 1, id: "", name: "x" })).toBeNull();
    expect(sanitizePageDocument({ schema: "other", version: 1, id: "p1", name: "x" })).toBeNull();
  });

  it("rejects a genuinely future schema version rather than silently coercing it", () => {
    // F3.5 bumped PAGE_DOCUMENT_VERSION to 2 (layout changes render
    // semantics) -- 2 is now CURRENT, not future; only beyond it is rejected.
    const doc = createPageDocument({ id: "p1", name: "x" });
    expect(sanitizePageDocument({ ...doc, version: 3 })).toBeNull();
  });

  it("degrades malformed nested fields to safe defaults instead of rejecting the document", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: 1,
      id: "p1",
      name: "x",
      rows: 99, // over PAGE_MAX_GRID -> clamped
      cols: "two", // not an integer -> defaults to 1
      panels: [{ figureId: 5, label: null, title: null }, "junk"],
      output: { dpi: -1, labelFormat: "bogus" },
    });
    expect(restored).not.toBeNull();
    expect(restored!.rows).toBe(1); // 99 fails the <=PAGE_MAX_GRID check
    expect(restored!.cols).toBe(1);
    expect(restored!.panels).toEqual([{ figureId: null, label: null, title: null }]);
    expect(restored!.output.dpi).toBe(300);
    expect(restored!.output.labelFormat).toBe("(a)");
  });
});

// PRIMARY_SOFTWARE_AUDIT_PLAN P3.3: page-wide print-safe output. ADDITIVE --
// absent === off, no version bump (see PageOutputSettings.greyscale's doc),
// so an existing saved page must load and round-trip completely unchanged.
describe("output.greyscale (P3.3 — additive, absent === off)", () => {
  it("a page saved before this field existed loads with greyscale off, key absent", () => {
    const restored = sanitizePageDocument({
      schema: PAGE_DOCUMENT_SCHEMA,
      version: PAGE_DOCUMENT_VERSION,
      id: "p1",
      name: "Pre-P3.3 page",
      rows: 1,
      cols: 1,
      panels: [{ figureId: "figure-1", label: null, title: null }],
      output: { format: "pdf", stylePreset: "default", dpi: 300, labelFormat: "(a)", labelPos: "nw" },
    });
    expect(restored).not.toBeNull();
    expect(restored!.output.greyscale).toBeUndefined();
    expect("greyscale" in restored!.output).toBe(false);
  });

  it("createPageDocument leaves it absent by default (DEFAULT_OUTPUT has no entry)", () => {
    const doc = createPageDocument({ id: "p1", name: "x" });
    expect("greyscale" in doc.output).toBe(false);
  });

  it("a saved greyscale: true survives save/load (JSON round trip)", () => {
    const doc = createPageDocument({ id: "p1", name: "Print-safe page", output: { greyscale: true } });
    expect(doc.output.greyscale).toBe(true);
    const restored = deserializePageDocument(serializePageDocument(doc));
    expect(restored).toEqual(doc);
    expect(restored!.output.greyscale).toBe(true);
  });

  it("only a literal true survives — false and junk both load as absent (one canonical off)", () => {
    const base = {
      schema: PAGE_DOCUMENT_SCHEMA,
      version: PAGE_DOCUMENT_VERSION,
      id: "p1",
      name: "x",
      rows: 1,
      cols: 1,
      panels: [],
    };
    for (const value of [false, "true", 1, null]) {
      const restored = sanitizePageDocument({ ...base, output: { greyscale: value } });
      expect("greyscale" in restored!.output).toBe(false);
    }
  });

  // Kept alongside the real-hook parity test in useFigurePage.test.ts ("dirty
  // toggles on a real greyscale flip exactly like an ordinary field"): this
  // one is a fast unit-level pin on `pageDocumentDirty` itself (the pure
  // comparison contract), built from hand-constructed objects rather than a
  // rendered hook -- the hook-level test is what actually proves the real
  // `setGreyscale` wiring produces this same shape.
  it("a page whose greyscale was turned on and off again is not dirty against the saved copy", () => {
    const saved = createPageDocument({ id: "p1", name: "Results" });
    const toggledOn: PageDocument = { ...saved, output: { ...saved.output, greyscale: true } };
    expect(pageDocumentDirty(toggledOn, [saved])).toBe(true);
    const output = { ...toggledOn.output };
    delete output.greyscale; // exactly what useFigurePage's setGreyscale(false) does
    expect(pageDocumentDirty({ ...toggledOn, output }, [saved])).toBe(false);
  });
});

describe("sanitizePageDocuments (migration)", () => {
  it("an absent field loads as [] without crashing (pre-F3.1 workspace)", () => {
    expect(sanitizePageDocuments(undefined)).toEqual([]);
    expect(sanitizePageDocuments(null)).toEqual([]);
  });

  it("drops malformed entries and de-dupes ids, keeping order", () => {
    const good = createPageDocument({ id: "p1", name: "Good" });
    const dupe = { ...good, name: "Duplicate id" };
    const result = sanitizePageDocuments([good, "junk", null, dupe]);
    expect(result.map((d) => d.id)).toEqual(["p1"]);
    expect(result[0].name).toBe("Good");
  });

  it("skips a future-version document while keeping valid siblings", () => {
    const valid = createPageDocument({ id: "p1", name: "Valid" });
    const future = { ...createPageDocument({ id: "p2", name: "Future" }), version: 3 };
    expect(sanitizePageDocuments([valid, future]).map((d) => d.id)).toEqual(["p1"]);
  });
});

describe("resolvePagePanel (F3.2 fail-closed)", () => {
  it("reports an unassigned panel as empty", () => {
    expect(resolvePagePanel({ figureId: null, label: null, title: null }, [FIGURE])).toEqual({
      status: "empty",
    });
  });

  it("resolves a live reference to its FigureDocument", () => {
    const result = resolvePagePanel({ figureId: "figure-1", label: null, title: null }, [FIGURE]);
    expect(result).toEqual({ status: "ok", figure: FIGURE });
  });

  it("reports a deleted/unavailable reference as missing — never silently empty", () => {
    const panel = { figureId: "gone", label: null, title: null };
    const result = resolvePagePanel(panel, [FIGURE]);
    expect(result).toEqual({ status: "missing", figureId: "gone" });
    // Specifically NOT collapsed to "empty" — a missing reference must stay
    // visibly distinct so a renderer/export/editor can surface it.
    expect(result.status).not.toBe("empty");
  });
});

describe("pagePanelLifecycle (F3.2 — inherited from the referenced FigureDocument, no second mechanism)", () => {
  it("is null for an empty panel", () => {
    expect(pagePanelLifecycle({ status: "empty" })).toBeNull();
  });

  it("is null for a missing (dangling) reference — nothing to classify", () => {
    expect(pagePanelLifecycle({ status: "missing", figureId: "gone" })).toBeNull();
  });

  it("reads live/frozen straight off the resolved FigureDocument's own data.mode", () => {
    expect(pagePanelLifecycle({ status: "ok", figure: FIGURE })).toBe("live");
    expect(pagePanelLifecycle({ status: "ok", figure: FROZEN_FIGURE })).toBe("frozen");
  });
});

describe("pagesReferencingFigure (F3.2 item 3 — referential integrity at the delete site)", () => {
  it("returns [] when no page references the figure", () => {
    const page = createPageDocument({ id: "p1", name: "Untitled page" });
    expect(pagesReferencingFigure([page], "figure-1")).toEqual([]);
  });

  it("names every page and slot (by previewed label) referencing the figure", () => {
    const page = createPageDocument({
      id: "p1",
      name: "Results page",
      rows: 1,
      cols: 3,
      panels: [
        { figureId: "figure-1", label: null, title: null },
        { figureId: "figure-2", label: null, title: null },
        { figureId: "figure-1", label: null, title: null },
      ],
    });
    const refs = pagesReferencingFigure([page], "figure-1");
    expect(refs).toHaveLength(1);
    expect(refs[0].page.id).toBe("p1");
    expect(refs[0].slots).toEqual([0, 2]);
    // Row-major auto sequence: slot 0 -> (a), slot 1 -> (b) [not a match],
    // slot 2 -> (c) -- the labels named are the ones the user actually sees.
    expect(refs[0].labels).toEqual(["(a)", "(c)"]);
  });

  it("does not cross-match a different figure's id", () => {
    const page = createPageDocument({
      id: "p1",
      name: "x",
      panels: [{ figureId: "figure-2", label: null, title: null }],
    });
    expect(pagesReferencingFigure([page], "figure-1")).toEqual([]);
  });

  it("covers multiple pages independently", () => {
    const a = createPageDocument({ id: "a", name: "A", panels: [{ figureId: "figure-1", label: null, title: null }] });
    const b = createPageDocument({ id: "b", name: "B", panels: [{ figureId: "figure-9", label: null, title: null }] });
    const c = createPageDocument({ id: "c", name: "C", panels: [{ figureId: "figure-1", label: null, title: null }] });
    const refs = pagesReferencingFigure([a, b, c], "figure-1");
    expect(refs.map((r) => r.page.id)).toEqual(["a", "c"]);
  });
});

describe("pagePanelLabels", () => {
  it("counts every occupied panel through the auto sequence, including a missing reference", () => {
    const doc: PageDocument = createPageDocument({
      id: "p1",
      name: "x",
      rows: 1,
      cols: 3,
      panels: [
        { figureId: "figure-1", label: null, title: null },
        { figureId: null, label: null, title: null },
        { figureId: "gone", label: null, title: null }, // occupies its place even though unresolved
      ],
    });
    expect(pagePanelLabels(doc.panels, "(a)")).toEqual(["(a)", "", "(b)"]);
  });

  it("lets an explicit override win without consuming the sequence position", () => {
    const doc = createPageDocument({
      id: "p1",
      name: "x",
      rows: 1,
      cols: 2,
      panels: [
        { figureId: "figure-1", label: "(i)", title: null },
        { figureId: "figure-2", label: null, title: null },
      ],
    });
    expect(pagePanelLabels(doc.panels, "(a)")).toEqual(["(i)", "(b)"]);
  });
});

// Free placement: `layout.placement` and `panels[].rect`, additive on schema v2 (gated by name in the workspace rung).
describe("free placement (additive on v2)", () => {
  const base = { schema: PAGE_DOCUMENT_SCHEMA, version: 2, id: "p1", name: "x", rows: 1, cols: 2 };

  it("a page without them loads as a grid page, byte-for-byte as before (no placement, no rect)", () => {
    const v2 = sanitizePageDocument({
      ...base, panels: [{ figureId: "f1", label: null, title: null }],
      layout: { rowGap: 0.1, colGap: null, linkX: false, linkY: false, alignLabels: false, resizeMode: "tight" },
    })!;
    expect(v2.version).toBe(2);
    expect("placement" in v2.layout).toBe(false);
    expect(v2.panels.some((p) => "rect" in p)).toBe(false);
  });

  it("keeps a literal free placement and finite rects through a save/load round trip", () => {
    const doc = createPageDocument({ id: "p1", name: "x", rows: 1, cols: 2, layout: { placement: "free" },
      panels: [{ figureId: "f1", label: null, title: null, rect: [0.1, 0.1, 0.5, 0.4] }] });
    const back = deserializePageDocument(serializePageDocument(doc))!;
    expect(back).toEqual(doc);
    expect(back.layout.placement).toBe("free");
    expect(back.panels[0].rect).toEqual([0.1, 0.1, 0.5, 0.4]);
  });

  it("reads anything else as the grid, and drops a rect that is not four finite numbers with a size", () => {
    for (const placement of ["grid", "Free", true, null, 1]) {
      expect("placement" in sanitizePageDocument({ ...base, panels: [], layout: { placement } })!.layout).toBe(false);
    }
    const panels = [
      { figureId: null, label: null, title: null, rect: [0, 0, 0, 0.5] },
      { figureId: null, label: null, title: null, rect: [0, 0, 0.5] },
      { figureId: null, label: null, title: null, rect: [0, 0, "a", 0.5] },
    ];
    expect(sanitizePageDocument({ ...base, panels })!.panels.some((p) => "rect" in p)).toBe(false);
  });
});

describe("pinned panels and link groups (v13 gated, additive in the document)", () => {
  const page = (panel: Record<string, unknown>) => sanitizePageDocument({ ...createPageDocument({ id: "p", name: "P", rows: 1, cols: 1 }), panels: [{ figureId: null, label: null, title: null, ...panel }] })!;
  it("keeps pinned only as true, and a link group only as one capital letter; absent keys stay absent", () => {
    expect(page({ pinned: true, linkX: "A", linkY: "C" }).panels[0]).toMatchObject({ pinned: true, linkX: "A", linkY: "C" });
    const none = page({ pinned: false, linkX: "a", linkY: 3 }).panels[0];
    expect("pinned" in none || "linkX" in none || "linkY" in none).toBe(false);
    expect("pinned" in page({}).panels[0]).toBe(false);
  });
  it("a stale rect without pinned survives as it was, and does not pin", () => {
    const p = page({ rect: [0.1, 0.1, 0.4, 0.4] }).panels[0];
    expect(p.rect).toEqual([0.1, 0.1, 0.4, 0.4]);
    expect(p.pinned).toBeUndefined();
  });
});

describe("optional page options", () => {
  it("keeps sharedAxes and pageLegend only as a literal true; absent stays absent", () => {
    const on = sanitizeLayout({ sharedAxes: true, pageLegend: true });
    expect(on.sharedAxes).toBe(true);
    expect(on.pageLegend).toBe(true);
    const off = sanitizeLayout({ sharedAxes: false, pageLegend: "yes" });
    expect("sharedAxes" in off).toBe(false);
    expect("pageLegend" in off).toBe(false);
    expect(Object.keys(sanitizeLayout({})).sort()).toEqual(["alignLabels", "colGap", "linkX", "linkY", "resizeMode", "rowGap"]);
  });
});
