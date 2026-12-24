// e2e/specs/quick-figure-lifecycle.spec.ts drives the REAL File menu with an
// EXACT-text locator on the Save-As command's label to trigger a real
// browser download — the realest available path for a project save/reload
// round trip (see that spec's own header). A silent label rename here
// (exactly what happened: "Save project (.dwk)…" -> "Save project as
// (.dwk)…", when the quick-save sibling command that motivated the "as"
// distinction was later removed for bundle-size reasons, leaving the
// rename with no remaining purpose) leaves the e2e locator matching
// nothing: `.click()` never lands on a real menu item, and the spec's
// `page.waitForEvent("download")` times out 60s later with an error that
// points at the download wait, not the actual cause.
//
// `npx vitest run` never runs `e2e/specs/*` (a separate Playwright suite,
// `npm run e2e`), so nothing in the fast unit loop caught this. This pin
// reads the e2e spec's OWN locator string from source and cross-checks it
// against the live command registry, so the next rename fails in
// milliseconds here instead of a 60-second CI timeout with a misleading
// "no download fired" symptom.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withCommandDocs } from "./commandDocs";
import { buildFileCommands, runLazy } from "./fileCommands";
import { runExportConsolidated } from "./fileCommandsLazy";
import { runAction } from "../store/commands";
import { spatialComposition } from "../lib/composition";
import { defaultPageSetup } from "../lib/pageGeometry";
import { usePendingOps } from "../store/pendingOps";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";

// F1 (2026-09-13 adversarial review of d6e67fb7): "export-page" resolves its
// own params dialog IMMEDIATELY here (unlike a real one) — its pendingOp is
// registered AFTER the dialog resolves (F4: exportPageCommand.ts prompts
// before beginOp), so what needs to hang to keep the op observable is the
// underlying network request, exactly like the stalled `fetch` below covers
// for export-csv/hdf5/origin. Module-level (vitest hoists `vi.mock`): no
// other test in this file drives the "Export page…" command, so this is
// inert for all of them.
vi.mock("../components/overlays/ParamDialog", () => ({
  askParams: vi.fn().mockResolvedValue({ fmt: "pdf", dpi: 300 }),
}));

/** The exact string quick-figure-lifecycle.spec.ts passes to `getByText(...,
 *  { exact: true })` for the click that must trigger the project-save
 *  download — i.e. the literal text `page.waitForEvent("download")` is
 *  paired with in that spec's `Promise.all`. Read from source rather than
 *  hand-copied, so this pin can't itself drift from what the e2e spec
 *  actually asserts. */
function e2eSaveDownloadLocatorText(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const specPath = resolve(here, "../../e2e/specs/quick-figure-lifecycle.spec.ts");
  const src = readFileSync(specPath, "utf-8");
  const match =
    /page\.waitForEvent\("download"\),\s*\n\s*page\.getByRole\("menuitem",\s*\{\s*name:\s*"([^"]+)"\s*\}\)\.click\(\)/.exec(
      src,
    );
  if (!match) {
    throw new Error(
      "could not find the download-triggering getByRole(...).click() in " +
        "e2e/specs/quick-figure-lifecycle.spec.ts — did its shape change? update this pin's regex",
    );
  }
  return match[1];
}

describe("File menu — Save-As label matches the e2e download-trigger locator", () => {
  it("keeps commands.ts's save-workspace label in sync with the e2e spec's exact-text locator", () => {
    const expected = e2eSaveDownloadLocatorText();
    const cmd = buildFileCommands(useApp.getState).find((c) => c.id === "save-workspace");
    expect(cmd).toBeDefined();
    expect(cmd?.label).toBe(expected);
  });
});

vi.mock("./packProjectCommands", () => ({ runPackProject: vi.fn() }));

describe("File menu — demo dataset (UX-Q: the Library header button is gone)", () => {
  it("the demo + bundled-sample commands stay registered under File", () => {
    const cmds = buildFileCommands(useApp.getState);
    expect(cmds.find((c) => c.id === "demo")).toMatchObject({ group: "File", label: "Add demo dataset" });
    expect(cmds.find((c) => c.id === "load-sample")).toBeTruthy();
  });
});

describe("File menu — Pack Project command", () => {
  it("has a description and an ellipsis-terminated label (every registered command needs a description)", () => {
    const cmd = withCommandDocs(buildFileCommands(useApp.getState)).find((c) => c.id === "pack-project");
    expect(cmd).toBeDefined();
    expect(cmd?.description).toBeTruthy();
    expect(cmd?.label.endsWith("…")).toBe(true);
  });

  it("loads the lazy module and delegates to runPackProject when run", async () => {
    const cmd = buildFileCommands(useApp.getState).find((c) => c.id === "pack-project");
    if (!cmd) throw new Error("no pack-project command");
    // `Action.run` is typed `() => void` (store/commands.ts), but this
    // command's actual body returns the `import().then(...)` promise — cast
    // to await it rather than racing the dynamic import.
    await (cmd.run() as unknown as Promise<void>);
    const { runPackProject } = await import("./packProjectCommands");
    expect(runPackProject).toHaveBeenCalledOnce();
  });
});

