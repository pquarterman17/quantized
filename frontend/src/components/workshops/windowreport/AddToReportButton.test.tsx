import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../../store/windowReportSend", () => ({ sendWindowReport: send }));

import AddToReportButton from "./AddToReportButton";

const source = { title: "t", window: "w", rows: [], settings: [], warnings: [], source: null, draft: null, datasetId: null, refs: [] };

describe("AddToReportButton", () => {
  it("builds what the window shows now and sends it only on the click", async () => {
    const build = vi.fn(() => source);
    render(<AddToReportButton build={build} />);
    expect(build).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add to report" }));
    await waitFor(() => expect(screen.getByRole("button").textContent).toBe("Add to report")); // the click finished
    expect(send).toHaveBeenCalledWith(source);
    expect(build).toHaveBeenCalledTimes(1);
  });
  it("sends nothing when the window has nothing to send, and is off when disabled", async () => {
    send.mockClear();
    const build = vi.fn(() => null);
    const { rerender } = render(<AddToReportButton build={build} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to report" }));
    await waitFor(() => expect(screen.getByRole("button").textContent).toBe("Add to report"));
    expect(build).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    rerender(<AddToReportButton build={build} disabled />);
    expect((screen.getByRole("button", { name: "Add to report" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
