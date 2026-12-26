// The F1.4 close gate's branches (PR #106 review): a never-saved DEFAULT
// window closes plainly, a SAVED figure with drifted state gets the discard
// gate, and (figures audit #15) so does a never-saved window the user styled.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../../lib/figureDocument";
import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { cancelPublicationPreview, closeFigureWindow } from "./figureLifecycleUi";
import { useConfirm } from "../../store/confirmDialog";

const askConfirm = vi.fn();
vi.mock("../overlays/ConfirmDialog", () => ({
  askConfirm: (...args: unknown[]) => askConfirm(...args) as Promise<boolean>,
}));

function secondPlotWindowId(): string {
  const state = useApp.getState();
  const id = state.createWindow(null); // a default, unstyled window (a typed title would count as an edit)
  return id;
}

beforeEach(() => {
  askConfirm.mockReset();
  useApp.setState({ editableFigures: [] });
});

describe("closeFigureWindow", () => {
  it("closes a never-saved DEFAULT window without any confirm", async () => {
    const id = secondPlotWindowId();
    const before = useApp.getState().plotWindows.length;

    await closeFigureWindow(id);

    expect(askConfirm).not.toHaveBeenCalled();
    expect(useApp.getState().plotWindows).toHaveLength(before - 1);
  });

  it("gates a SAVED figure whose live state drifted, and cancel keeps the window", async () => {
    const id = secondPlotWindowId();
    useApp.getState().saveFigure(id);
    useApp.getState().renameWindow(id, "drifted title");
    const before = useApp.getState().plotWindows.length;

    askConfirm.mockResolvedValueOnce(false);
    await closeFigureWindow(id);
    expect(askConfirm).toHaveBeenCalledOnce();
    expect(useApp.getState().plotWindows).toHaveLength(before);

    askConfirm.mockResolvedValueOnce(true);
    await closeFigureWindow(id);
    expect(useApp.getState().plotWindows).toHaveLength(before - 1);
  });

  // Figures audit #15: a window the user styled but never saved closed with
  // no word, taking titles, error bars and annotations with it.
  it("asks before closing a STYLED never-saved window, and cancel keeps it", async () => {
    const id = useApp.getState().createWindow(null, { ...defaultPlotView(), plotTitle: "Sample A", yScale: "log" });
    const before = useApp.getState().plotWindows.length;

    askConfirm.mockResolvedValueOnce(false);
    await closeFigureWindow(id);
    expect(askConfirm).toHaveBeenCalledOnce();
    expect(String(askConfirm.mock.calls[0][0])).toContain("Close");
    expect(useApp.getState().plotWindows).toHaveLength(before);

    askConfirm.mockResolvedValueOnce(true);
    await closeFigureWindow(id);
    expect(useApp.getState().plotWindows).toHaveLength(before - 1);
  });
});

// Item 1: the discard gate the rest of the app applies to non-undoable edit
// loss (closeFigureWindow above), extended to the Publication Preview draft
// — never history-tracked, so unlike a window close there is no Undo.
describe("cancelPublicationPreview", () => {
  const baselineDoc = () => createFigureDocument({
    id: "figure-w1", name: "Current plot", datasetId: "d1", view: defaultPlotView(),
  });

  beforeEach(() => {
    useApp.setState({ figurePublicationSession: null, figureBuilderOpen: false });
  });

  it("prompts before discarding a dirty draft, and declining keeps the session open", async () => {
    const baseline = baselineDoc();
    useApp.setState({
      figurePublicationSession: { target: "new-editable", windowId: null, baseline, draft: { ...baseline, name: "Edited" } },
      figureBuilderOpen: true,
    });
    askConfirm.mockResolvedValueOnce(false);

    await cancelPublicationPreview();

    expect(askConfirm).toHaveBeenCalledOnce();
    expect(useApp.getState().figurePublicationSession).not.toBeNull();
    expect(useApp.getState().figureBuilderOpen).toBe(true);
  });

  it("clears the session once the user confirms discarding a dirty draft", async () => {
    const baseline = baselineDoc();
    useApp.setState({
      figurePublicationSession: { target: "new-editable", windowId: null, baseline, draft: { ...baseline, name: "Edited" } },
      figureBuilderOpen: true,
    });
    askConfirm.mockResolvedValueOnce(true);

    await cancelPublicationPreview();

    expect(useApp.getState().figurePublicationSession).toBeNull();
    expect(useApp.getState().figureBuilderOpen).toBe(false);
  });

  it("clears an unedited (clean) session with no confirm prompt", async () => {
    const baseline = baselineDoc();
    useApp.setState({
      figurePublicationSession: { target: "new-editable", windowId: null, baseline, draft: baseline },
      figureBuilderOpen: true,
    });

    await cancelPublicationPreview();

    expect(askConfirm).not.toHaveBeenCalled();
    expect(useApp.getState().figurePublicationSession).toBeNull();
  });

  // Figures audit #16: setting a value and setting it back left an empty
  // override group and a reordered key behind, and Cancel asked "Discard?".
  it("clears with no prompt after an edit that changed nothing", async () => {
    const baseline = baselineDoc();
    const { output, ...rest } = baseline;
    const reordered = { output: { ...output }, ...rest, publication: { overrides: { legend: {} }, title: undefined } };
    useApp.setState({
      figurePublicationSession: { target: "new-editable", windowId: null, baseline, draft: reordered as typeof baseline },
      figureBuilderOpen: true,
    });

    await cancelPublicationPreview();

    expect(askConfirm).not.toHaveBeenCalled();
    expect(useApp.getState().figurePublicationSession).toBeNull();
  });
});

// Step 3.6: a draft that can be applied is asked about as Cancel / Discard / Keep.
describe("cancelPublicationPreview with Keep", () => {
  const open = () => {
    const baseline = createFigureDocument({ id: "figure-w1", name: "Current plot", datasetId: "d1", view: defaultPlotView() });
    const apply = vi.fn(() => true);
    useApp.setState({
      figurePublicationSession: { target: "window", windowId: "w1", baseline, draft: { ...baseline, name: "Edited" } },
      figureBuilderOpen: true,
      applyFigurePublicationEdit: apply,
    });
    return apply;
  };

  it.each([
    [null, 0, true],
    ["keep", 1, false],
    ["discard", 0, false],
  ] as const)("%s: applies %i time(s), window stays open: %s", async (choice, applies, stays) => {
    const apply = open();
    const run = cancelPublicationPreview(true);
    await vi.waitFor(() => expect(useConfirm.getState().title).toBe("Keep these changes on the graph?"));
    const dialog = useConfirm.getState();
    if (choice === "discard") dialog.alt!.run();
    else dialog.resolve!(choice === "keep");
    dialog.close();
    await run;
    expect(apply).toHaveBeenCalledTimes(applies);
    expect(useApp.getState().figurePublicationSession !== null).toBe(stays);
  });

  it("a refused Apply keeps the window and its draft", async () => {
    open().mockReturnValue(false);
    const run = cancelPublicationPreview(true);
    await vi.waitFor(() => expect(useConfirm.getState().title).not.toBeNull());
    useConfirm.getState().resolve!(true);
    await run;
    expect(useApp.getState().figurePublicationSession).not.toBeNull();
  });
});
