// importPaths (MAIN_PLAN #31): the path entry point that gives a dataset a real
// `source.path`, which is what lets re-import skip the picker.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { importFile, uploadFile } from "../lib/api";
import { probeSource } from "../lib/desktopBridge";
import { DEFAULT_MAP_VIEW } from "../lib/mapView";
import type { PlotRecipe } from "../lib/plotRecipe";
import { plotSelectedTogether } from "../lib/plotSelectedTogether";
import { PREVIEW_SOURCE_ROWS } from "../lib/rowSidecars";
import type { Technique } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { usePendingOps } from "./pendingOps";
import { isImportRunning, useImportBatch } from "./importBatch";
import { pathBasename } from "./importDatasets";
import { importCore } from "./importDatasetsLazy";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { plotWindowView } from "./windowDocuments";

vi.mock("../lib/api", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  importFile: vi.fn(),
  uploadFile: vi.fn(),
}));

vi.mock("../lib/desktopBridge", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  probeSource: vi.fn(),
}));

vi.mock("../lib/plotSelectedTogether", () => ({
  plotSelectedTogether: vi.fn(),
}));

const payload = (technique?: Technique) => ({
  time: [0, 1, 2],
  values: [[10], [20], [30]],
  labels: ["M"],
  units: ["emu"],
  metadata: technique ? { technique } : {},
});

function toastMsgs(): string[] {
  return useToasts.getState().toasts.map((t) => t.msg);
}

// Bundle headroom slice 10: `useApp`'s import actions reach this module
// through `store/importDatasetsLazy.ts`. Several tests below assert what an
// import does SYNCHRONOUSLY with its call (the pendingOps entry, the guard),
// which holds from the second import of a session on; warm the module once so
// every test here sees that steady state. The cold first-import path has its
// own coverage in `importDatasetsLazy.test.ts`.
beforeAll(async () => {
  await importCore();
});

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], folders: [], activeId: null, selectedIds: [] });
  useImportBatch.setState({ running: false });
  usePendingOps.setState({ ops: [] });
  useToasts.setState({ toasts: [] });
  vi.mocked(importFile).mockResolvedValue(payload());
  vi.mocked(uploadFile).mockResolvedValue(payload());
  vi.mocked(probeSource).mockResolvedValue(null);
});

/** An AbortError shaped like what `fetch` actually rejects with — used by
 *  the cancel tests below to simulate the in-flight request dying mid-batch. */
function abortError(): Error {
  return Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
}

describe("pathBasename", () => {
  it("handles POSIX and Windows separators, and UNC", () => {
    // The backslash is built from a char code, not written as a literal: this
    // test was briefly WRONG because a quoting layer ate one, turning
    // "C:\data\scan.dat" into the escape sequences \d and \s — i.e. the string
    // "C:datascan.dat", which has no separator at all and tests nothing.
    const B = String.fromCharCode(92);
    expect(pathBasename("/data/runs/scan.dat")).toBe("scan.dat");
    expect(pathBasename(`C:${B}data${B}scan.dat`)).toBe("scan.dat");
    expect(pathBasename(`${B}${B}server${B}share${B}scan.dat`)).toBe("scan.dat");
  });

  it("handles a trailing separator", () => {
    const B = String.fromCharCode(92);
    expect(pathBasename(`/data/runs${"/"}`)).toBe("runs");
    expect(pathBasename(`C:${B}data${B}`)).toBe("data");
  });

  it("returns the input when there is no separator", () => {
    expect(pathBasename("scan.dat")).toBe("scan.dat");
  });
});

describe("importPaths", () => {
  it("reads through the PATH route, not upload", async () => {
    await useApp.getState().importPaths(["/data/scan.dat"]);
    // P3.4 slice 1: every call now carries the batch's AbortSignal too.
    expect(importFile).toHaveBeenCalledWith("/data/scan.dat", expect.any(AbortSignal), expect.any(Function));
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("records source.path so re-import needs no picker", async () => {
    await useApp.getState().importPaths(["/data/scan.dat"]);
    const [ds] = useApp.getState().datasets;
    expect(ds.source).toEqual({ kind: "path", path: "/data/scan.dat" });
  });

  // P1.7 / L0.32 provenance: "record source path, import time, observed
  // modification time, and a checksum where practical". RED-FIRST: before
  // `importPaths` called `probeSource`, a desktop import's `source` NEVER
  // carried checksum/mtime/size no matter what the bridge reported — this
  // pins the NEW behavior against a mocked bridge that DOES have one.
  it("captures checksum/mtime/size from the bridge when one is available", async () => {
    vi.mocked(probeSource).mockResolvedValue({
      state: "ok",
      path: "/data/scan.dat",
      size: 123,
      mtime: 1700000000,
      checksum: "sha256:deadbeef",
    });
    await useApp.getState().importPaths(["/data/scan.dat"]);
    const [ds] = useApp.getState().datasets;
    expect(ds.source).toEqual({
      kind: "path",
      path: "/data/scan.dat",
      checksum: "sha256:deadbeef",
      mtime: 1700000000,
      size: 123,
    });
  });

  it("degrades to path-only provenance honestly when no bridge is available (browser)", async () => {
    vi.mocked(probeSource).mockResolvedValue(null); // the no-bridge convention
    await useApp.getState().importPaths(["/data/scan.dat"]);
    const [ds] = useApp.getState().datasets;
    expect(ds.source).toEqual({ kind: "path", path: "/data/scan.dat" });
    expect(ds.source).not.toHaveProperty("checksum");
  });

  it("never fabricates a checksum when the probe reports a non-ok state", async () => {
    vi.mocked(probeSource).mockResolvedValue({
      state: "missing",
      path: "/data/scan.dat",
      size: null,
      mtime: null,
      checksum: null,
    });
    await useApp.getState().importPaths(["/data/scan.dat"]);
    const [ds] = useApp.getState().datasets;
    expect(ds.source).toEqual({ kind: "path", path: "/data/scan.dat" });
  });

  it("names the dataset from the basename, not the whole path", async () => {
    await useApp.getState().importPaths(["/very/long/network/path/scan.dat"]);
    expect(useApp.getState().datasets[0].name).toBe("scan.dat");
  });

  it("imports several paths in one batch", async () => {
    await useApp.getState().importPaths(["/a/one.dat", "/b/two.dat"]);
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["one.dat", "two.dat"]);
  });

  it("keeps going when one path fails, and reports it", async () => {
    vi.mocked(importFile)
      .mockRejectedValueOnce(new Error("file not found"))
      .mockResolvedValueOnce(payload());
    await useApp.getState().importPaths(["/gone.dat", "/ok.dat"]);
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["ok.dat"]);
    expect(useApp.getState().status).toContain("file not found");
    // UX-Q: a failure paints the status-bar dot red (statusDanger === status) ...
    expect(useApp.getState().statusDanger).toBe(useApp.getState().status);
  });

  it("a clean batch leaves the status tone non-danger", async () => {
    await useApp.getState().importPaths(["/ok.dat"]);
    expect(useApp.getState().statusDanger).toBeNull();
  });
});

describe("importFiles still behaves as before", () => {
  it("uploads bytes and records NO source (a browser cannot know a path)", async () => {
    const file = new File(["T,M\n1,2\n"], "browser.csv", { type: "text/csv" });
    await useApp.getState().importFiles([file]);
    expect(uploadFile).toHaveBeenCalledTimes(1);
    const [ds] = useApp.getState().datasets;
    expect(ds.name).toBe("browser.csv");
    expect(ds.source).toBeUndefined();
  });

  // DEFECT B fallout (Sol audit P1-6, 2026-08-21): openFilePicker now fires
  // `onPick([])` on a canceled dialog, and several call sites
  // (lib/importEntry.ts, useGlobalShortcuts.ts, lib/reopenRecent.ts) pass
  // that straight into importFiles/importPaths with no length check.
  // `runImport`'s `label(0)` used to read `describe(items[0])` on an empty
  // array and throw — this is the single choke-point guard.
  it("importFiles([]) is a silent no-op — no crash, no upload, no status/toast change", async () => {
    useApp.setState({ status: "untouched" });
    await useApp.getState().importFiles([]);
    expect(uploadFile).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useApp.getState().status).toBe("untouched");
    expect(toastMsgs()).toHaveLength(0);
  });

  it("importPaths([]) is likewise a silent no-op", async () => {
    useApp.setState({ status: "untouched" });
    await useApp.getState().importPaths([]);
    expect(importFile).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useApp.getState().status).toBe("untouched");
  });
});