// PRIMARY_SOFTWARE_AUDIT_PLAN P3.4 (safe cancel for long export operations):
// export-csv/export-hdf5/export-origin route through lib/exportActive.ts,
// which now registers its own cancellable pendingOps entry (label + Cancel
// callback). Their `run()` bodies MUST be `void`-prefixed (like
// export-figure's own dynamic import already was) so store/commands.ts's
// `runAction` chokepoint does not ALSO wrap the returned promise in a SECOND,
// generic (non-cancellable) op under the action's own label — that bug shape
// is exactly what going through the real `runAction` entry point here (not
// calling `cmd.run()` directly) catches.
describe("File menu — export commands register exactly one pending op (no double-registration)", () => {
  beforeEach(() => {
    usePendingOps.setState({ ops: [] });
    useApp.setState({
      datasets: [
        { id: "d1", name: "scan.dat", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } },
      ],
      activeId: "d1",
    });
    // A stalled fetch (never settling on its own) so the op stays registered
    // long enough to observe -- without this, the real export request
    // rejects near-instantly (no backend in this test environment) entirely
    // via microtasks, and vi.waitFor's macrotask-based poll never gets a
    // chance to run before begin+end have both already happened.
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // F2 (2026-09-13 round-2 review): the quick figure-export dialog (now
  // "export-figure-quick"; UX-H moved "export-figure" to the preview) is `void`-prefixed for
  // the identical reason (see fileCommands.ts) and was missing here too —
  // the same hole F1's fix closed for "export-page" alone. Sabotage: delete
  // the `void` at fileCommands.ts's "export-figure" run() and this fails.
  // P3.4: "export-consolidated" joined once runExportConsolidated registered
  // its own cancellable op (runCancellable); before that, runAction's generic
  // cancel-less wrap was its only entry.
  // "export-origin-project" (File ▸ Export Origin project (.opj)…) runs the
  // same runCancellable shape as export-consolidated.
  it.each(["export-csv", "export-hdf5", "export-origin", "export-figure-quick", "export-consolidated", "export-origin-project"])(
    "%s via runAction registers exactly one pendingOps entry, with a cancel callback",
    async (id) => {
      const cmd = buildFileCommands(useApp.getState).find((c) => c.id === id);
      if (!cmd) throw new Error(`no ${id} command`);
      runAction(cmd);
      // Wait for the CANCELLABLE op specifically, not just "any op" — a
      // transient, cancel-less "Loading …" op (F5's runLazy, wrapping the
      // dynamic import itself; N4: each site now has its own label) exists
      // briefly first and ends before the real one begins (sequential,
      // never concurrent with it), so polling
      // for "any op" can catch that one instead and see a `cancel` of
      // `undefined`.
      await vi.waitFor(() => expect(usePendingOps.getState().ops.some((o) => o.cancel)).toBe(true));
      // Exactly one -- a second, generic entry from runAction's own
      // (non-cancellable) wrap would mean run() was not void-prefixed.
      expect(usePendingOps.getState().ops).toHaveLength(1);
      expect(typeof usePendingOps.getState().ops[0].cancel).toBe("function");
      // Clean up: cancel so the stalled fetch's fallout doesn't leak into
      // the next test as an unresolved op/promise.
      usePendingOps.getState().ops[0].cancel!();
    },
  );
});

// F1 (2026-09-13 adversarial review of d6e67fb7): "export-page" is
// `void`-prefixed (fileCommands.ts, same reasoning as the block above) but
// was missing from that `it.each` list — dropping the `void` there left
// 104/104 green, since nothing exercised it via the real `runAction`
// chokepoint. It needs its own fixture (a satisfied `canExportSpatialPage`
// composition/pageSetup, and a hung `askParams` — mocked at the top of this
// file) rather than joining the generic list above.
describe("File menu — export-page command registers exactly one pending op (no double-registration)", () => {
  beforeEach(() => {
    usePendingOps.setState({ ops: [] });
    useApp.setState({
      datasets: [
        { id: "d1", name: "book", data: { time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} } },
      ],
      activeId: "d1",
      composition: spatialComposition([
        {
          datasetId: "d1",
          xKey: null,
          yKeys: [0],
          xLim: [0, 1],
          yLim: [1, 2],
          xLog: false,
          yLog: false,
          row: 0,
          col: 0,
          pageRect: { left: 0.1, top: 0.2, width: 0.7, height: 0.6 },
        },
      ]),
      pageSetup: defaultPageSetup(),
    });
    // Stalled fetch: exportFigurePage (lib/api/figurePage.ts) eventually
    // calls it — same reasoning as the block above.
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("export-page via runAction registers exactly one pendingOps entry, with a cancel callback", async () => {
    const cmd = buildFileCommands(useApp.getState).find((c) => c.id === "export-page");
    if (!cmd) throw new Error("no export-page command");
    runAction(cmd);
    // See the it.each block above: wait for the CANCELLABLE op, not "any op"
    // — runLazy's transient "Loading …" op has no cancel and ends
    // before the real one begins.
    await vi.waitFor(() => expect(usePendingOps.getState().ops.some((o) => o.cancel)).toBe(true));
    // Exactly one -- a second, generic entry from runAction's own
    // (non-cancellable) wrap would mean run() was not void-prefixed.
    expect(usePendingOps.getState().ops).toHaveLength(1);
    expect(typeof usePendingOps.getState().ops[0].cancel).toBe("function");
    usePendingOps.getState().ops[0].cancel!();
  });
});

// F5 (2026-09-13 adversarial review of d6e67fb7): every export command body
// above is a bare `void import(...).then((m) => m.runX(...))` with no
// `.catch` — a failed chunk load was a silent no-op PLUS an unhandled
// rejection. `runLazy` is the shared fix; pinned directly here rather than
// through a real dynamic-import failure (fragile to simulate reliably
// across bundlers/test runners) since it is the one thing every one of
// those call sites actually delegates to.
describe("runLazy (F5: dynamic-import failures toast instead of vanishing)", () => {
  beforeEach(() => {
    usePendingOps.setState({ ops: [] });
    useToasts.setState({ toasts: [] });
  });

  // N3 (2026-09-13 round-2 review): the message used to double "load"
  // ("Loading export failed to load: …") because it appended onto the
  // already-gerund label instead of describing what failed.
  it("toasts a load failure and leaves no dangling pendingOp", async () => {
    const err = new Error("network error");
    await expect(runLazy("Loading export…", () => Promise.reject(err))).rejects.toBe(err);
    expect(usePendingOps.getState().ops).toHaveLength(0);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual([
      "Could not load the export: network error",
    ]);
  });

  it("registers and clears a pendingOp for the click-to-chunk-loaded window on success", async () => {
    let resolveLoad!: (v: string) => void;
    const p = runLazy("Loading export…", () => new Promise<string>((r) => (resolveLoad = r)));
    await vi.waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(1));
    expect(usePendingOps.getState().ops[0].label).toBe("Loading export…");
    resolveLoad("module");
    expect(await p).toBe("module");
    expect(usePendingOps.getState().ops).toHaveLength(0);
    expect(useToasts.getState().toasts).toEqual([]); // no failure toast on success
  });
});

// P3.4 safe cancel: File ▸ Export consolidated CSV is a StatusBar op with a
// Cancel that aborts the request; a cancelled export saves nothing, raises no
// error toast and leaves a status line.
describe("File ▸ Export consolidated CSV cancel (P3.4)", () => {
  beforeEach(() => {
    usePendingOps.setState({ ops: [] });
    useToasts.setState({ toasts: [] });
    useApp.setState({
      datasets: [
        { id: "d1", name: "a.dat", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } },
        { id: "d2", name: "b.dat", data: { time: [0], values: [[2]], labels: ["A"], units: [""], metadata: {} } },
      ],
      status: "",
    });
  });

  it("Cancel aborts the request, reports a status line and no error toast", async () => {
    let signal: AbortSignal | undefined;
    const fn = vi.fn((_body: unknown, s?: AbortSignal) => {
      signal = s;
      return new Promise<void>((_, reject) =>
        s?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
      );
    });
    const p = runExportConsolidated(useApp.getState, fn);
    await vi.waitFor(() => expect(signal).toBeDefined());
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Exporting 2 datasets…"]);
    usePendingOps.getState().ops[0].cancel?.();
    await p;
    expect(signal?.aborted).toBe(true);
    expect(useApp.getState().status).toBe("export cancelled");
    expect(useToasts.getState().toasts).toEqual([]);
    expect(usePendingOps.getState().ops).toEqual([]);
  });

  it("reports completion, with the file name, on the status line (UX-020)", async () => {
    await runExportConsolidated(useApp.getState, vi.fn(() => Promise.resolve()));
    expect(useApp.getState().status).toBe("exported 2 datasets to consolidated.csv");
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["exported 2 datasets to consolidated.csv"]);
  });

  it("still reports a real failure as a failure", async () => {
    const fn = vi.fn(() => Promise.reject(new Error("disk full")));
    await runExportConsolidated(useApp.getState, fn);
    expect(useApp.getState().status).toBe("export failed: disk full");
    expect(usePendingOps.getState().ops).toEqual([]);
  });
});
