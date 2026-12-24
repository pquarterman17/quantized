// FIGURE_AUTHORING_WORKFLOW_PLAN F3.2 item 3: deleting an editable figure
// warns by name about any persisted page(s) that reference it, before the
// delete happens — referential integrity at the delete site. The reference
// itself never cascades: `deleteEditableFigure` still just removes the
// document (undo restores it); a page panel that pointed at it resolves to
// "missing" on its next read (lib/pageDocument.ts's resolvePagePanel).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askConfirm } from "../overlays/ConfirmDialog";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../store/exportSavedFigures", () => ({ exportSavedFiguresPdf: vi.fn(async (ids: readonly string[]) => ids.length) }));

import EditableFiguresSection from "./EditableFiguresSection";
import { exportSavedFiguresPdf } from "../../store/exportSavedFigures";
import { useFigurePdfTicks } from "../../store/figurePdfTicks";
import { useToasts } from "../../store/toasts";
import FigurePdfBar from "./FigurePdfBar";
import ArtifactRow from "./ArtifactRows";
import { createFigureDocument, type FigureDocument } from "../../lib/figureDocument";
import type { PageDocument } from "../../lib/pageDocument";
import { createPageDocument } from "../../lib/pageDocumentActions";
import type { Dataset } from "../../lib/types";
import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";

const d1: Dataset = {
  id: "d1",
  name: "loop",
  data: { time: [0], values: [[1]], labels: ["M"], units: [""], metadata: {} },
};

function figure(over: Partial<FigureDocument> = {}): FigureDocument {
  return {
    ...createFigureDocument({
      id: "figure-1",
      name: "MvsH loop",
      datasetId: "d1",
      view: defaultPlotView(),
    }),
    ...over,
  };
}

beforeEach(() => {
  vi.mocked(askConfirm).mockReset();
  useApp.setState({
    datasets: [d1],
    editableFigures: [],
    pages: [],
    plotWindows: [],
    history: [],
    // The Publication Preview row button can open a real session (it isn't
    // stubbed) -- without resetting this, a session left open by one test
    // leaks into the next and disables the button under test.
    figurePublicationSession: null,
    figureBuilderOpen: false,
  });
});

