// The Origin Pareto specimen opened through the path a user takes: the REAL importer's output (a Python
// subprocess runs `routes.parsers._import_with_books`, the import route's own body) -> the Library's figure
// entries -> a double-click on the Graph row -> the Statistics stage. Pass 26 B1: the importer tags the text-X
// curve `xRecorded`, which sent the figure down the recorded-X Library resolution ("unresolved - no matching
// imported book") before the Stat view was chosen; the synthetic curves of originApplyPareto.test.tsx never
// carried that flag. Skips when the specimen (read in place, never copied) is absent.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import FigureRow from "../components/Library/FigureRow";
import StatStage from "../components/Stage/StatStage";
import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import { resolveOriginFigureSources } from "../lib/originSources";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { pageOpened } from "../test/pageOpened";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const ROOT = process.env.QZ_ORIGIN_SPECIMENS || join(homedir(), "origin_specimens_w25");
const SPECIMEN = join(ROOT, "pareto", "specimen.opju");
const DUMP = `
import sys
from pathlib import Path
from quantized.routes._payload import DataStructResponse
from quantized.routes.parsers import _import_with_books
payload, _ = _import_with_books(Path(sys.argv[1]), full_books=True)
Path(sys.argv[2]).write_bytes(DataStructResponse(payload).body)
`;

const tmp = mkdtempSync(join(tmpdir(), "fix26-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

interface Wire { books?: Dataset["data"][]; figures?: OriginFigure[] }
const dataset = (id: string, data: Dataset["data"]): Dataset => {
  const nan = (v: number | null) => (v === null ? Number.NaN : v);
  return {
    id, name: String((data.metadata ?? {}).origin_book ?? id),
    data: { ...data, time: data.time.map(nan), values: data.values.map((r) => r.map(nan)) },
  };
};

describe.skipIf(!existsSync(SPECIMEN))("Origin Pareto specimen, real importer output", () => {
  beforeAll(async () => {
    await loadOriginApplyLibs();
    const out = join(tmp, "payload.json");
    execFileSync("uv", ["run", "python", "-c", DUMP, SPECIMEN, out], { cwd: resolve(process.cwd(), ".."), stdio: "pipe", timeout: 120_000 });
    const wire = JSON.parse(readFileSync(out, "utf8")) as Wire;
    const books = wire.books ?? [];
    const datasets = books.map((b, i) => dataset(`d${i + 1}`, b));
    const entries = buildOriginFigureEntries("specimen", wire.figures ?? [], datasets);
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    useApp.setState({
      datasets, activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {},
      xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
      originFigures: entries,
    });
  }, 150_000);

  it("the importer tags the text-X curve as recorded (the shape the synthetic tests lacked)", () => {
    const fig = useApp.getState().originFigures[0].figure;
    expect(fig.curves?.[0]).toMatchObject({ plotType: "pareto", xRecorded: true });
  });

  it("the Graph row resolves, and a double-click opens the Pareto mode on the specimen's bars", async () => {
    const s = useApp.getState();
    const entry = s.originFigures[0];
    expect(entry.datasetId).not.toBeNull();
    expect(resolveOriginFigureSources(entry, s.originFigures, s.datasets).unresolved).toEqual([]);
    const row = render(<FigureRow entry={entry} treeMode />);
    expect(row.container.querySelector(".unresolved")).toBeNull();
    fireEvent.doubleClick(row.container.querySelector(`[data-lib-row="origin-figure:${entry.id}"]`) as Element);
    await pageOpened();
    const after = useApp.getState();
    expect(after.statMode).toBe(true);
    expect(after.statPicks).toMatchObject({ mode: "pareto", paretoSum: true });
    row.unmount();
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "category" })).toBeInTheDocument());
    expect(screen.queryByTestId("stat-stage-error")).toBeNull();
  });
});
