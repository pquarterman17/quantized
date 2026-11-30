// A fit()/fitval() call is read statically: one in an `if` branch the data never takes is still a call the exported
// script would write, so a sheet with no saved fit refuses it on EVERY entry point, with the same words (#1308).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../../lib/formulaRefs"; // the lazy formula extension
import { constantArgumentRefusal, evaluateFormula } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));

const book = (fitSpec?: Dataset["fitSpec"]): Dataset => ({
  id: "in",
  name: "z.csv",
  data: { time: [1, 2, 3], values: [[5], [6], [7]], labels: ["R"], units: ["Ω"], metadata: { xUnit: "Hz" } },
  ...(fitSpec ? { fitSpec } : {}),
});
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "in")!;

const NONE = 'this dataset has no saved fit';
const UNTAKEN = ['if(1, 10, fitval("Gaussian", x))', 'if(0, fit("Gaussian", "p0"), 1)', 'if(1, 10, fit("Gaussian").p1)'];

beforeEach(() => {
  useApp.setState({ datasets: [book()], folders: [], activeId: "in", selectedIds: ["in"], history: [], future: [], macroRecording: true, macroSteps: [], status: "" });
});

describe("a fit reference in a branch the data never takes", () => {
  it("is refused by the one predicate, naming the fit, for every call form", () => {
    for (const e of UNTAKEN) {
      expect(constantArgumentRefusal(ds(), st().datasets, e), e).toContain(NONE);
      expect(evaluateFormula(ds(), st().datasets, e)).toMatchObject({ argument: true });
    }
  });

  it("is not refused when the sheet's saved fit is the one named (the branch is still not taken)", () => {
    const fitted = book({ model: "Gaussian", params: [2, 0, 0.5], yKey: 0, exitFlag: 1 });
    expect(evaluateFormula(fitted, [fitted], UNTAKEN[0])).toEqual({ values: [10, 10, 10] });
    expect(constantArgumentRefusal(fitted, [fitted], UNTAKEN[0])).toBeNull();
  });

  it("is refused through Set Column Values' dialog (overwrite): Apply disabled, the reason shown, nothing written", async () => {
    const user = userEvent.setup();
    render(<SetColumnValuesDialog ds={ds()} target={{ kind: "column", col: 0 }} xName="f" onClose={() => undefined} />);
    await screen.findByRole("dialog");
    await user.click(screen.getByLabelText(/=$/));
    await user.paste(UNTAKEN[0]);
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent(NONE));
    expect(screen.getByRole("button", { name: /^(Apply|Set values)/ })).toBeDisabled();
    expect(ds().data.values.map((r) => r[0])).toEqual([5, 6, 7]);
  });

  it("is refused by the formula bar with the same reason, and adds no column", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="in" />);
    await user.type(screen.getByRole("textbox", { name: "New column name" }), "z");
    await user.type(screen.getByRole("textbox", { name: "Formula" }), UNTAKEN[0]);
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(document.body).toHaveTextContent(NONE));
    expect(ds().formulas ?? []).toHaveLength(0);
  });
});