describe("EditableFiguresSection", () => {
  it("renders nothing without editable figures", () => {
    const { container } = render(<EditableFiguresSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the transformation recipe behind a live editable figure", () => {
    const transformed = structuredClone(d1);
    transformed.data.metadata.transform_recipe = { recipe: "Normalize", revision: 3 };
    useApp.setState({ datasets: [transformed], editableFigures: [figure()] });
    render(<EditableFiguresSection />);
    expect(screen.getByText("loop · Normalize r3")).toHaveAttribute(
      "title", "source pipeline: Normalize (revision 3)",
    );
  });

  it("keeps frozen figure provenance visible without a live source dataset", () => {
    const snapshot = structuredClone(d1.data);
    snapshot.metadata.transform_recipe = { recipe: "Smooth", revision: 2 };
    const frozen = createFigureDocument({
      id: "frozen", name: "Frozen", datasetId: null, view: defaultPlotView(),
      data: { mode: "frozen", snapshot },
    });
    useApp.setState({ datasets: [], editableFigures: [frozen] });
    render(<EditableFiguresSection />);
    expect(screen.getByText("unbound · Smooth r2")).toBeInTheDocument();
  });

  it("deletes plainly (no page references) with the plain confirm message", async () => {
    useApp.setState({ editableFigures: [figure()] });
    vi.mocked(askConfirm).mockResolvedValue(true);
    render(<EditableFiguresSection />);
    fireEvent.click(screen.getByTitle("delete editable figure (undo available)"));
    await Promise.resolve();
    expect(vi.mocked(askConfirm).mock.calls[0][1]).toBe(
      "The saved figure will be removed. You can restore it with Undo.",
    );
    expect(useApp.getState().editableFigures).toHaveLength(0);
  });

  it("names the referencing page and panel label in the confirm message before deleting", async () => {
    useApp.setState({
      editableFigures: [figure()],
      pages: [
        createPageDocument({
          id: "page-1",
          name: "Results page",
          rows: 1,
          cols: 2,
          panels: [
            { figureId: "figure-1", label: null, title: null },
            { figureId: null, label: null, title: null },
          ],
        }),
      ] as PageDocument[],
    });
    vi.mocked(askConfirm).mockResolvedValue(true);
    render(<EditableFiguresSection />);
    fireEvent.click(screen.getByTitle("delete editable figure (undo available)"));
    await Promise.resolve();
    const message = vi.mocked(askConfirm).mock.calls[0][1] as string;
    expect(message).toContain("Results page");
    expect(message).toContain("(a)");
    expect(message).toContain("missing");
  });

  it("still deletes the figure on confirm even when a page references it — no cascade, no block", async () => {
    useApp.setState({
      editableFigures: [figure()],
      pages: [
        createPageDocument({
          id: "page-1",
          name: "Results page",
          panels: [{ figureId: "figure-1", label: null, title: null }],
        }),
      ] as PageDocument[],
    });
    vi.mocked(askConfirm).mockResolvedValue(true);
    render(<EditableFiguresSection />);
    fireEvent.click(screen.getByTitle("delete editable figure (undo available)"));
    await Promise.resolve();
    expect(useApp.getState().editableFigures).toHaveLength(0);
    // The page document itself is untouched -- the reference simply dangles
    // and resolves through resolvePagePanel to "missing" on its next read.
    expect(useApp.getState().pages[0].panels[0].figureId).toBe("figure-1");
  });

  it("does not delete when the user cancels the confirm", async () => {
    useApp.setState({ editableFigures: [figure()] });
    vi.mocked(askConfirm).mockResolvedValue(false);
    render(<EditableFiguresSection />);
    fireEvent.click(screen.getByTitle("delete editable figure (undo available)"));
    await Promise.resolve();
    expect(useApp.getState().editableFigures).toHaveLength(1);
  });

  describe("Publication Preview row button", () => {
    it("opens the figure directly in Publication Preview via the library target", () => {
      useApp.setState({ editableFigures: [figure()] });
      render(<EditableFiguresSection />);
      fireEvent.click(screen.getByTitle('open "MvsH loop" in Publication Preview; Apply updates it in place'));
      const s = useApp.getState();
      expect(s.figurePublicationSession?.target).toBe("library");
      expect(s.figurePublicationSession?.draft.id).toBe("figure-1");
      expect(s.figureBuilderOpen).toBe(true);
    });

    it("is disabled with a source-unavailable tooltip when the bound dataset is gone", () => {
      useApp.setState({ datasets: [], editableFigures: [figure()] });
      render(<EditableFiguresSection />);
      const button = screen.getByTitle("source dataset is unavailable");
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(useApp.getState().figurePublicationSession).toBeNull();
    });

    it("is disabled with the session-busy tooltip while a Publication Preview session is already open", () => {
      useApp.setState({
        editableFigures: [figure()],
        figurePublicationSession: {
          target: "new-editable",
          windowId: null,
          baseline: figure({ id: "other" }),
          draft: figure({ id: "other" }),
        },
      });
      render(<EditableFiguresSection />);
      const button = screen.getByTitle("finish or cancel the current Publication Preview before opening another");
      expect(button).toBeDisabled();
    });
  });
});

describe("EditableFiguresSection multi-page PDF export (N10)", () => {
  beforeEach(() => useFigurePdfTicks.getState().clear());

  const three = () => [figure({ id: "a", name: "A" }), figure({ id: "b", name: "B" }), figure({ id: "c", name: "C" })];

  it("offers no export until a figure is ticked", () => {
    useApp.setState({ editableFigures: three() });
    render(<EditableFiguresSection />);
    expect(screen.queryByRole("button", { name: /export .* pdf/i })).toBeNull();
  });

  it("exports the ticked figures as one PDF, pages in tick order", async () => {
    useApp.setState({ editableFigures: three() });
    render(<><EditableFiguresSection /><FigurePdfBar /></>);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure C for PDF export" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure A for PDF export" }));
    const button = screen.getByRole("button", { name: "Export 2 figures as one PDF" });
    expect(screen.getByTitle("PDF page 1")).toBeInTheDocument();
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled()); // the export settled
    expect(vi.mocked(exportSavedFiguresPdf)).toHaveBeenCalledWith(["c", "a"], expect.any(String));
  });

  it("leaves one notice for the one saved PDF", async () => {
    useToasts.setState({ toasts: [] });
    vi.mocked(exportSavedFiguresPdf).mockImplementationOnce(async (ids) => {
      useToasts.getState().push("Downloaded figures.pdf", "ok", { replaces: "file-saved" }); // what saveBlob says
      return ids.length;
    });
    useApp.setState({ editableFigures: three() });
    render(<><EditableFiguresSection /><FigurePdfBar /></>);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure A for PDF export" }));
    const button = screen.getByRole("button", { name: "Export 1 figure as one PDF" });
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["exported 1 figure as one PDF"]);
  });

  it("unticking removes a figure from the export", async () => {
    useApp.setState({ editableFigures: three() });
    render(<><EditableFiguresSection /><FigurePdfBar /></>);
    for (const n of ["A", "B", "C"]) fireEvent.click(screen.getByRole("checkbox", { name: `Select figure ${n} for PDF export` }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure B for PDF export" }));
    const button = screen.getByRole("button", { name: "Export 2 figures as one PDF" });
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(vi.mocked(exportSavedFiguresPdf)).toHaveBeenCalledWith(["a", "c"], expect.any(String));
  });

  it("the Library TREE rows carry the same tick, sharing one ordered list with the Export bar", async () => {
    const docs = three();
    useApp.setState({ editableFigures: docs });
    const node = (id: string, name: string) => ({ kind: "editable-figure", key: `fig:${id}`, entityId: id, name, entity: docs.find((d) => d.id === id) }) as never;
    render(<><ArtifactRow node={node("b", "B")} depth={1} /><ArtifactRow node={node("a", "A")} depth={1} /><FigurePdfBar /></>);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure B for PDF export" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select figure A for PDF export" }));
    const button = screen.getByRole("button", { name: "Export 2 figures as one PDF" });
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(vi.mocked(exportSavedFiguresPdf)).toHaveBeenCalledWith(["b", "a"], expect.any(String));
  });
});