describe("import roles and provenance (MAIN #33)", () => {
  const withLabels = (labels: string[]) => ({
    time: [0, 1],
    values: [labels.map(() => 1), labels.map(() => 2)],
    labels,
    units: labels.map(() => ""),
    metadata: {},
  });

  it("seeds error roles from the parsed column names", () => {
    vi.mocked(importFile).mockResolvedValue(withLabels(["R", "dR"]));
    return useApp
      .getState()
      .importPaths(["/d/refl.dat"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toEqual([
          { channel: 1, target: 0, axis: "y", side: "both" },
        ]);
      });
  });

  it("records asymmetric halves separately, not as one symmetric bar", () => {
    vi.mocked(importFile).mockResolvedValue(withLabels(["M", "M_err+", "M_err-"]));
    return useApp
      .getState()
      .importPaths(["/d/asym.dat"])
      .then(() => {
        const roles = useApp.getState().datasets[0].errorRoles ?? [];
        expect(roles.map((r) => r.side).sort()).toEqual(["+", "-"]);
      });
  });

  it("leaves an AMBIGUOUS error name unbound rather than guessing", () => {
    // The plan's "suggested, never silently forced": a leading error column has
    // nothing defensible to bind to.
    vi.mocked(importFile).mockResolvedValue(withLabels(["err", "M"]));
    return useApp
      .getState()
      .importPaths(["/d/amb.dat"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toBeUndefined();
      });
  });

  it("adds no role list to an ordinary numeric file", () => {
    vi.mocked(importFile).mockResolvedValue(withLabels(["Temp", "Moment"]));
    return useApp
      .getState()
      .importPaths(["/d/plain.csv"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toBeUndefined();
      });
  });

  // BUGS_AND_ISSUES BUG-001. A parser that knows its format declares roles in
  // `metadata.error_roles`; before this the key was written by the backend and
  // read by nobody, so an NCNR reductus `.refl` drew its uncertainty and Q
  // resolution as ordinary curves.
  const withMetadata = (labels: string[], metadata: Record<string, unknown>) => ({
    ...withLabels(labels),
    metadata,
  });

  it("honours parser-DECLARED error roles, including an X-axis binding", () => {
    vi.mocked(importFile).mockResolvedValue(
      withMetadata(["Intensity", "uncertainty", "resolution"], {
        error_roles: [
          { channel: 1, target: 0, axis: "y", side: "both" },
          { channel: 2, target: -1, axis: "x", side: "both" },
        ],
      }),
    );
    return useApp
      .getState()
      .importPaths(["/d/j395.refl"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toEqual([
          { channel: 1, target: 0, axis: "y", side: "both" },
          { channel: 2, target: -1, axis: "x", side: "both" },
        ]);
      });
  });

  it("prefers the parser's declaration over the label guess", () => {
    // `dR` would be guessed onto `R`; the parser says it belongs to the SECOND
    // channel. A parser knows its format, the guesser only knows spellings.
    vi.mocked(importFile).mockResolvedValue(
      withMetadata(["R", "dR", "theory"], {
        error_roles: [{ channel: 1, target: 2, axis: "y", side: "both" }],
      }),
    );
    return useApp
      .getState()
      .importPaths(["/d/declared.refl"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toEqual([
          { channel: 1, target: 2, axis: "y", side: "both" },
        ]);
      });
  });

  it("drops malformed declared entries and falls back to the guess", () => {
    // The hint comes from a parsed FILE, so it is validated, not trusted. With
    // nothing valid left the `??` chain must still reach the label guesser —
    // a bad hint must not silently suppress inference.
    vi.mocked(importFile).mockResolvedValue(
      withMetadata(["R", "dR"], {
        error_roles: [
          { channel: 9, target: 0, axis: "y", side: "both" },      // out of range
          { channel: 1, target: 1, axis: "y", side: "both" },      // own target
          { channel: 1, target: 0, axis: "z", side: "both" },      // bad axis
          { channel: 1, target: 0, axis: "y", side: "maybe" },     // bad side
          { channel: 1.5, target: 0, axis: "y", side: "both" },    // non-integer
          "not an object",
        ],
      }),
    );
    return useApp
      .getState()
      .importPaths(["/d/bad.refl"])
      .then(() => {
        expect(useApp.getState().datasets[0].errorRoles).toEqual([
          { channel: 1, target: 0, axis: "y", side: "both" }, // the guess
        ]);
      });
  });

  it("stamps import provenance on the dataset, since the file is never written", () => {
    vi.mocked(importFile).mockResolvedValue(withLabels(["T", "M"]));
    return useApp
      .getState()
      .importPaths(["/d/plain.csv"])
      .then(() => {
        expect(useApp.getState().datasets[0].importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      });
  });
});

// Round 7 (adversarial review, BLOCKER 2): `setErrorRoles` is the direct,
// explicit user declaration -- "these are the error roles for this dataset,
// period" -- distinct from a silent guess. Collapsing a deliberate CLEAR
// (`setErrorRoles(id, [])`, e.g. ErrorRolesCard's "Remove" button run down
// to the last binding) to `errorRoles: undefined` destroys exactly the O1
// distinction this same branch's `.dwk` round-trip work
// (lib/workspace.ts/lib/workspaceDatasetParse.ts) exists to preserve: on
// the next save + reload, `undefined` reads as "never determined" to every
// `dataset.errorRoles ?? inferErrorBindings(...)` consumer, so the roles
// the user just deleted quietly reappear.
describe("setErrorRoles preserves a deliberate empty array (Round 7, BLOCKER 2)", () => {
  const withRoles = () => ({
    id: "d1",
    name: "r.dat",
    data: {
      time: [0, 1],
      values: [[1, 2], [3, 4]],
      labels: ["R", "dR"],
      units: ["", ""],
      metadata: {},
    },
    errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }],
  });

  it("setErrorRoles(id, []) stores errorRoles: [], not undefined", () => {
    useApp.setState({ datasets: [withRoles()], activeId: "d1" });
    useApp.getState().setErrorRoles("d1", []);
    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
  });

  it("the clear-then-reload path: a deliberate clear via setErrorRoles survives a .dwk save + reload as [], not re-guessed", () => {
    useApp.setState({ datasets: [withRoles()], activeId: "d1" });
    useApp.getState().setErrorRoles("d1", []);

    const saved = serializeWorkspace({ datasets: useApp.getState().datasets });
    const reloaded = parseWorkspace(saved);

    // R/dR would classify as a binding again if the guesser ever ran on
    // reload -- proving this is really the sticky "checked: none" marker,
    // not merely "not yet re-guessed".
    expect(reloaded.datasets[0].errorRoles).toEqual([]);
  });
});

