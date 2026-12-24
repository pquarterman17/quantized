import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct, ImportFilterWire, ImportPreviewResponse, ImportSettingsWire } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useWizardHandoff } from "../../../lib/importFailureToast";
import { HttpError } from "../../../lib/api/http";
import ParamDialog from "../../overlays/ParamDialog";
import ImportWizardPanel from "./ImportWizardPanel";

const {
  importGuessMock,
  importPreviewMock,
  importParseMock,
  listImportFiltersMock,
  saveImportFilterMock,
  deleteImportFilterMock,
} = vi.hoisted(() => ({
  importGuessMock: vi.fn(),
  importPreviewMock: vi.fn(),
  importParseMock: vi.fn(),
  listImportFiltersMock: vi.fn(),
  saveImportFilterMock: vi.fn(),
  deleteImportFilterMock: vi.fn(),
}));

// All six moved to lib/api/importFilters.ts (R8 bundle-diet pass) — mock
// them at their real import path.
vi.mock("../../../lib/api/importFilters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/importFilters")>()),
  importGuess: importGuessMock,
  importPreview: importPreviewMock,
  importParse: importParseMock,
  listImportFilters: listImportFiltersMock,
  saveImportFilter: saveImportFilterMock,
  deleteImportFilter: deleteImportFilterMock,
}));

const { confirmMock } = vi.hoisted(() => ({ confirmMock: vi.fn() }));
vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: confirmMock }));

const SETTINGS: ImportSettingsWire = {
  delimiter: "auto",
  header_line: 1,
  units_line: 2,
  label_line: null,
  data_start_line: 3,
  column_names: ["Temp", "Moment"],
  roles: ["x", "y"],
};

const PREVIEW: ImportPreviewResponse = {
  raw_lines: ["# header comment", "Temp,Moment", "(K),(emu)", "300,0.0012"],
  n_lines: 4,
  delimiter: ",",
  header_line: 1,
  units_line: 2,
  label_line: null,
  data_start_line: 3,
  columns: [
    { index: 0, name: "Temp", unit: "K", role: "x" },
    { index: 1, name: "Moment", unit: "emu", role: "y" },
  ],
  rows: [[300, 0.0012]],
  n_data_rows: 1,
  n_preview_rows: 1,
  comments: [],
};

const DS: DataStruct = {
  time: [300],
  values: [[0.0012]],
  labels: ["Moment"],
  units: ["emu"],
  metadata: {},
};

function pickFile(text = "# header comment\nTemp,Moment\n(K),(emu)\n300,0.0012\n") {
  const file = new File([text], "run1.dat");
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  listImportFiltersMock.mockResolvedValue([]);
  importGuessMock.mockResolvedValue(SETTINGS);
  importPreviewMock.mockResolvedValue(PREVIEW);
  useApp.setState({ datasets: [], activeId: null, status: "", recent: [], importWizardOpen: true });
});

