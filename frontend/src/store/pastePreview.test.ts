// Plan 6.4: a paste above a small size waits for Import; a tiny one goes in.

import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importPreview } from "../lib/api/importFilters";
import { useWizardHandoff } from "../lib/wizardHandoff";
import { useImportSurfaces } from "./importSurfaces";
import { pasteDataRun } from "./pasteDataRun";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({
  ...(await orig<object>()),
  guessImportSettings: vi.fn(async () => ({})),
  parseImportText: vi.fn(async (t: string) => {
    const rows = t.split("\n").slice(1).map((l) => l.split("\t").map(Number));
    return { time: rows.map((r) => r[0]), values: rows.map((r) => [r[1]]), labels: ["R"], units: ["Ohm"], metadata: { x_column_name: "T", x_column_unit: "K" } };
  }),
}));
vi.mock("../lib/api/importFilters", async (orig) => ({ ...(await orig<object>()), importPreview: vi.fn() }));

const table = (n: number) => ["T\tR", ...Array.from({ length: n }, (_, i) => `${i}\t${i * 2}`)].join("\n");
const run = (text: string) => pasteDataRun(text, useApp.setState, useApp.getState);
const ask = () => useImportSurfaces.getState().paste;
const shown = () => waitFor(() => expect(ask()).not.toBeNull());

beforeEach(() => {
  useApp.setState({ datasets: [], status: "", importWizardOpen: false });
  useImportSurfaces.setState({ paste: null });
  useToasts.setState({ toasts: [] });
  vi.mocked(importPreview).mockReset().mockResolvedValue({ delimiter: "\t", header_line: 0, decimal_comma_columns: [] } as never);
});

describe("paste preview", () => {
  it("shows what would be added and adds nothing until Import", async () => {
    const done = run(table(30));
    await shown();
    expect(useApp.getState().datasets).toEqual([]);
    expect(ask()).toMatchObject({ rowCount: 30, delimiter: "tab", decimal: "point", header: "column names from line 1" });
    expect(ask()!.columns).toEqual([{ name: "T", unit: "K" }, { name: "R", unit: "Ohm" }]);
    expect(ask()!.rows).toHaveLength(8);
    ask()!.answer("import");
    await done;
    expect(ask()).toBeNull();
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("Cancel adds nothing and says so", async () => {
    const done = run(table(30));
    await shown();
    ask()!.answer("cancel");
    await done;
    expect(useApp.getState().datasets).toEqual([]);
    expect(useApp.getState().status).toBe("paste cancelled — nothing was added");
  });

  it("a newer paste cancels the one still waiting", async () => {
    const first = run(table(30));
    await shown();
    const older = ask();
    const second = run(table(40));
    await first;
    await waitFor(() => expect(ask()?.rowCount).toBe(40));
    expect(ask()).not.toBe(older);
    ask()!.answer("cancel");
    await second;
    expect(useApp.getState().datasets).toEqual([]);
  });

  it("With options… hands the pasted text to the import sheet and adds nothing", async () => {
    const done = run(table(30));
    await shown();
    ask()!.answer("options");
    await done;
    await waitFor(() => expect(useApp.getState().importWizardOpen).toBe(true));
    expect(await useWizardHandoff.getState().file!.text()).toBe(table(30));
    expect(useApp.getState().datasets).toEqual([]);
  });

  it("still previews when the delimiter cannot be asked", async () => {
    vi.mocked(importPreview).mockRejectedValue(new Error("down"));
    const done = run(table(30));
    await shown();
    expect(ask()!.delimiter).toBe("unknown");
    ask()!.answer("cancel");
    await done;
  });

  it("a tiny paste goes straight in", async () => {
    await run(table(5));
    expect(ask()).toBeNull();
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});