// Code-review defect repro (2026-09-09): a parser-declared X-error binding
// (NCNR reductus `.refl`, `target: -1`) seeds `createWindow`'s
// `createPlotWindowDocument` call with a binding `errKeys` cannot express, so
// the window's `document` is "rich" (`hasRichErrorBindings`) and
// `usePlotPayload` renders error spans from `document.bindings.errors`
// instead of `dataset.errorRoles`. `setErrorRoles`/`detectErrorRoles`
// wrote ONLY `dataset.errorRoles` -- the window's already-seeded document
// never heard about the edit, so clearing/editing roles in the Inspector
// (ErrorRolesCard) had no effect on the plot, and the next focused-window
// commit (`updateFigureDocumentFromPlotView`'s `richErrors` preservation)
// would have restored the stale bindings permanently.
describe("setErrorRoles/detectErrorRoles keep a bound window's rich document in sync (defect repro)", () => {
  const withXErrorRole = () => ({
    id: "d1",
    name: "refl.dat",
    data: {
      time: [0, 1],
      values: [[1, 2], [0.1, 0.1], [0.01, 0.01]],
      labels: ["R", "dR", "dQ"],
      units: ["", "", ""],
      metadata: {},
    },
    // A symmetric Y error (expressible by legacy errKeys) PLUS a symmetric
    // X error (target: -1 -- NOT expressible by errKeys) -- exactly the
    // reductus `.refl` shape from the parser's `error_roles` declaration.
    errorRoles: [
      { channel: 1, target: 0, axis: "y" as const, side: "both" as const },
      { channel: 2, target: -1, axis: "x" as const, side: "both" as const },
    ],
  });

  it("setErrorRoles(id, []) also clears the bound window's document.bindings.errors, not just the dataset's", () => {
    useApp.setState({ datasets: [withXErrorRole()], activeId: "d1", plotWindows: [], focusedWindowId: null });
    const winId = useApp.getState().createWindow("d1");
    const win = () => useApp.getState().plotWindows.find((w) => w.id === winId)!;

    // Precondition: the X-error role made the window's document rich, and
    // it's what's actually driving the plot (PlotStage's `focusedDocumentErrors`
    // reads this exact field).
    expect(win().document?.bindings.errors).toEqual(withXErrorRole().errorRoles);

    useApp.getState().setErrorRoles("d1", []);

    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
    // THE DEFECT: the window's own document (and its errKeys projection)
    // used to keep holding the stale bindings forever -- removing roles in
    // the Inspector had no visible effect on the plot.
    expect(win().document?.bindings.errors).toEqual([]);
    expect(plotWindowView(win()).errKeys).toEqual({});
  });

  it("detectErrorRoles re-syncs the bound window's document too", () => {
    useApp.setState({ datasets: [withXErrorRole()], activeId: "d1", plotWindows: [], focusedWindowId: null });
    const winId = useApp.getState().createWindow("d1");
    const win = () => useApp.getState().plotWindows.find((w) => w.id === winId)!;

    // Clear first (setErrorRoles), then re-detect from names -- dR/dQ should
    // be found again, and the window's document must reflect the NEW roles,
    // not whatever it was seeded with at creation.
    useApp.getState().setErrorRoles("d1", []);
    const n = useApp.getState().detectErrorRoles("d1");
    expect(n).toBeGreaterThan(0);
    expect(win().document?.bindings.errors).toEqual(useApp.getState().datasets[0].errorRoles);
  });
});