describe("ImportWizardPanel", () => {
  it("prompts to pick a file before anything else", () => {
    render(<ImportWizardPanel />);
    expect(screen.getByText(/Pick a delimited text file/)).toBeInTheDocument();
  });

  it("says a binary file is not text instead of previewing garbage (UX-019)", async () => {
    render(<ImportWizardPanel />);
    pickFile("\u0089PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR");
    expect(await screen.findByRole("alert")).toHaveTextContent("does not look like a text file");
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    expect(screen.queryByText(/IHDR/)).not.toBeInTheDocument();
  });

  it("previews a picked file and shows editable column headers", async () => {
    render(<ImportWizardPanel />);
    pickFile();

    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    expect(screen.getByDisplayValue("Moment")).toBeInTheDocument();
    expect(screen.getByDisplayValue("K")).toBeInTheDocument();
    expect(screen.getByText("300")).toBeInTheDocument(); // a resolved data cell
  });

  it("changing a column's role re-previews under the new settings", async () => {
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    importPreviewMock.mockClear();

    fireEvent.change(screen.getByLabelText("column 2 role"), { target: { value: "error" } });
    await waitFor(() =>
      expect(importPreviewMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ roles: ["x", "error"] }),
        30,
      ),
    );
  });

  it("applies a backend error suggestion as both a role and a persisted binding", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [...PREVIEW.columns, { index: 2, name: "dMoment", unit: "emu", role: "y" }],
      suggested_error_bindings: [{ column: 2, target: 1, axis: "y", side: "both" }],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByText(/Use/).parentElement).toHaveTextContent("dMoment"));

    fireEvent.click(screen.getByRole("button", { name: "Apply suggestion" }));
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        roles: ["x", "y", "error"],
        error_bindings: [{ column: 2, target: 1, axis: "y", side: "both" }],
      }),
      30,
    ));
  });

  it("surfaces backend explanations for rejected saved error bindings", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      error_binding_problems: [{
        column: 4,
        target: 1,
        axis: "y",
        side: "both",
        code: "column_out_of_range",
        reason: "Error column 5 no longer exists in this file.",
      }],
    });
    render(<ImportWizardPanel />);
    pickFile();
    expect(await screen.findByRole("alert")).toHaveTextContent("Error column 5 no longer exists");
  });

  it("imports the previewed file into a new library dataset", async () => {
    importParseMock.mockResolvedValue(DS);
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    expect(useApp.getState().datasets[0].name).toBe("run1.dat");
    expect(importParseMock).toHaveBeenCalledWith(expect.any(String), SETTINGS);
  });

  it("sends the chosen decimal separator to preview and import", async () => {
    importParseMock.mockResolvedValue(DS);
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    const select = screen.getByLabelText("Decimal separator");
    expect(select).toHaveValue("auto");

    importPreviewMock.mockResolvedValue({ ...PREVIEW, rows: [[1.5, 0.0012]] });
    fireEvent.change(select, { target: { value: "," } });
    // Wait on the re-previewed table, not on the mock call.
    expect(await screen.findByText("1.5")).toBeInTheDocument();
    expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ decimal: "," }),
      30,
    );

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    expect(importParseMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ decimal: "," }),
    );
  });

  it("a Missing-value code leaves its cells out of the imported sheet and is saved with it", async () => {
    importParseMock.mockResolvedValue({ ...DS, time: [1, 2, 3], values: [[0.5], [-9999], [0.7]] });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Missing-value code"), { target: { value: "-9999.0" } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    const d = useApp.getState().datasets[0];
    expect(d.data.values.map((r) => r[0]).map((v) => (Number.isNaN(v) ? null : v))).toEqual([0.5, null, 0.7]);
    expect(d.columnProps?.[0]?.missing).toEqual([-9999]);
    expect(useApp.getState().status).toMatch(/1 cell missing by the code/);
  });

  it("surfaces a 422 parse error inline", async () => {
    importParseMock.mockRejectedValue(new Error("no y/error columns selected to import"));
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(screen.getByText(/no y\/error columns/)).toBeInTheDocument());
    expect(useApp.getState().datasets).toHaveLength(0);
    // A failed import must leave the wizard open with the error visible, not
    // close it out from under the user.
    expect(useApp.getState().importWizardOpen).toBe(true);
  });

  it("closes the wizard automatically after a successful import", async () => {
    importParseMock.mockResolvedValue(DS);
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    await waitFor(() => expect(useApp.getState().importWizardOpen).toBe(false));
  });

  it("P1-5 DEFECT 1: disables Import and shows a named-column conflict message when two columns are marked x", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Temp", unit: "K", role: "x" },
        { index: 1, name: "Moment", unit: "emu", role: "x" },
      ],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    const importButton = screen.getByRole("button", { name: "Import" });
    expect(importButton).toBeDisabled();
    expect(screen.getAllByText(/only one column can be x/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Temp/).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText(/column \d role/).length).toBeGreaterThan(0);
    // Both offending role selects are marked invalid.
    expect(screen.getByLabelText("column 1 role")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("column 2 role")).toHaveAttribute("aria-invalid", "true");
  });

  it("P1-5 DEFECT 1: re-enables Import once the conflict is resolved back to a single x column", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Temp", unit: "K", role: "x" },
        { index: 1, name: "Moment", unit: "emu", role: "x" },
      ],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();

    importPreviewMock.mockResolvedValue(PREVIEW); // back to a single x column
    fireEvent.change(screen.getByLabelText("column 2 role"), { target: { value: "y" } });

    await waitFor(() => expect(screen.getByRole("button", { name: "Import" })).not.toBeDisabled());
    expect(screen.queryByText(/only one column can be x/)).not.toBeInTheDocument();
  });

  it("blocks a categorical level-cap problem until that column is explicitly accepted", async () => {
    importGuessMock.mockResolvedValue({ ...SETTINGS, roles: ["x", "categorical"] });
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [PREVIEW.columns[0], { ...PREVIEW.columns[1], role: "categorical" }],
      categorical_problems: [
        { type: "categorical_level_cap", index: 1, column: "Sample", level_count: 1200, cap: 1000 },
      ],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByText(/Sample has 1200 distinct values/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    importPreviewMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Import Sample as a large category anyway" }));
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();

    // Review finding #5: accepting must NOT re-post the file.
    // `preview_import` ignores the override, so the response is guaranteed
    // identical — ~0.7-1.25 s wasted on precisely the large files that
    // trigger the cap, and any visible error cleared on the way past.
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(importPreviewMock).not.toHaveBeenCalled();

    // ...and the acceptance reaches the PARSE request, as column indices.
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(importParseMock).toHaveBeenLastCalledWith(
      expect.any(String), expect.objectContaining({ allow_large_categorical: [1] }),
    ));
  });

  it("does not carry an acceptance into a saved filter", async () => {
    // Review finding #2: persisting it made `_import_via_saved_filter` parse
    // every future glob match with the refusal lifted — headless, and with no
    // way to clear it short of hand-editing import_filters.json.
    importGuessMock.mockResolvedValue({ ...SETTINGS, roles: ["x", "categorical"] });
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [PREVIEW.columns[0], { ...PREVIEW.columns[1], role: "categorical" }],
      categorical_problems: [
        { type: "categorical_level_cap", index: 1, column: "Sample", level_count: 1200, cap: 1000 },
      ],
    });
    saveImportFilterMock.mockResolvedValue({ name: "run1", glob: "*.dat", settings: SETTINGS, updated: "t" });
    render(
      <>
        <ImportWizardPanel />
        <ParamDialog />
      </>,
    );
    pickFile();
    await waitFor(() => expect(screen.getByText(/Sample has 1200 distinct values/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Import Sample as a large category anyway" }));

    fireEvent.click(screen.getByRole("button", { name: "Save as filter…" }));
    await waitFor(() => expect(screen.getByText("Save as filter")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveImportFilterMock).toHaveBeenLastCalledWith(
      "run1", "*.dat", expect.objectContaining({ roles: ["x", "categorical"] }),
    ));
    const sent = saveImportFilterMock.mock.calls[0][2] as ImportSettingsWire;
    expect(sent.allow_large_categorical ?? []).toEqual([]);
  });

  it("keeps Import disabled during the debounce after a column is marked categorical", async () => {
    // Review finding #3: `preview` is the server's answer for the settings as
    // they were a debounce plus a round trip ago, so for that whole window
    // Import was enabled and sent a request the backend rejects with a 422 —
    // the exact outcome this guard exists to prevent.
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();

    fireEvent.change(screen.getByLabelText("column 2 role"), { target: { value: "categorical" } });
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("saves the confirmed settings as a named filter via the param dialog", async () => {
    const saved: ImportFilterWire = { name: "run1", glob: "*.dat", settings: SETTINGS, updated: "t" };
    saveImportFilterMock.mockResolvedValue(saved);
    render(
      <>
        <ImportWizardPanel />
        <ParamDialog />
      </>,
    );
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Save as filter…" }));
    await waitFor(() => expect(screen.getByText("Save as filter")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(saveImportFilterMock).toHaveBeenCalledWith("run1", "*.dat", SETTINGS),
    );
  });

  it("Cancel closes the wizard, leaving zero state behind on reopen (P1.6 item 5)", async () => {
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(useApp.getState().importWizardOpen).toBe(false);

    // Reopen: ImportWizardPanel only mounts while importWizardOpen (AppOverlays.tsx),
    // so a fresh render starts from nothing — no leftover file/preview.
    useApp.setState({ importWizardOpen: true });
    render(<ImportWizardPanel />);
    expect(screen.getByText(/Pick a delimited text file/)).toBeInTheDocument();
  });

  it("shows the retained preamble as searchable metadata, not silently dropped (P1.6 item 3)", async () => {
    importPreviewMock.mockResolvedValue({ ...PREVIEW, comments: ["# Sample: NbAu bilayer"] });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    expect(screen.getByText(/Sample: NbAu bilayer/)).toBeInTheDocument();
  });

  it("changing the delimiter re-reads the column names and roles (worksheet audit #2)", async () => {
    // The guessed names/roles were split under the OLD delimiter; sent back
    // as overrides they pinned "Col1" onto a file now split into 3 columns.
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    importPreviewMock.mockClear();
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Time", unit: "s", role: "x" },
        { index: 1, name: "Voltage", unit: "V", role: "y" },
      ],
    });
    fireEvent.change(screen.getByLabelText(/Delimiter/), { target: { value: "semicolon" } });
    await waitFor(() => expect(screen.getByDisplayValue("Voltage")).toBeInTheDocument());
    const sent = importPreviewMock.mock.calls.at(-1)![1] as ImportSettingsWire;
    expect(sent.delimiter).toBe("semicolon");
    expect(sent.column_names).toBeNull();
    expect(sent.roles).toBeNull();
  });

  it("choosing the Header line by hand re-reads the column names from that row", async () => {
    // Origin-replacement follow-up 6: the guessed `column_names` outrank
    // `header_line`, so assigning the Long Name row by hand changed nothing.
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    importPreviewMock.mockClear();
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      header_line: 0,
      columns: [
        { index: 0, name: "Field", unit: "K", role: "x" },
        { index: 1, name: "Kerr", unit: "emu", role: "y" },
      ],
    });
    // The line fields are 1-based like the raw-lines gutter: line 1 is index 0.
    fireEvent.change(screen.getByLabelText(/Header line/), { target: { value: "1" } });
    fireEvent.blur(screen.getByLabelText(/Header line/)); // commits on blur (one write per edit)
    await waitFor(() => expect(screen.getByDisplayValue("Kerr")).toBeInTheDocument());
    const sent = importPreviewMock.mock.calls.at(-1)![1] as ImportSettingsWire;
    expect(sent.header_line).toBe(0);
    expect(sent.column_names).toBeNull();
    // The fields say which Origin row each one is.
    expect(screen.getByLabelText(/Header line/).closest("label")).toHaveAttribute("title", expect.stringContaining("Long Name"));
    expect(screen.getByLabelText(/Units line/).closest("label")).toHaveAttribute("title", expect.stringContaining("Comments"));
  });

  it("shows an editable label-line field that carries into the preview highlight", async () => {
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    // label_line 0 -- a raw line with no OTHER role in this fixture, so its
    // highlight is attributable ONLY to the label-line edit below.
    importPreviewMock.mockResolvedValue({ ...PREVIEW, label_line: 0 });

    const field = screen.getByLabelText(/Label line/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "1" } }); // 1-based: index 0
    fireEvent.blur(field); // commits on blur (one write per edit)
    expect(field).toHaveValue("1");

    // Wait on the OBSERVABLE state the edit produces (the highlighted label
    // row once the re-preview lands), not on the mock call itself.
    await waitFor(() =>
      expect(screen.getByText("# header comment").closest("div")!.getAttribute("style")).toContain("background"),
    );
  });

  it("shows the error-role editor once a column is marked 'error', with the auto-suggestion pre-filled (P1.6 item 2)", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Temp", unit: "K", role: "x" },
        { index: 1, name: "Moment", unit: "emu", role: "y" },
        { index: 2, name: "dMoment", unit: "emu", role: "error" },
      ],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());

    // The error-role row seeds via an effect one tick after columns land —
    // wait on its OWN presence (state), not a mock call.
    await waitFor(() => expect(screen.getByLabelText("dMoment error target")).toBeInTheDocument());
    expect(screen.getByLabelText("dMoment error target")).toHaveValue("0"); // "dMoment" -> "Moment", channel 0
    expect(screen.getByText("(suggested)")).toBeInTheDocument();
  });

  it("persists an edited error pairing in raw-column form for filters and parsing", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Temp", unit: "K", role: "x" },
        { index: 1, name: "Moment", unit: "emu", role: "y" },
        { index: 2, name: "dMoment", unit: "emu", role: "error" },
      ],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByLabelText("dMoment error target")).toBeInTheDocument());
    importPreviewMock.mockClear();

    fireEvent.change(screen.getByLabelText("dMoment error target"), { target: { value: "-1" } });
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        error_bindings: [{ column: 2, target: -1, axis: "x", side: "both" }],
      }),
      30,
    ));

    importPreviewMock.mockClear();
    fireEvent.change(screen.getByLabelText("dMoment error target"), { target: { value: "unassigned" } });
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ error_bindings: [] }),
      30,
    ));
    importPreviewMock.mockClear();
    fireEvent.change(screen.getByLabelText("dMoment error target"), { target: { value: "0" } });
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        error_bindings: [{ column: 2, target: 1, axis: "y", side: "both" }],
      }),
      30,
    ));
  });

  it("persists a pre-filled suggestion and only labels genuine suggestions", async () => {
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      columns: [
        { index: 0, name: "Temp", unit: "K", role: "x" },
        { index: 1, name: "Moment", unit: "emu", role: "y" },
        { index: 2, name: "dMoment", unit: "emu", role: "error" },
      ],
      suggested_error_bindings: [{ column: 2, target: 1, axis: "y", side: "both" }],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByText("(suggested)")).toBeInTheDocument());
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        error_bindings: [{ column: 2, target: 1, axis: "y", side: "both" }],
      }),
      30,
    ));

    fireEvent.change(screen.getByLabelText("dMoment error side"), { target: { value: "+" } });
    expect(screen.queryByText("(suggested)")).not.toBeInTheDocument();
  });

  it("removes a rejected binding from settings so it can be saved cleanly", async () => {
    const rejected = { column: 8, target: 1, axis: "y" as const, side: "both" as const };
    importGuessMock.mockResolvedValue({ ...SETTINGS, error_bindings: [rejected] });
    importPreviewMock.mockResolvedValue({
      ...PREVIEW,
      error_binding_problems: [{ ...rejected, code: "column_out_of_range", reason: "Column 9 is gone." }],
    });
    render(<ImportWizardPanel />);
    pickFile();
    await screen.findByText("Column 9 is gone.");
    importPreviewMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Remove invalid setting" }));
    await waitFor(() => expect(importPreviewMock).toHaveBeenLastCalledWith(
      expect.any(String), expect.objectContaining({ error_bindings: [] }), 30,
    ));
  });

  it("lists saved filters and applies one to re-preview", async () => {
    const filt: ImportFilterWire = { name: "Messy", glob: "*.dat", settings: SETTINGS, updated: "t" };
    listImportFiltersMock.mockResolvedValue([filt]);
    render(<ImportWizardPanel />);
    await waitFor(() => expect(screen.getByText("1 saved")).toBeInTheDocument());
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    importPreviewMock.mockClear();

    fireEvent.change(screen.getByLabelText("Apply saved filter"), { target: { value: "Messy" } });
    await waitFor(() =>
      expect(importPreviewMock).toHaveBeenCalledWith(expect.any(String), SETTINGS, 30),
    );
  });
});

