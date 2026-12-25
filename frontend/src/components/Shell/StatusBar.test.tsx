import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import StatusBar from "./StatusBar";
import { CHECKING_DRIVE, noteStatusPath } from "../../lib/statusLine";
import { HEALTHY } from "../../lib/autosaveGenerations";
import { autosaveErrorText } from "../../lib/autosaveSizeHint";
import { useConnection } from "../../lib/lifecycle";
import { exportFigure } from "../../lib/api/figures";
import { runExportFigureCommand } from "../../lib/exportFigureCommand";
import { useAutosaveStatus } from "../../store/autosaveStatus";
import { trackJob } from "../../store/pendingOpActions";
import { beginOp, endOp, updateOp, usePendingOps } from "../../store/pendingOps";
import { makeDemoDataset } from "../../lib/demo";
import { useApp } from "../../store/useApp";

const { retryAutosaveRestoreNow } = vi.hoisted(() => ({ retryAutosaveRestoreNow: vi.fn(() => true) }));
vi.mock("../../autosaveStartupRestore", () => ({ retryAutosaveRestoreNow }));
vi.mock("../../lib/api/figures", () => ({ exportFigure: vi.fn() }));
vi.mock("../overlays/ParamDialog", () => ({
  askParams: vi.fn().mockResolvedValue({
    fmt: "pdf",
    style: "default",
    dpi: 300,
    title: "",
    x_label: "",
    y_label: "",
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  useApp.setState({ status: "ready", datasets: [], activeId: null });
  useConnection.setState({ connected: true });
  useAutosaveStatus.setState({ health: HEALTHY });
  usePendingOps.setState({ ops: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("StatusBar pending-op indicator (P3.4 slice 2)", () => {
  it("does not show a fresh op immediately (age-gate)", () => {
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
    });
    expect(screen.queryByText("Export figure…")).not.toBeInTheDocument();
  });

  it("shows an op's label once it has been pending past the age-gate", () => {
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText("Export figure…")).toBeInTheDocument();
  });

  it("hides again once the op completes", () => {
    render(<StatusBar />);
    let id = -1;
    act(() => {
      id = beginOp("Export figure…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText("Export figure…")).toBeInTheDocument();
    act(() => {
      endOp(id);
    });
    expect(screen.queryByText("Export figure…")).not.toBeInTheDocument();
  });

  it('shows "and N more" once multiple ops are past the gate', () => {
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
      beginOp("Export Origin (.ogs)…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText(/Export figure…/)).toBeInTheDocument();
    expect(screen.getByText(/\+1 more/)).toBeInTheDocument();
  });

  it("UX10-D: the autosave label says 'autosaved', not 'saved'", () => {
    useAutosaveStatus.setState({ health: { savedAt: new Date(2026, 10, 24, 5, 6).getTime(), error: null, count: 1 } });
    render(<StatusBar />);
    expect(screen.getByText(/^autosaved \d\d[:.]\d\d/)).toBeInTheDocument();
  });

  it("UX10-D: a command's status line fades; an error status does not", () => {
    render(<StatusBar />);
    act(() => useApp.getState().setStatus("2 non-positive points hidden"));
    expect(screen.getByLabelText("Status message")).toHaveTextContent("2 non-positive points hidden");
    act(() => {
      vi.advanceTimersByTime(16_000);
    });
    expect(screen.getByLabelText("Status message")).toHaveTextContent("");
    act(() => useApp.getState().setStatus("load failed", "danger"));
    act(() => {
      vi.advanceTimersByTime(16_000);
    });
    expect(screen.getByLabelText("Status message")).toHaveTextContent("load failed");
  });

  it("the drive note outlasts the fade, and a failure's tooltip carries the whole path", () => {
    render(<StatusBar />);
    act(() => useApp.getState().setStatus(CHECKING_DRIVE));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByLabelText("Status message")).toHaveTextContent(CHECKING_DRIVE);
    const msg = "save failed — read-only file: run.dwk.";
    noteStatusPath(msg, "//server/share/a/very/long/folder/run.dwk");
    act(() => useApp.getState().setStatus(msg, "danger"));
    expect(screen.getByLabelText("Status message")).toHaveAttribute("title", `${msg}\n//server/share/a/very/long/folder/run.dwk`);
  });

  it("the autosave-failing banner keeps precedence — still renders alongside a pending op", () => {
    useAutosaveStatus.setState({ health: { savedAt: null, error: "disk full", count: 0 } });
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText("Export figure…")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("autosave failing");
  });

  it("the autosave-failing banner still renders with no pending ops (unweakened baseline)", () => {
    useAutosaveStatus.setState({ health: { savedAt: null, error: "disk full", count: 0 } });
    render(<StatusBar />);
    expect(screen.getByRole("alert")).toHaveTextContent("autosave failing");
  });

  it("a deliberate pause (another tab holds the slot) is not 'autosave failing'", () => {
    useAutosaveStatus.setState({ health: { savedAt: null, error: null, count: 0, paused: "autosave paused — open in another tab" } });
    render(<StatusBar />);
    expect(screen.getByText("autosave paused — open in another tab")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("⚠ autosave failing")).toBeNull();
  });

  it("a pending restore reads as itself, never as 'autosave failing' while saves succeed (review R8)", () => {
    useAutosaveStatus.setState({ health: { savedAt: Date.now(), error: null, count: 2, restoreError: "Couldn't restore (x) — retrying" } });
    render(<StatusBar />);
    expect(screen.getByRole("button", { name: "⚠ previous session not restored" })).toHaveAttribute("title", "Couldn't restore (x) — retrying");
    expect(screen.queryByText("⚠ autosave failing")).toBeNull();
  });

  it("clicking the label while the restore is still failing retries it now (review F10)", () => {
    retryAutosaveRestoreNow.mockClear();
    useAutosaveStatus.setState({ health: { savedAt: null, error: null, count: 0, restoreError: "Couldn't restore (x) — retrying" } });
    render(<StatusBar />);
    fireEvent.click(screen.getByRole("button", { name: "⚠ previous session not restored" }));
    expect(retryAutosaveRestoreNow).toHaveBeenCalledTimes(1);
  });

  it("after an Append, the label says the previous session is KEPT — never 'not restored'", () => {
    useAutosaveStatus.setState({
      health: { savedAt: Date.now(), error: null, count: 2, restoreError: "appended; kept", restoreKept: true },
    });
    render(<StatusBar />);
    expect(screen.getByRole("button", { name: "⚠ previous session kept — Replace or Discard" })).toBeInTheDocument();
    expect(screen.queryByText(/not restored/)).toBeNull();
  });
});

describe("StatusBar pending-op live region (accessibility gap)", () => {
  // A screen-reader user gets no indication the P3.4 progress feed exists or
  // changes at all without an ARIA live region on the pending-op list itself
  // (only the Cancel button had a label before this). Progress should not
  // interrupt whatever the user is doing — `polite`, not `alert` — so this is
  // deliberately `role="status"`/`aria-live="polite"`, distinct from the
  // `role="alert"` autosave-failure banner covered above. Queried by the
  // `.qzk-pending` class (not `getByRole("status", {name})`) because "status"
  // is a name-from-author role — content alone isn't a reliable accessible
  // name, so the real fix must not depend on one either.
  function pendingRegion(): Element | null {
    return document.querySelector(".qzk-pending");
  }

  // REVIEW ROUND. The live region must already EXIST while idle. A region
  // inserted into the DOM in the same commit as its first text is commonly not
  // announced at all by screen readers — so a conditionally-rendered region
  // loses the first announcement, which for a short operation is the only one.
  // The class-based queries above cannot see this: `.qzk-pending` is still
  // absent while idle (only the class is dropped, not the element), so this
  // asserts on the region itself.
  it("keeps the live region mounted while idle, so the first op is announced", () => {
    render(<StatusBar />);
    const region = screen.getByRole("status", { name: "Background operations" });
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region.textContent).toBe(""); // present, but announcing nothing yet
  });

  // Dialog-basics audit: the status MESSAGE (setStatus, ~330 call sites — the
  // result of most commands) was plain text, so a screen-reader user heard
  // none of it. Same rule as above: the region exists before its text does.
  it("announces the status message through its own polite live region", () => {
    act(() => useApp.setState({ status: "" }));
    render(<StatusBar />);
    const region = screen.getByRole("status", { name: "Status message" });
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("data-live-region");
    act(() => useApp.setState({ status: "loaded 120 rows" }));
    expect(screen.getByRole("status", { name: "Status message" })).toBe(region);
    expect(region).toHaveTextContent("loaded 120 rows");
  });

  it("exposes the pending-op indicator as a polite live region", () => {
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const region = pendingRegion();
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region!.textContent).toContain("Export figure…");
  });

  it("announces the updated label (not just the initial one) as an op's progress changes", () => {
    render(<StatusBar />);
    let id = -1;
    act(() => {
      id = beginOp("Importing 1/19: a.dat…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(pendingRegion()!.textContent).toContain("Importing 1/19");
    act(() => {
      updateOp(id, "Importing 2/19: b.dat…");
    });
    expect(pendingRegion()!.textContent).toContain("Importing 2/19");
    expect(pendingRegion()!.textContent).not.toContain("Importing 1/19");
  });

  it("does not render a status live region when nothing is pending", () => {
    render(<StatusBar />);
    expect(pendingRegion()).toBeNull();
  });
});

describe("StatusBar cancel affordance (P3.4 slice 1)", () => {
  it("renders no Cancel control for an op with no cancel callback", () => {
    render(<StatusBar />);
    act(() => {
      beginOp("Export figure…");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText("Export figure…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel /i })).not.toBeInTheDocument();
  });

  it("shows a job-queue run's live percent and message, then its Cancel once the job exists", () => {
    const cancel = vi.fn();
    render(<StatusBar />);
    let job!: ReturnType<typeof trackJob>;
    act(() => {
      job = trackJob("Fit model scan");
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByRole("status", { name: "Background operations" })).toHaveTextContent("Fit model scan");
    expect(screen.queryByRole("button", { name: /^Cancel/ })).toBeNull();
    act(() => {
      job.cancellable(cancel);
      job.progress(0.3, "Scanning 2/7: Gaussian");
    });
    expect(screen.getByRole("status", { name: "Background operations" })).toHaveTextContent(
      "Fit model scan 30% · Scanning 2/7: Gaussian",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel Fit model scan 30% · Scanning 2/7: Gaussian" }));
    expect(cancel).toHaveBeenCalledOnce();
    act(() => job.end());
    expect(screen.getByRole("status", { name: "Background operations" })).toBeEmptyDOMElement();
  });

  it("renders a Cancel control for an op that carries one, named after that op, and clicking it calls cancel", () => {
    const cancel = vi.fn();
    render(<StatusBar />);
    act(() => {
      beginOp("Importing scan.dat…", cancel);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const btn = screen.getByRole("button", { name: "Cancel Importing scan.dat…" });
    fireEvent.click(btn);
    expect(cancel).toHaveBeenCalledOnce();
  });

  // F6 (2026-09-13 adversarial review of d6e67fb7): this used to assert only
  // the FIRST op's Cancel rendered — an export (or a second import batch)
  // started while another op was already running had NO way to cancel it
  // from the UI at all. Sabotage: filter back down to `visibleOps[0]` in
  // StatusBar.tsx and this fails (length 1, cancelB unreachable).
  //
  // F5 (2026-09-13 round-2 review): that fan-out gave every button the
  // IDENTICAL name ("Cancel"), so a screen-reader user heard "Cancel
  // button, Cancel button" with no way to tell them apart — this now
  // asserts the two controls have DISTINCT accessible names, not just that
  // there are two of them. Sabotage: revert StatusBar.tsx's aria-label back
  // to the bare `"Cancel"` literal and this fails (both buttons collapse to
  // the same accessible name, `getByRole` with a specific name throws
  // "unable to find" instead of matching exactly one).
  it("shows a Cancel control for EVERY visible op that carries one, not only the oldest, each with a distinct accessible name", () => {
    const cancelA = vi.fn();
    const cancelB = vi.fn();
    render(<StatusBar />);
    act(() => {
      beginOp("Importing a.dat…", cancelA);
      beginOp("Importing b.dat…", cancelB);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const btns = screen.getAllByRole("button", { name: /^Cancel /i });
    expect(btns).toHaveLength(2);
    const names = btns.map((b) => b.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(2); // distinct, not two identical "Cancel"s
    const btnA = screen.getByRole("button", { name: "Cancel Importing a.dat…" });
    const btnB = screen.getByRole("button", { name: "Cancel Importing b.dat…" });
    fireEvent.click(btnA);
    expect(cancelA).toHaveBeenCalledOnce();
    expect(cancelB).not.toHaveBeenCalled();
    fireEvent.click(btnB);
    expect(cancelB).toHaveBeenCalledOnce();
  });

  it("does not render a Cancel control for a visible op with no cancel callback, even alongside one that has one", () => {
    const cancel = vi.fn();
    render(<StatusBar />);
    act(() => {
      beginOp("Rendering a preview…"); // no cancel
      beginOp("Importing b.dat…", cancel);
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getAllByRole("button", { name: /^Cancel /i })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Cancel Importing b.dat…" })).toBeInTheDocument();
  });
});

// PRIMARY_SOFTWARE_AUDIT_PLAN P3.4 (safe cancel for long export operations):
// end-to-end DOM coverage — a REAL "Export figure…" invocation (not a
// synthetic beginOp() call like the generic tests above) renders its Cancel
// control in StatusBar, and clicking it actually aborts the in-flight
// request. The mechanism itself (label, cancel-detection, no-download-on-
// cancel) is unit-tested in lib/exportActive.test.ts and
// lib/exportFigureCommand.test.ts; this is the "does it actually reach the
// screen" check.
describe("StatusBar × export cancel (P3.4 safe-cancel-for-export)", () => {
  beforeEach(() => {
    // Real timers for this block: the age-gate poll (PENDING_OP_POLL_MS)
    // needs to actually elapse, and the op is registered after several real
    // microtask awaits (askParams, exportActive's resolveDataset) rather
    // than synchronously — fake timers would need pumping through every one
    // of those for no real benefit. The file-level afterEach's
    // vi.useRealTimers() already restores this after every test either way.
    vi.useRealTimers();
    vi.mocked(exportFigure).mockReset();
    usePendingOps.setState({ ops: [] });
    useApp.setState({
      status: "",
      datasets: [
        {
          id: "d1",
          name: "scan.dat",
          data: { time: [0, 1], values: [[1, 2]], labels: ["A"], units: [""], metadata: {} },
        },
      ],
      activeId: "d1",
      xKey: null,
      yKeys: null,
      y2Keys: null,
      xScale: "linear",
      yScale: "linear",
      xFmt: { mode: "auto", digits: 2 },
      yFmt: { mode: "auto", digits: 2 },
      y2Fmt: null,
      xStep: null,
      yStep: null,
      seriesStyles: {},
      seriesLabels: {},
      seriesOrder: null,
      hiddenChannels: [],
      xLim: null,
      yLim: null,
      showGrid: true,
      showAxisBox: false,
      plotTitle: "",
      xAxisLabel: "",
      yAxisLabel: "",
    });
  });

  it("shows the export op with a Cancel control, and clicking it aborts the request", async () => {
    let capturedSignal: AbortSignal | undefined;
    let rejectExport!: (e: unknown) => void;
    vi.mocked(exportFigure).mockImplementation((_body, signal) => {
      capturedSignal = signal;
      return new Promise((_r, rj) => (rejectExport = rj));
    });

    render(<StatusBar />);
    const p = runExportFigureCommand(useApp.getState);

    // Real timers here (unlike the beginOp()-driven tests above): the age
    // gate is wall-clock, and this op is registered through several real
    // awaits (askParams, exportActive's resolveDataset) rather than
    // synchronously, so fake timers would need to be pumped through every
    // microtask in between for no real benefit.
    const cancelBtn = await screen.findByRole(
      "button",
      { name: "Cancel Exporting scan.dat…" },
      { timeout: 2000 },
    );
    expect(screen.getByText("Exporting scan.dat…")).toBeInTheDocument();
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(cancelBtn);
    expect(capturedSignal?.aborted).toBe(true);

    rejectExport(Object.assign(new Error("aborted"), { name: "AbortError" }));
    await p;

    expect(useApp.getState().status).toBe("export cancelled");
    await vi.waitFor(() => expect(screen.queryByText("Exporting scan.dat…")).not.toBeInTheDocument());
  });
});

describe("StatusBar dot tone on failure (UX-Q)", () => {
  const dot = () => document.querySelector(".qzk-conn .qz-dot");

  it("is green normally, red for a danger status, and green again once the message changes", () => {
    render(<StatusBar />);
    expect(dot()).toHaveClass("qz-ok");
    act(() => useApp.getState().setStatus("imported 0/1 — failed a.csv: bad", "danger"));
    expect(dot()).toHaveClass("qz-danger");
    act(() => useApp.getState().setStatus("imported 1 file"));
    expect(dot()).toHaveClass("qz-ok");
    // A direct write (no setStatus) must not inherit the stale red.
    act(() => useApp.getState().setStatus("boom", "danger"));
    act(() => useApp.setState({ status: "later" }));
    expect(dot()).toHaveClass("qz-ok");
  });

  it("clears when a dataset is added or a workspace is loaded, even if no new status is written", () => {
    render(<StatusBar />);
    act(() => useApp.getState().setStatus("import failed", "danger"));
    expect(dot()).toHaveClass("qz-danger");
    act(() => useApp.getState().addDataset({ id: "ok1", name: "ok1.dat", data: makeDemoDataset() }));
    expect(dot()).toHaveClass("qz-ok");
    act(() => useApp.getState().setStatus("export failed", "danger"));
    expect(dot()).toHaveClass("qz-danger");
    act(() => useApp.getState().loadWorkspace({ datasets: [] } as unknown as Parameters<ReturnType<typeof useApp.getState>["loadWorkspace"]>[0]));
    expect(dot()).toHaveClass("qz-ok");
  });

  it("keeps the warn dot while the backend is disconnected", () => {
    useConnection.setState({ connected: false });
    render(<StatusBar />);
    act(() => useApp.getState().setStatus("x", "danger"));
    expect(dot()).toHaveClass("qz-warn");
  });
});

describe("StatusBar autosave size failure", () => {
  it("says the workspace is too large and what to do, not just 'failing'", () => {
    const error = autosaveErrorText(new Error("The serialized keys and/or value are too large (size=246425900 bytes, max=133169152 bytes)."), 246_425_900);
    useAutosaveStatus.setState({ health: { ...HEALTHY, error } });
    render(<StatusBar />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("autosave failing — workspace too large");
    expect(alert.getAttribute("title")).toContain("save manually with File ▸ Save workspace");
  });

  it("keeps the plain label for other failures", () => {
    useAutosaveStatus.setState({ health: { ...HEALTHY, error: "IndexedDB open failed" } });
    render(<StatusBar />);
    expect(screen.getByRole("alert")).toHaveTextContent(/^⚠ autosave failing$/);
  });
});