// FU-1 (provenance-disclosure follow-ups): the multi-book Origin branch used
// to stamp NEITHER `importedAt` NOR `errorRoles` on any book it created — a
// project import's book-sheet datasets landed with a blank "imported" column
// in Details and no automatic error-role inference, even though the SAME
// file imported as a single book got both (the `else` branch a few lines
// down in importDatasets.ts). Covers all three `books[]` shapes
// (ORIGIN_FILE_DECODE_PLAN #38): the primary-book marker, a lazy preview
// book, and a full inline book.
//
// Round 2 (E1): error roles for an Origin book come ONLY from that book's
// authoritative `column_designations` metadata (lib/originBookRoles.ts),
// never the label-name guesser (`inferErrorBindings`) — a guess misreads a
// genuine "Depth" measurement column as an error series. So these fixtures
// carry realistic Origin metadata (`column_designations` + the matching
// `origin_column_names` channel order, exactly as `io/origin_project/
// opj.py`'s `_build_book` emits) instead of relying on error-shaped labels.
describe("multi-book Origin import provenance (FU-1)", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  /** Origin metadata for a book with 3 value columns short-named B/C/D
   *  (A is reserved for the X column, as Origin books do) — `designations`
   *  supplies each of B/C/D's plot-designation string. */
  const originMeta = (bookName: string, designations: [string, string, string]) => ({
    origin_book: bookName,
    origin_column_names: ["B", "C", "D"],
    column_designations: { A: "X", B: designations[0], C: designations[1], D: designations[2] },
  });

  const primaryMarker = (labels: string[], id: string, metadata: Record<string, unknown>) => ({
    lazy: false as const,
    primary: true as const,
    id,
    labels,
    units: labels.map(() => ""),
    metadata,
    rows: 2,
    cols: labels.length,
  });

  const lazyEntry = (labels: string[], id: string, metadata: Record<string, unknown>) => ({
    lazy: true as const,
    id,
    labels,
    units: labels.map(() => ""),
    metadata,
    rows: 2,
    cols: labels.length,
    // Structurally SMALLER than the real book (2 columns vs 3 real ones) —
    // a realistic decimated preview, and proof the dataset's `data` field
    // really is this preview (not the real book) while `labels`/`metadata`
    // (what role inference and the Library tree read) are the book's own.
    preview: { time: [0, 1], values: [[0], [0]] },
  });

  const fullInlineBook = (labels: string[], metadata: Record<string, unknown>) => ({
    time: [0, 1],
    values: [[5, 0.1, 9], [6, 0.2, 8]],
    labels,
    units: labels.map(() => ""),
    metadata,
  });

  // "Trap": every column genuinely IS a measurement ("Refl"/"Depth"/"Temp"),
  // none an error — the exact shape `classifyErrorLabel`'s bare-`d` rule
  // misreads (it would bind "Depth" as a Y-error for "Refl"). Origin's own
  // designations say all three are "Y" (plain value columns): NO roles.
  const trapLabels = ["Refl", "Depth", "Temp"];
  const trapMeta = (bookName: string) => originMeta(bookName, ["Y", "Y", "Y"]);

  // "Designated": a genuine Y-error column, immediately after the Y column
  // it belongs to, with another plain "Depth" Y column after THAT — proves
  // both that a real designation produces the right binding AND that the
  // plain "Depth" column next to it stays unbound.
  const designatedLabels = ["Refl", "Refl_err", "Depth"];
  const designatedMeta = (bookName: string) => originMeta(bookName, ["Y", "Y-error", "Y"]);
  const expectedDesignatedRoles = [{ channel: 1, target: 0, axis: "y", side: "both" }];

  function multiBookPayload() {
    return {
      time: [0, 1],
      values: [
        [10, 1, 2],
        [20, 3, 4],
      ],
      labels: ["ignored0", "ignored1", "ignored2"],
      units: ["", "", ""],
      metadata: {},
      book_source: { kind: "upload" as const, token: "tok123" },
      books: [
        primaryMarker(trapLabels, "b0", trapMeta("Trap")),
        lazyEntry(designatedLabels, "b1", designatedMeta("Lazy")),
        fullInlineBook(designatedLabels, designatedMeta("Full")),
      ],
    };
  }

  it("stamps importedAt on every book dataset, one shared timestamp per import call", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(multiBookPayload());
    await useApp.getState().importFiles(files("Multi.opj"));

    const ds = useApp.getState().datasets;
    expect(ds).toHaveLength(3);
    for (const d of ds) {
      expect(d.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
    // Same import call -> same instant, not one Date.now() per book.
    expect(new Set(ds.map((d) => d.importedAt)).size).toBe(1);
  });

  it("opens the project on its PRIMARY book, not on whichever book was added last", async () => {
    // Origin-replacement audit item 12: every addDataset activated its book,
    // so the LAST one stayed active. The primary sits mid-list here.
    const p = multiBookPayload();
    p.books = [p.books[1], p.books[0], p.books[2]];
    vi.mocked(uploadFile).mockResolvedValueOnce(p);
    await useApp.getState().importFiles(files("Multi.opj"));
    const s = useApp.getState();
    expect(s.datasets.find((d) => d.id === s.activeId)?.name).toBe("Multi:Trap");
  });

  it("E1: does NOT bind a genuine 'Depth' measurement column as an error role, on any shape", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(multiBookPayload());
    await useApp.getState().importFiles(files("Multi.opj"));

    const trap = useApp.getState().datasets.find((d) => d.name === "Multi:Trap")!;
    // O1 (round 5): designations WERE read (real column_designations on this
    // book) and produced zero error columns -- `[]`, not `undefined`, so a
    // `dataset.errorRoles ?? inferErrorBindings(...)` reader elsewhere can
    // never mistake this for "never determined" and re-guess Depth as error.
    expect(trap.errorRoles).toEqual([]);
  });

  it("E1: derives error roles from genuine Y-error designations (primary-book shape), leaving the plain Depth column beside it unbound", async () => {
    // A single-book payload would take the `else` branch, not this one —
    // pair the primary marker with a second (trap) book to force the
    // multi-book branch under test.
    vi.mocked(uploadFile).mockResolvedValueOnce({
      ...multiBookPayload(),
      books: [
        primaryMarker(designatedLabels, "b0", designatedMeta("Primary")),
        primaryMarker(trapLabels, "b1", trapMeta("Trap2")),
      ],
    });
    await useApp.getState().importFiles(files("Two.opj"));

    const primary = useApp.getState().datasets.find((d) => d.name === "Two:Primary")!;
    expect(primary.errorRoles).toEqual(expectedDesignatedRoles);
  });

  it("E1: derives error roles from genuine Y-error designations for a full inline book", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(multiBookPayload());
    await useApp.getState().importFiles(files("Multi.opj"));

    const full = useApp.getState().datasets.find((d) => d.name === "Multi:Full")!;
    expect(full.errorRoles).toEqual(expectedDesignatedRoles);
  });

  it("E1: derives error roles from genuine Y-error designations for a lazy book, and keeps its pending ref", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(multiBookPayload());
    await useApp.getState().importFiles(files("Multi.opj"));

    const lazy = useApp.getState().datasets.find((d) => d.name === "Multi:Lazy")!;
    expect(lazy.errorRoles).toEqual(expectedDesignatedRoles);
    expect(lazy.pending).toEqual({ kind: "upload", token: "tok123", bookId: "b1", rows: 2, cols: 3 });
    // The dataset's `data` really is the (structurally smaller) preview —
    // roles/labels/metadata come from the book's real, separate fields.
    expect(lazy.data.values).toEqual([[0], [0]]);
  });

  it("E1: a book with NO usable designation metadata (structurally missing) gets importedAt but no guessed roles", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce({
      ...multiBookPayload(),
      books: [
        // Error-shaped LABELS ("R"/"dR") but no column_designations/
        // origin_column_names at all — must NOT fall back to the guesser.
        primaryMarker(["R", "dR"], "b0", { origin_book: "NoDesig" }),
        primaryMarker(trapLabels, "b1", trapMeta("Trap3")),
      ],
    });
    await useApp.getState().importFiles(files("NoDesig.opj"));

    const ds = useApp.getState().datasets.find((d) => d.name === "NoDesig:NoDesig")!;
    expect(ds.errorRoles).toBeUndefined();
    expect(ds.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  // Round 7 (adversarial review, BLOCKER 1): io/origin_project/opj.py:257
  // sets `column_designations: {}` (empty, not absent) for every sheet-2+
  // pseudo-book, while `origin_column_names` is still populated -- see
  // lib/originBookRoles.test.ts's matching unit test for the full mechanism.
  // Left unfixed, this book's R/dR pair gets stamped `errorRoles: []`
  // (Origin's AUTHORITATIVE "no error columns", per O1) instead of staying
  // `undefined` (the label-guess opportunity), silently deleting error bars
  // a downstream `dataset.errorRoles ?? inferErrorBindings(...)` reader
  // would otherwise have drawn.
  it("Round 7: a sheet-2+ pseudo-book (origin_column_names present, column_designations empty) leaves errorRoles undefined, not the authoritative empty marker", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce({
      ...multiBookPayload(),
      books: [
        primaryMarker(["R", "dR"], "b0", {
          origin_book: "Sheet2",
          origin_column_names: ["B", "C"],
          column_designations: {},
        }),
        primaryMarker(trapLabels, "b1", trapMeta("Trap4")),
      ],
    });
    await useApp.getState().importFiles(files("Sheet2.opj"));

    const ds = useApp.getState().datasets.find((d) => d.name === "Sheet2:Sheet2")!;
    expect(ds.errorRoles).toBeUndefined();
    expect(ds.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

// Round 3 (L1): a ONE-workbook `.opj`/`.opju` never gets a `books[]` array at
// all (the backend only emits it for `len(books) > 1`) -- so it takes THIS
// single-file `else` branch, not the multi-book one above. Before this fix
// that branch called ONLY the label guesser (`importRoles`), so the exact
// harm E1 fixed for multi-book projects was still live for what is probably
// the MORE common Origin file.
describe("single-book Origin import provenance (FU-1 round 3, L1)", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  /** A single-book `.opj`-shaped payload: no `books[]` (so it takes the
   *  `else` branch), but `data.metadata` itself carries the SAME Origin
   *  designation metadata a real single-workbook project decodes. */
  const originPayload = (labels: string[], b: string, c: string, d: string) => ({
    time: [0, 1],
    values: [[10, 1, 2], [20, 3, 4]],
    labels,
    units: labels.map(() => ""),
    metadata: {
      origin_book: "Sheet1",
      origin_column_names: ["B", "C", "D"],
      column_designations: { A: "X", B: b, C: c, D: d },
    },
  });

  it("does NOT bind a genuine 'Depth' measurement column as an error role", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(originPayload(["Refl", "Depth", "Temp"], "Y", "Y", "Y"));
    await useApp.getState().importFiles(files("OneBook.opj"));

    const ds = useApp.getState().datasets[0];
    // O1 (round 5): same distinguishable-empty-array marker on the
    // single-file import path.
    expect(ds.errorRoles).toEqual([]);
    expect(ds.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("derives error roles from a genuine Y-error designation, leaving a plain Depth column beside it unbound", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(
      originPayload(["Refl", "Refl_err", "Depth"], "Y", "Y-error", "Y"),
    );
    await useApp.getState().importFiles(files("OneBook.opj"));

    const ds = useApp.getState().datasets[0];
    expect(ds.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
  });

  it("a genuinely non-Origin file (no designation metadata) still uses the label guess, unchanged", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce({
      time: [0, 1],
      values: [[1, 10], [2, 20]],
      labels: ["R", "dR"],
      units: ["", ""],
      metadata: {},
    });
    await useApp.getState().importFiles(files("plain.csv"));

    const ds = useApp.getState().datasets[0];
    expect(ds.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
  });
});

describe("import busy state (pendingOps, P3.4 slice 1)", () => {
  it("registers a pendingOps op while a single-file import is in flight, then clears it", async () => {
    let resolve!: (v: ReturnType<typeof payload>) => void;
    const pending = new Promise<ReturnType<typeof payload>>((r) => {
      resolve = r;
    });
    vi.mocked(uploadFile).mockReturnValue(pending);
    const file = new File(["T,M\n1,2\n"], "one.csv", { type: "text/csv" });

    const p = useApp.getState().importFiles([file]);
    expect(usePendingOps.getState().ops).toHaveLength(1);
    expect(usePendingOps.getState().ops[0].label).toBe("Importing one.csv…");

    resolve(payload());
    await p;
    expect(usePendingOps.getState().ops).toHaveLength(0);
  });

  it("ticks the op's label forward per file in a multi-file batch, without a new op each time", async () => {
    let resolve1!: (v: ReturnType<typeof payload>) => void;
    let resolve2!: (v: ReturnType<typeof payload>) => void;
    vi.mocked(importFile)
      .mockReturnValueOnce(new Promise((r) => (resolve1 = r)))
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)));

    const p = useApp.getState().importPaths(["/a/one.dat", "/b/two.dat"]);
    const firstId = usePendingOps.getState().ops[0].id;
    expect(usePendingOps.getState().ops[0].label).toBe("Importing 1/2: one.dat…");

    resolve1(payload());
    await vi.waitFor(() => expect(usePendingOps.getState().ops[0].label).toBe("Importing 2/2: two.dat…"));
    // Same op, just relabelled — not a second registration.
    expect(usePendingOps.getState().ops).toHaveLength(1);
    expect(usePendingOps.getState().ops[0].id).toBe(firstId);

    resolve2(payload());
    await p;
    expect(usePendingOps.getState().ops).toHaveLength(0);
  });

  it("the registered op carries a cancel callback", async () => {
    let resolve!: (v: ReturnType<typeof payload>) => void;
    vi.mocked(uploadFile).mockReturnValue(new Promise((r) => (resolve = r)));
    const file = new File(["x"], "one.csv");

    const p = useApp.getState().importFiles([file]);
    expect(typeof usePendingOps.getState().ops[0].cancel).toBe("function");

    resolve(payload());
    await p;
  });
});

describe("import cancellation (P3.4 slice 1)", () => {
  it("stops before the next file, keeps already-imported ones, and reports N/M completed", async () => {
    let resolve1!: (v: ReturnType<typeof payload>) => void;
    // The second file's fetch never settles on its own — it "hangs" until
    // cancel rejects it below, exactly like a real aborted fetch would.
    let reject2!: (e: unknown) => void;
    vi.mocked(importFile)
      .mockReturnValueOnce(new Promise((r) => (resolve1 = r)))
      .mockReturnValueOnce(new Promise((_r, rj) => (reject2 = rj)));

    const p = useApp.getState().importPaths(["/a/one.dat", "/b/two.dat", "/c/three.dat"]);
    resolve1(payload());
    await vi.waitFor(() => expect(usePendingOps.getState().ops[0].label).toContain("two.dat"));

    const cancel = usePendingOps.getState().ops[0].cancel!;
    cancel();
    reject2(abortError());
    await p;

    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["one.dat"]);
    expect(importFile).toHaveBeenCalledTimes(2); // never even started three.dat
    expect(useApp.getState().status).toBe("import cancelled — 1/3 completed");
  });

  it("passes an AbortSignal that is actually aborted when cancel() runs", async () => {
    let capturedSignal: AbortSignal | undefined;
    let reject!: (e: unknown) => void;
    vi.mocked(importFile).mockImplementation((_path, signal) => {
      capturedSignal = signal;
      return new Promise((_r, rj) => (reject = rj));
    });

    const p = useApp.getState().importPaths(["/a/one.dat"]);
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal!.aborted).toBe(false);

    usePendingOps.getState().ops[0].cancel!();
    expect(capturedSignal!.aborted).toBe(true);

    reject(abortError()); // what a real aborted fetch actually does
    await p;
    expect(useApp.getState().datasets).toHaveLength(0);
  });

  it("unregisters the op and clears the running guard on cancel", async () => {
    let reject!: (e: unknown) => void;
    vi.mocked(uploadFile).mockReturnValue(new Promise((_r, rj) => (reject = rj)));
    const file = new File(["x"], "one.csv");

    const p = useApp.getState().importFiles([file]);
    expect(isImportRunning()).toBe(true);
    usePendingOps.getState().ops[0].cancel!();
    reject(abortError());
    await p;

    expect(usePendingOps.getState().ops).toHaveLength(0);
    expect(isImportRunning()).toBe(false);
  });
});