describe("ImportWizardPanel — hand-off from a failed import (UX-C)", () => {
  it("opens already previewing the file the failed import handed over", async () => {
    render(<ImportWizardPanel />);
    act(() => useWizardHandoff.setState({ file: new File(["Temp,Moment\n300,0.0012\n"], "garbage.dat") }));
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    expect(screen.getByText("garbage.dat")).toBeInTheDocument();
    expect(useWizardHandoff.getState().file).toBeNull(); // consumed, so a re-open does not replay it
  });

  it("asks before replacing a wizard that already has a file open, and keeps it on decline", async () => {
    confirmMock.mockResolvedValue(false);
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByText("run1.dat")).toBeInTheDocument());
    act(() => useWizardHandoff.setState({ file: new File(["x,y\n1,2\n"], "other.dat") }));
    await waitFor(() => expect(useWizardHandoff.getState().file).toBeNull()); // taken up (state), then asked
    await act(async () => {});
    expect(confirmMock).toHaveBeenCalled();
    expect(screen.getByText("run1.dat")).toBeInTheDocument();
    expect(screen.queryByText("other.dat")).toBeNull();
  });
});

describe("ImportWizardPanel — a failed preview still shows the file (UX audit 8 #7)", () => {
  const EU = "T;R\n2,000;3,500\n4,000;5,500\n";
  const AMBIGUOUS =
    "Column 'T' in eu.csv writes numbers like '2,000', where the comma could be a decimal or a thousands " +
    "separator ('1,500' is 1.5 or 1500); pick the decimal separator (Point or Comma) in the Import Wizard.";

  it("renders the raw lines from the file text, numbered from 1, with the delimiter highlighted, when the preview 422s", async () => {
    importGuessMock.mockResolvedValue({ ...SETTINGS, header_line: 0, units_line: null, data_start_line: 1, column_names: ["T", "R"] });
    importPreviewMock.mockRejectedValue(new HttpError(422, AMBIGUOUS));
    render(<ImportWizardPanel />);
    pickFile(EU);
    await waitFor(() => expect(screen.getByText(/pick the decimal separator/)).toBeInTheDocument());
    const rows = [...document.querySelectorAll<HTMLElement>("[data-raw-line]")];
    expect(rows.map((r) => r.lastElementChild?.textContent)).toEqual(["T;R", "2,000;3,500", "4,000;5,500"]);
    expect(rows.map((r) => r.firstElementChild?.textContent)).toEqual(["1", "2", "3"]);
    // The guessed delimiter is the ';' (its commas are decimals), one per row.
    for (const r of rows) expect([...r.querySelectorAll("[data-delim]")].map((d) => d.textContent)).toEqual([";"]);
    expect(rows[0]).toHaveAttribute("title", "header line");
    // The error no longer sends the user to the wizard they are in.
    expect(screen.queryByText(/in the Import Wizard/)).toBeNull();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    // The line fields share the gutter's base: header on line 1, data from line 2.
    expect(screen.getByLabelText(/Header line/)).toHaveValue("1");
    expect(screen.getByLabelText(/Data start line/)).toHaveValue("2");
  });
});

