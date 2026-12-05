// The Origin Pareto and normal Q-Q specimens' TITLES, through the path a user takes: the REAL importer's
// output (a Python subprocess runs the import route's own body) -> the Library's figure entries -> a
// double-click on the Graph row -> the Statistics stage -> Export. #1357 mapped the Pareto page's plot title
// and right axis title and pass 27 could not reach them; fix27 maps the Q-Q page's plot title (F-200).
// Skips when the specimens (read in place, never copied) are absent.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import FigureRow from "../components/Library/FigureRow";
import StatStage from "../components/Stage/StatStage";
import { exportStatplotFigure } from "../lib/api/figures";
import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { pageOpened } from "../test/pageOpened";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const ROOT = process.env.QZ_ORIGIN_SPECIMENS || join(homedir(), "origin_specimens_w25");
const path = (name: string) => join(ROOT, name, "specimen.opju");
const DUMP = `
import sys
from pathlib import Path
from quantized.routes._payload import DataStructResponse
from quantized.routes.parsers import _import_with_books
payload, _ = _import_with_books(Path(sys.argv[1]), full_books=True)
Path(sys.argv[2]).write_bytes(DataStructResponse(payload).body)
`;
import { confirmExportDialog } from "../components/Stage/statExportDialogTestUtil";

const tmp = mkdtempSync(join(tmpdir(), "fix27-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

interface Wire { books?: Dataset["data"][]; figures?: OriginFigure[] }
const dataset = (id: string, data: Dataset["data"]): Dataset => {
  const nan = (v: number | null) => (v === null ? Number.NaN : v);
  return { id, name: String((data.metadata ?? {}).origin_book ?? id), data: { ...data, time: data.time.map(nan), values: data.values.map((r) => r.map(nan)) } };
};

function importSpecimen(name: string): void {
  const out = join(tmp, `${name}.json`);
  execFileSync("uv", ["run", "python", "-c", DUMP, path(name), out], { cwd: resolve(process.cwd(), ".."), stdio: "pipe", timeout: 120_000 });
  const wire = JSON.parse(readFileSync(out, "utf8")) as Wire;
  const datasets = (wire.books ?? []).map((b, i) => dataset(`d${i + 1}`, b));
  useApp.setState({
    datasets, activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {}, plotTitle: "",
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: buildOriginFigureEntries("specimen", wire.figures ?? [], datasets),
  });
}

async function openByDoubleClick() {
  const entry = useApp.getState().originFigures[0];
  const row = render(<FigureRow entry={entry} treeMode />);
  fireEvent.doubleClick(row.container.querySelector(`[data-lib-row="origin-figure:${entry.id}"]`) as Element);
  row.unmount();
  await pageOpened();
}

const have = existsSync(path("pareto")) && existsSync(path("qq"));

describe.skipIf(!have)("Origin specimen titles, real importer output", () => {
  beforeAll(async () => {
    await loadOriginApplyLibs();
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  }, 60_000);

  it("Pareto: a Library double-click sets the plot title and the right axis title, and Export carries both", async () => {
    importSpecimen("pareto");
    await openByDoubleClick();
    const s = useApp.getState();
    expect(s.statPicks).toMatchObject({ mode: "pareto" });
    expect(s.plotTitle).toBe("A");
    expect(s.statPicks.dist2Extra?.paretoRightTitle).toBe("Cumulative Frequency");
    expect(s.statPicks.dist2Extra?.paretoCutoff).toBeUndefined(); // the 80 % level is not in the file (F-197)
    render(<StatStage />);
    expect(await screen.findByRole("textbox", { name: "right axis title" })).toHaveValue("Cumulative Frequency");
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.title).toBe("A");
    expect(spec.dist3).toMatchObject({ type: "pareto", right_label: "Cumulative Frequency" });
  }, 150_000);

  it("Q-Q: a Library double-click sets the plot title 'Normal Q-Q Plot of B', and Export carries it (F-200)", async () => {
    vi.mocked(exportStatplotFigure).mockClear();
    importSpecimen("qq");
    await openByDoubleClick();
    const s = useApp.getState();
    expect(s.statPicks).toMatchObject({ mode: "qq", dist2Extra: { qq: { orientation: "data", line: "moment", band: { method: "wald", level: 0.95 } } } });
    expect(s.plotTitle).toBe("Normal Q-Q Plot of B");
    document.body.innerHTML = "";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      theoretical_quantiles: [-1, 0, 1], sample_quantiles: [1, 2, 3], slope: 1, intercept: 2, r_squared: 1, dist: "norm", n: 3,
      band: { method: "wald", level: 0.95, lower: [0, 1, 2], upper: [2, 3, 4], axis: "sample" },
    }), { status: 200, headers: { "content-type": "application/json" } })));
    render(<StatStage />);
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).toMatchObject({ kind: "qq", title: "Normal Q-Q Plot of B" });
  }, 150_000);
});