describe("double-import guard (P3.4 slice 1, 2026-07-26 audit gap #1)", () => {
  it("a second importFiles call while one is running short-circuits with no fetch attempted", async () => {
    let resolve!: (v: ReturnType<typeof payload>) => void;
    vi.mocked(uploadFile).mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const first = new File(["x"], "first.csv");
    const second = new File(["y"], "second.csv");

    const p1 = useApp.getState().importFiles([first]);
    expect(isImportRunning()).toBe(true);

    await useApp.getState().importFiles([second]);
    expect(uploadFile).toHaveBeenCalledTimes(1); // only "first" ever attempted
    expect(useApp.getState().status).toContain("already running");

    resolve(payload());
    await p1;
  });

  it("importPaths is blocked by a running importFiles batch too (one shared guard)", async () => {
    let resolve!: (v: ReturnType<typeof payload>) => void;
    vi.mocked(uploadFile).mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const file = new File(["x"], "one.csv");

    const p1 = useApp.getState().importFiles([file]);
    await useApp.getState().importPaths(["/a/two.dat"]);
    expect(importFile).not.toHaveBeenCalled();

    resolve(payload());
    await p1;
  });

  it("the guard clears after successful completion, allowing the next import", async () => {
    await useApp.getState().importFiles([new File(["x"], "a.csv")]);
    expect(isImportRunning()).toBe(false);
    await useApp.getState().importFiles([new File(["y"], "b.csv")]);
    expect(uploadFile).toHaveBeenCalledTimes(2);
  });

  it("the guard clears after every file in the batch errors, allowing the next import", async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(new Error("bad file"));
    await useApp.getState().importFiles([new File(["x"], "bad.csv")]);
    expect(isImportRunning()).toBe(false);

    vi.mocked(uploadFile).mockResolvedValueOnce(payload());
    await useApp.getState().importFiles([new File(["y"], "ok.csv")]);
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["ok.csv"]);
  });

  it("the guard clears after cancellation, allowing an immediate re-import", async () => {
    let reject!: (e: unknown) => void;
    vi.mocked(uploadFile).mockReturnValueOnce(new Promise((_r, rj) => (reject = rj)));
    const p = useApp.getState().importFiles([new File(["x"], "one.csv")]);
    usePendingOps.getState().ops[0].cancel!();
    reject(abortError());
    await p;
    expect(isImportRunning()).toBe(false);

    vi.mocked(uploadFile).mockResolvedValueOnce(payload());
    await useApp.getState().importFiles([new File(["y"], "two.csv")]);
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["two.csv"]);
  });
});

describe("batch-import overlay offer (PLOT_WORKFLOW_PLAN #4)", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  it("offers an overlay for >=2 same-technique files, instead of the plain success toast", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFiles(files("a.xye", "b.xye"));

    const withAction = useToasts.getState().toasts.find((t) => t.action);
    expect(withAction).toBeDefined();
    expect(withAction!.msg).toBe("2 xrd.powder files imported — overlay in one plot?");
    expect(withAction!.action!.label).toBe("Overlay");
    // Replaces, not supplements, the generic "imported N files" toast.
    expect(toastMsgs().some((m) => /^imported \d/.test(m))).toBe(false);
  });

  it("clicking the offer's action calls plotSelectedTogether with the batch's dataset ids", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFiles(files("a.xye", "b.xye"));

    const ids = useApp.getState().datasets.map((d) => d.id);
    const offerToast = useToasts.getState().toasts.find((t) => t.action)!;
    offerToast.action!.onClick();

    expect(plotSelectedTogether).toHaveBeenCalledTimes(1);
    expect(plotSelectedTogether).toHaveBeenCalledWith(expect.arrayContaining(ids));
    expect((plotSelectedTogether as ReturnType<typeof vi.fn>).mock.calls[0][0]).toHaveLength(2);
  });

  it("declining (not clicking) leaves the batch datasets exactly as imported", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFiles(files("a.xye", "b.xye"));

    expect(useApp.getState().datasets).toHaveLength(2); // no overlay dataset added
    expect(plotSelectedTogether).not.toHaveBeenCalled();
  });

  it("no offer for a single file, even with a non-generic technique", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFiles(files("a.xye"));

    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(toastMsgs()).toContain("imported 1 file");
  });

  it("no offer for a mixed-technique batch", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("transport"));
    await useApp.getState().importFiles(files("a.xye", "b.dat"));

    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(toastMsgs()).toContain("imported 2 files");
  });

  it("no offer for an all-generic batch whose column shapes differ (not knowably similar)", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload())
      .mockResolvedValueOnce({ ...payload(), labels: ["R"], units: ["ohm"] });
    await useApp.getState().importFiles(files("a.csv", "b.csv"));

    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(toastMsgs()).toContain("imported 2 files");
  });

  // UX8-C: ten `Field (Oe), Moment (emu)` CSVs got no offer at all.
  it("offers the overlay for an all-generic batch with identical column labels and units", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload())
      .mockResolvedValueOnce(payload());
    await useApp.getState().importFiles(files("a.csv", "b.csv"));

    const withAction = useToasts.getState().toasts.find((t) => t.action);
    expect(withAction?.msg).toBe("2 files imported — overlay in one plot?");
  });

  it("the append-as-one command does not trigger the offer", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFilesAppended(files("a.xye", "b.xye"));

    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(plotSelectedTogether).not.toHaveBeenCalled();
  });
});

