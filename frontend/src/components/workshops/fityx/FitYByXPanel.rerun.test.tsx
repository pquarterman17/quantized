// Pass 19: the saved result's "Edit / rerun…" must reopen Fit Y by X once its tool window is CLOSED
// (the tool unmounted, the store's `open` false), on the recorded columns, text-column picks included.
// Driven through the real result panel button and the real tool window, not the store alone.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sanitizeAnalysisResults } from "../../../lib/analysisResult";
import { useFitYByXStore } from "../../../store/fitYByX";
import { useApp } from "../../../store/useApp";
import AnalysisResultPanel from "../analysisresults/AnalysisResultPanel";
import { TEXT_GROUP_DS } from "../textGroupFixture";
import FitYByXPanel from "./FitYByXPanel";

const { anovaMock, recommendMock } = vi.hoisted(() => ({ anovaMock: vi.fn(), recommendMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsAnova: anovaMock,
  statsLevene: vi.fn().mockResolvedValue({ W: 0.1, p: 0.8, center: "median", n_groups: 2, method: "Brown-Forsythe" }),
  statsTukey: vi.fn().mockResolvedValue({ pairs: [], n_groups: 2, alpha: 0.05 }),
  statsRecommend: recommendMock,
}));

// What AppOverlayPanels does: the tool is mounted exactly while the store says it is open.
function Host() {
  const open = useFitYByXStore((s) => s.open);
  return <>{open && <FitYByXPanel />}<AnalysisResultPanel /></>;
}
const pick = (name: string, label: string) => {
  const select = screen.getByRole("combobox", { name });
  const option = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === label);
  fireEvent.change(select, { target: { value: option!.getAttribute("value") } });
};
const shown = (name: string) => {
  const select = screen.getByRole("combobox", { name }) as HTMLSelectElement;
  return select.selectedOptions[0]?.textContent;
};

beforeEach(() => {
  vi.clearAllMocks();
  anovaMock.mockResolvedValue({ fStat: 40, df1: 1, df2: 10, pValue: 0.0001, reject: true });
  recommendMock.mockResolvedValue({ recommendation: "One-way ANOVA", endpoint: "/api/stats/anova", parametric: true, n_groups: 2, paired: false, checks: { alpha: 0.05, shapiro_p: [0.5, 0.6] }, reasons: [] });
  useApp.setState({ datasets: [TEXT_GROUP_DS], activeId: "tg", reports: [], analysisResults: [], openAnalysisResultId: null, status: "" });
  useFitYByXStore.setState({ open: true, request: null });
});

describe("Fit Y by X saved result: Edit / rerun after the tool was closed", () => {
  it("reopens the tool on the recorded columns", async () => {
    const first = render(<FitYByXPanel />);
    pick("Y (response)", "val");
    pick("X (factor)", "grp");
    pick("By (optional)", "sub");
    const save = await screen.findByRole("button", { name: "Save result" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    const [saved] = sanitizeAnalysisResults(JSON.parse(JSON.stringify(useApp.getState().analysisResults)));
    first.unmount();
    // the user closes the tool window, then opens the saved result from the Library
    useFitYByXStore.getState().setOpen(false);
    useApp.setState({ analysisResults: [saved!], openAnalysisResultId: saved!.id, activeId: "tg" });
    render(<Host />);
    expect(screen.queryByRole("combobox", { name: "X (factor)" })).toBeNull();
    const edit = await screen.findByRole("button", { name: "Edit / rerun…" });
    expect(edit).toBeEnabled();
    fireEvent.click(edit);
    await screen.findByRole("combobox", { name: "X (factor)" });
    await waitFor(() => expect(shown("X (factor)")).toBe("grp"));
    expect(shown("Y (response)")).toBe("val");
    expect(shown("By (optional)")).toBe("sub");
  });
});