describe("ImportWizardPanel — 1-based line fields keep the draft as typed", () => {
  it("clearing Data start line and typing 5 reads 5 (line 5, index 4), not 15", async () => {
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    const field = screen.getByLabelText(/Data start line/) as HTMLInputElement;
    expect(field).toHaveValue("4"); // data_start_line 3
    importPreviewMock.mockClear();
    fireEvent.change(field, { target: { value: "" } });
    expect(field).toHaveValue(""); // no snap back to "1"
    fireEvent.change(field, { target: { value: "5" } });
    expect(field).toHaveValue("5");
    fireEvent.blur(field); // commits on blur
    await waitFor(() =>
      expect(importPreviewMock).toHaveBeenLastCalledWith(
        expect.any(String),
        expect.objectContaining({ data_start_line: 4 }),
        30,
      ),
    );
    // Blank on blur reverts to the committed line.
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(field).toHaveValue("5");
  });

  it("0 is no line: it commits nothing (it used to clamp to line 1)", async () => {
    render(<ImportWizardPanel />);
    pickFile();
    await waitFor(() => expect(screen.getByDisplayValue("Temp")).toBeInTheDocument());
    importPreviewMock.mockClear();
    fireEvent.change(screen.getByLabelText(/Units line/), { target: { value: "0" } });
    fireEvent.blur(screen.getByLabelText(/Units line/)); // out of range: reverts, writes nothing
    fireEvent.change(screen.getByLabelText(/Units line/), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText(/Units line/));
    await waitFor(() =>
      expect(importPreviewMock).toHaveBeenLastCalledWith(
        expect.any(String),
        expect.objectContaining({ units_line: null }),
        30,
      ),
    );
    expect(importPreviewMock.mock.calls.every((c) => (c[1] as ImportSettingsWire).units_line !== 0)).toBe(true);
  });
});