// FINDING 3 (final code-review round): `runImport` awaits
// `presentBatchOutcome` unguarded (importDatasets.ts) -- if the
// recipe-suggestion branch inside it rejects (e.g. a dynamic chunk-load
// failure), the exception used to propagate out of `presentBatchOutcome`
// itself, skipping the `if (lastError) toast(...)` line that comes right
// after it and leaking an unhandled rejection out of `runImport`. The fix is
// a try/catch INSIDE `presentBatchOutcome`'s recipe branch (degrading to the
// plain "imported N" toast), so the function never rejects and the caller's
// own post-await danger toast for a failed file always still runs.
describe("finding 3 — a failed recipe-suggestion lookup never swallows the failed-file danger toast", () => {
  it("still shows the danger toast for a failed file when the recipe-suggestion branch rejects", async () => {
    // One recipe in the project scope so the finding-6 empty-scope
    // short-circuit doesn't skip the recipe branch before it can reject --
    // its shape doesn't matter, `cleanMatchingPlotRecipe` is stubbed below
    // and never actually reads it.
    useApp.setState({ plotRecipes: [{ id: "r1" } as unknown as PlotRecipe] });
    useApp.setState({
      cleanMatchingPlotRecipe: vi.fn().mockRejectedValue(new Error("chunk load failed")),
    });
    vi.mocked(importFile)
      .mockRejectedValueOnce(new Error("file not found"))
      .mockResolvedValueOnce(payload());

    await useApp.getState().importPaths(["/gone.dat", "/ok.dat"]);

    expect(useToasts.getState().toasts.some((t) => t.kind === "danger" && t.msg.includes("gone.dat"))).toBe(true);
  });
});

// P3.4 error-quality audit (2026-09-14): "errors say what failed, whether data
// changed, and next action". The failed-file toast had the first and the third
// and not the second — the status line carried "imported 1/2" while the toast,
// which is what actually appears over the stage, named only the broken file.
describe("a partly-failed batch says how much of it landed", () => {
  it("the failure toast carries the imported count, not just the failure", async () => {
    vi.mocked(importFile)
      .mockRejectedValueOnce(new Error("file not found"))
      .mockResolvedValueOnce(payload());

    await useApp.getState().importPaths(["/gone.dat", "/ok.dat"]);

    // UX-C: plain-language headline (technical text sits behind Details), same facts.
    const failure = useToasts.getState().toasts.find((t) => t.kind === "danger");
    expect(failure, "the failed file still gets a danger toast").toBeDefined();
    expect(failure!.msg, "which file").toContain("gone.dat");
    expect(failure!.msg, "whether data changed").toContain("Imported 1 of 2 files");
    expect(failure!.actions?.map((a) => a.label), "next action").toContain("Details");
  });
});

describe("L0.46 — import lands in the selected folder", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  beforeEach(() => {
    useApp.setState({ librarySelection: null, workbooks: [] });
  });

  it("no selection: the dataset and its workbook land at the Library root", async () => {
    await useApp.getState().importFiles(files("a.csv"));
    const ds = useApp.getState().datasets[0];
    expect(ds.folderId).toBeUndefined();
    expect(useApp.getState().workbooks.find((w) => w.id === ds.workbookId)?.folderId).toBeUndefined();
  });

  it("a selected folder: the dataset AND its workbook get that folderId", async () => {
    useApp.setState({
      folders: [{ id: "f1", name: "Target", parentId: null, order: 0 }],
      librarySelection: { kind: "folder", id: "f1" },
    });
    await useApp.getState().importFiles(files("a.csv"));
    const ds = useApp.getState().datasets[0];
    expect(ds.folderId).toBe("f1");
    expect(useApp.getState().workbooks.find((w) => w.id === ds.workbookId)?.folderId).toBe("f1");
  });

  it("a selected workbook: imports into THAT workbook's folder, not a new one", async () => {
    useApp.setState({
      folders: [{ id: "f1", name: "Target", parentId: null, order: 0 }],
      workbooks: [{ id: "w0", name: "Existing", folderId: "f1" }],
      librarySelection: { kind: "workbook", id: "w0" },
    });
    await useApp.getState().importFiles(files("a.csv"));
    expect(useApp.getState().datasets[0].folderId).toBe("f1");
  });

  it("a selected root-level workbook (no folderId): imports to root", async () => {
    useApp.setState({
      workbooks: [{ id: "w0", name: "Existing" }],
      librarySelection: { kind: "workbook", id: "w0" },
    });
    await useApp.getState().importFiles(files("a.csv"));
    expect(useApp.getState().datasets[0].folderId).toBeUndefined();
  });

  it("the SAME target applies to every file in the batch", async () => {
    useApp.setState({
      folders: [{ id: "f1", name: "Target", parentId: null, order: 0 }],
      librarySelection: { kind: "folder", id: "f1" },
    });
    vi.mocked(uploadFile).mockResolvedValueOnce(payload()).mockResolvedValueOnce(payload());
    await useApp.getState().importFiles(files("a.csv", "b.csv"));
    expect(useApp.getState().datasets.every((d) => d.folderId === "f1")).toBe(true);
  });
});

describe("L0.46 — batch folder suggestion (never creates without the click)", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  beforeEach(() => {
    // A shared prefix batch must NOT also qualify for the overlay offer, or
    // the overlay wins and this offer never appears — keep every dataset
    // "generic" (no technique) AND give each its own column name (UX8-C: a
    // generic batch with one column shape qualifies for the overlay).
    // Explicit reset: the previous describe block's tests set
    // librarySelection/workbooks, and the file's top-level beforeEach doesn't
    // touch either (only datasets/folders/activeId/selectedIds/toasts).
    let n = 0;
    vi.mocked(uploadFile).mockImplementation(async () => ({ ...payload(), labels: [`M${++n}`] }));
    useApp.setState({ librarySelection: null, workbooks: [] });
  });

  it("offers a folder-creation toast for a shared filename-stem prefix", async () => {
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat"));
    const withAction = useToasts.getState().toasts.find((t) => t.action);
    expect(withAction?.msg).toBe('2 files imported — create folder "scan"?');
    expect(withAction!.action!.label).toBe('Create folder "scan"');
  });

  it("does NOT create the folder until the action is clicked", async () => {
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat"));
    expect(useApp.getState().folders).toEqual([]);
  });

  it("clicking the action creates the folder and moves the batch's workbooks into it", async () => {
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat"));
    const withAction = useToasts.getState().toasts.find((t) => t.action)!;
    withAction.action!.onClick();

    const s = useApp.getState();
    expect(s.folders).toHaveLength(1);
    const folder = s.folders[0];
    expect(folder.name).toBe("scan");
    expect(s.datasets.every((d) => d.folderId === folder.id)).toBe(true);
    expect(s.workbooks.every((w) => w.folderId === folder.id)).toBe(true);
  });

  it("the new folder lands under the import's target, not always root", async () => {
    useApp.setState({
      folders: [{ id: "parent", name: "Parent", parentId: null, order: 0 }],
      librarySelection: { kind: "folder", id: "parent" },
    });
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat"));
    useToasts.getState().toasts.find((t) => t.action)!.action!.onClick();
    const newFolder = useApp.getState().folders.find((f) => f.id !== "parent")!;
    expect(newFolder.parentId).toBe("parent");
  });

  it("no offer when the shared prefix is under 3 characters", async () => {
    await useApp.getState().importFiles(files("a1.dat", "a2.dat"));
    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(toastMsgs()).toContain("imported 2 files");
  });

  it("no offer when the filenames share no common prefix", async () => {
    await useApp.getState().importFiles(files("alpha.dat", "beta.dat"));
    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
  });

  it("suppressFolderOffer skips just the folder suggestion, falling through to the plain toast (worksheet audit)", async () => {
    // "Import as sheets of one workbook…" (commands/importAsSheets.ts) passes
    // this so its own batch of same-prefix files never shows the ordinary
    // "create folder?" suggestion — those files are about to become sheets of
    // ONE workbook, not candidates for a new folder.
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat"), { suppressFolderOffer: true });
    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
    expect(toastMsgs()).toContain("imported 2 files");
  });

  it("no offer for a single file", async () => {
    await useApp.getState().importFiles(files("scan_001.dat"));
    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
  });

  it("the overlay offer wins when both would qualify (never stacks two action toasts)", async () => {
    vi.mocked(uploadFile)
      .mockResolvedValueOnce(payload("xrd.powder"))
      .mockResolvedValueOnce(payload("xrd.powder"));
    await useApp.getState().importFiles(files("scan_1.xye", "scan_2.xye"));
    const actionToasts = useToasts.getState().toasts.filter((t) => t.action);
    expect(actionToasts).toHaveLength(1);
    expect(actionToasts[0].action!.label).toBe("Overlay");
  });

  it("offers a folder for 3 plain files sharing a prefix too, not just 2", async () => {
    await useApp.getState().importFiles(files("scan_1.dat", "scan_2.dat", "scan_3.dat"));
    const withAction = useToasts.getState().toasts.find((t) => t.action);
    expect(withAction?.msg).toBe('3 files imported — create folder "scan"?');
  });

  // P2 review fix — the reviewer's exact negative case: a SINGLE Origin
  // project file fanning out to several books creates several DATASETS
  // whose names all share the SAME "<stem>:" prefix by construction (every
  // book-derived dataset is named `${stem}:${label}`) — before the fix this
  // passed the (wrong) "an Origin fan-out never qualifies" guard and got a
  // bogus folder offer stacked on top of the project folder planOriginImport
  // already created for it.
  it("does NOT offer a folder for a multi-book Origin project (one FILE, several created datasets)", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce({
      ...payload(),
      books: [
        { ...payload(), metadata: { origin_book: "Book1" } },
        { ...payload(), metadata: { origin_book: "Book2" } },
        { ...payload(), metadata: { origin_book: "Book3" } },
      ],
    });
    await useApp.getState().importFiles(files("Moke.opj"));
    // The fan-out really happened (proves this isn't a false negative from a
    // parse failure) — 3 datasets from 1 file, names sharing a long prefix.
    expect(useApp.getState().datasets.map((d) => d.name).sort()).toEqual([
      "Moke:Book1",
      "Moke:Book2",
      "Moke:Book3",
    ]);
    expect(useToasts.getState().toasts.some((t) => t.action)).toBe(false);
  });
});

// The `preview_sampled` PLUMBING (BUG-006 site 9). Round 4 deleted the single line
// carrying this from the wire entry onto `pending` and the whole suite stayed green,
// so nothing pinned it. (An earlier version of this comment quoted "621 files / 9,784
// tests"; both numbers were wrong — 620 files, and the parent total was 9,782. Quoted
// counts get checked around here, so don't quote one you didn't measure.) Losing it silently reverts every
// lazy Origin book to fail-closed: text columns hidden, edits refused. Which is the
// regression the flag exists to remove.
describe("a lazy book's preview_sampled reaches its pending ref", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  const payload = (previewSampled: boolean | undefined) => ({
    time: [0, 1],
    values: [[0], [1]],
    labels: ["Y"],
    units: [""],
    metadata: { origin_book: "Primary" },
    book_source: { kind: "path" as const, path: "/p.opj" },
    books: [
      { lazy: false as const, primary: true as const, id: "b0", labels: ["Y"], units: [""], metadata: { origin_book: "Primary" }, rows: 2, cols: 1 },
      {
        lazy: true as const,
        id: "b1",
        labels: ["Y"],
        units: [""],
        metadata: { origin_book: "Lazy" },
        rows: 500,
        cols: 1,
        preview: { time: [0, 1], values: [[0], [1]] },
        ...(previewSampled === undefined ? {} : { preview_sampled: previewSampled }),
      },
    ],
  });

  const importOne = async (previewSampled: boolean | undefined) => {
    vi.mocked(uploadFile).mockResolvedValueOnce(payload(previewSampled) as never);
    await useApp.getState().importFiles(files("p.opj"));
    return useApp.getState().datasets.find((d) => d.pending != null)?.pending;
  };

  it("carries a TRUE flag through", async () => {
    expect((await importOne(true))?.previewSampled).toBe(true);
  });

  it("carries a FALSE flag through — the value that UN-hides the columns", async () => {
    expect((await importOne(false))?.previewSampled).toBe(false);
  });

  it("leaves it undefined when an older backend omits it, so the reader fails closed", async () => {
    expect((await importOne(undefined))?.previewSampled).toBeUndefined();
  });
});

// Group T: the flag says a preview's rows ARE a sample; `preview_rows` says WHICH
// rows, and that map has to land on the PREVIEW DataStruct's own metadata — the
// only place `lib/barlayout.ts`'s label resolver (holding a DataStruct and nothing
// else) can reach it. Lose this line and every sampled Origin book's bar-chart
// categories silently revert to formatted numbers.
describe("a lazy book's preview_rows lands on the preview's metadata", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  const payload = (previewRows: unknown) => ({
    time: [0, 1],
    values: [[0], [1]],
    labels: ["Y"],
    units: [""],
    metadata: { origin_book: "Primary" },
    book_source: { kind: "path" as const, path: "/p.opj" },
    books: [
      { lazy: false as const, primary: true as const, id: "b0", labels: ["Y"], units: [""], metadata: { origin_book: "Primary" }, rows: 2, cols: 1 },
      {
        lazy: true as const,
        id: "b1",
        labels: ["Y"],
        units: [""],
        // A row-indexed sidecar for the WHOLE 500-row book, which is the shape
        // that makes the map worth carrying at all.
        metadata: { origin_book: "Lazy", text_columns: { Group: ["A", "B"] } },
        rows: 500,
        cols: 1,
        // Two preview rows, sampled from a 500-row book.
        preview: { time: [0, 1], values: [[0], [1]] },
        preview_sampled: true,
        ...(previewRows === undefined ? {} : { preview_rows: previewRows }),
      },
    ],
  });

  // Clears the store on every call, not just every test: the malformed-map case
  // below imports several payloads in one `it`, and `find` would otherwise keep
  // answering with the first import's dataset and pass no matter what.
  const importOne = async (previewRows: unknown) => {
    useApp.setState({ datasets: [], folders: [], activeId: null, selectedIds: [] });
    vi.mocked(uploadFile).mockResolvedValueOnce(payload(previewRows) as never);
    await useApp.getState().importFiles(files("p.opj"));
    return useApp.getState().datasets.find((d) => d.pending != null)?.data;
  };

  it("carries a valid map onto the preview as preview_source_rows", async () => {
    const data = await importOne([17, 402]);
    expect(data?.metadata?.["preview_source_rows"]).toEqual([17, 402]);
    // ...alongside the book metadata it travels with, not instead of it.
    expect(data?.metadata?.["origin_book"]).toBe("Lazy");
    expect(data?.metadata?.["text_columns"]).toEqual({ Group: ["A", "B"] });
  });

  it("adds nothing when the backend sends no map (an unsampled or older payload)", async () => {
    const data = await importOne(undefined);
    expect(data?.metadata && "preview_source_rows" in data.metadata).toBe(false);
  });

  it("DROPS a malformed map instead of persisting it — the reader must degrade, not mislabel", async () => {
    // Each of these would survive into the `.dwk` if the producer trusted the
    // wire: a length that disagrees with the preview's row count, a
    // non-integer/negative index, an index past the book's own 500 rows, and a
    // value that is not an array of numbers at all.
    for (const bad of [[17], [17, 402, 403], [1.5, 2], [-1, 2], [17, 500], "17,402", ["17", "402"], null]) {
      const data = await importOne(bad);
      expect(data?.metadata && "preview_source_rows" in data.metadata, JSON.stringify(bad)).toBe(false);
    }
  });
});

// Review finding 4: a preview the backend did NOT sample can still be SHORTER
// than the book — the padding trim leaves a strict PREFIX — and the backend
// correctly sends no map for it, because the rows correspond. A reader holding
// only the DataStruct cannot tell that prefix from a sample, so it degraded to
// numbers; the importer synthesizes the identity map that removes the guess, for
// zero wire cost.
describe("a TRIMMED (unsampled, shorter) preview gets the identity map", () => {
  const files = (...names: string[]) => names.map((n) => new File(["x"], n));

  const payload = (opts: { previewRows: number; bookRows: number; sampled?: boolean }) => ({
    time: [0, 1],
    values: [[0], [1]],
    labels: ["Y"],
    units: [""],
    metadata: { origin_book: "Primary" },
    book_source: { kind: "path" as const, path: "/p.opj" },
    books: [
      { lazy: false as const, primary: true as const, id: "b0", labels: ["Y"], units: [""], metadata: { origin_book: "Primary" }, rows: 2, cols: 1 },
      {
        lazy: true as const,
        id: "b1",
        labels: ["Y"],
        units: [""],
        // The text column comes at the BOOK's row count, which is the whole
        // reason a shorter preview needs to say how its rows line up.
        metadata: { origin_book: "Lazy", text_columns: { Group: Array.from({ length: opts.bookRows }, (_, i) => `g${i}`) } },
        rows: opts.bookRows,
        cols: 1,
        preview: {
          time: Array.from({ length: opts.previewRows }, (_, i) => i),
          values: Array.from({ length: opts.previewRows }, (_, i) => [i]),
        },
        ...(opts.sampled === undefined ? {} : { preview_sampled: opts.sampled }),
      },
    ],
  });

  const importOne = async (opts: { previewRows: number; bookRows: number; sampled?: boolean }) => {
    useApp.setState({ datasets: [], folders: [], activeId: null, selectedIds: [] });
    vi.mocked(uploadFile).mockResolvedValueOnce(payload(opts) as never);
    await useApp.getState().importFiles(files("p.opj"));
    return useApp.getState().datasets.find((d) => d.pending != null)?.data;
  };

  it("installs [0..n-1] when the preview is a strict PREFIX of the book", async () => {
    // Book15's real shape: 180 rows, 19 of them trailing padding, trimmed away.
    const data = await importOne({ previewRows: 161, bookRows: 180, sampled: false });
    expect(data?.metadata?.[PREVIEW_SOURCE_ROWS]).toEqual(
      Array.from({ length: 161 }, (_, i) => i),
    );
  });

  it("adds nothing when an unsampled preview is the WHOLE book — the rows already agree", async () => {
    // No length disagreement to explain, so no map: a reader reads cell r for
    // row r and never consults one.
    const data = await importOne({ previewRows: 180, bookRows: 180, sampled: false });
    expect(data?.metadata && PREVIEW_SOURCE_ROWS in data.metadata).toBe(false);
  });

  it("adds nothing when the flag is UNDEFINED — an older backend cannot vouch for a prefix", async () => {
    // The load-bearing half. `undefined` is exactly the case where the shorter
    // preview might be a sample, and inventing an identity map for a sample is
    // the mislabelling this whole key exists to prevent.
    const data = await importOne({ previewRows: 161, bookRows: 180 });
    expect(data?.metadata && PREVIEW_SOURCE_ROWS in data.metadata).toBe(false);
  });

  it("adds nothing when the preview IS sampled and no map came with it", async () => {
    const data = await importOne({ previewRows: 161, bookRows: 180, sampled: true });
    expect(data?.metadata && PREVIEW_SOURCE_ROWS in data.metadata).toBe(false);
  });
});

describe("XRD map colour scale", () => {
  const map = (technique: Technique) => ({
    time: [0, 1, 2],
    values: [[0, 0, 1], [1, 0, 10], [2, 0, 1000]],
    labels: ["x", "y", "Counts"],
    units: ["deg", "deg", "cts"],
    metadata: { technique, is2D: true },
  });
  beforeEach(() => useApp.setState({ mapViews: {} }));

  it("opens an RSM / pole figure on a log colour scale that saves and reloads", async () => {
    vi.mocked(importFile).mockResolvedValue(map("xrd.rsm"));
    await useApp.getState().importPaths(["/data/rsm.xrdml"]);
    const s = useApp.getState();
    const id = s.datasets[0].id;
    expect(s.mapViews[id]).toEqual({ ...DEFAULT_MAP_VIEW, logZ: true });
    const save = () => {
      const { datasets, mapViews } = useApp.getState();
      return parseWorkspace(serializeWorkspace({ datasets, mapViews }));
    };
    expect(save().mapViews?.[id]?.logZ).toBe(true);
    // Switched to linear, the entry is default-equal: it saves as nothing and
    // reloads linear (the absent-entry default), never back to log.
    useApp.getState().setMapLogZ(id, false);
    const linear = save();
    expect(linear.mapViews?.[id]?.logZ ?? false).toBe(false);
  });

  it("opens a small-angle (canSAS) detector map on a log colour scale, by its recorded format", async () => {
    // The 2-D canSAS import is tagged generic (it is not an I(Q) curve), so the
    // default must key on what the import recorded, not on the technique tag.
    const sans = { ...map("generic"), metadata: { technique: "generic", is2D: true, cansas: true } };
    vi.mocked(importFile).mockResolvedValue(sans);
    await useApp.getState().importPaths(["/data/sans_2d.h5"]);
    const s = useApp.getState();
    expect(s.mapViews[s.datasets[0].id]).toEqual({ ...DEFAULT_MAP_VIEW, logZ: true });
  });

  it("leaves a 1-D canSAS curve and other maps alone", async () => {
    const curve = { ...map("sans"), metadata: { technique: "sans", cansas: true } };
    vi.mocked(importFile).mockResolvedValue(curve);
    await useApp.getState().importPaths(["/data/sans_1d.h5"]);
    expect(useApp.getState().mapViews).toEqual({});
  });

  it("leaves other maps and 1-D scans alone", async () => {
    vi.mocked(importFile).mockResolvedValueOnce(map("generic")).mockResolvedValueOnce(payload("xrd.rsm"));
    await useApp.getState().importPaths(["/data/a.dat", "/data/b.dat"]);
    expect(useApp.getState().mapViews).toEqual({});
  });
});

describe("a failed upload (UX-C)", () => {
  it("raises a plain-language danger toast whose wizard action carries the file", async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(new Error("no parser registered for 'garbage.dat' (extension '.dat')"));
    useToasts.setState({ toasts: [] });
    useApp.setState({ importWizardOpen: false });
    const file = new File([new Uint8Array([0, 255, 7, 1])], "garbage.dat");
    await useApp.getState().importFiles([file]);
    const t = useToasts.getState().toasts.find((x) => x.kind === "danger");
    expect(t?.msg).toBe("Couldn't read garbage.dat — the format wasn't recognised.");
    t?.actions?.find((a) => a.label === "Import with options…")?.onClick();
    expect(useApp.getState().importWizardOpen).toBe(true);
    const { useWizardHandoff } = await import("../lib/importFailureToast");
    expect(useWizardHandoff.getState().file).toBe(file);
  });
});
