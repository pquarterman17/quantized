// Which worksheet is active after Create. The command adds the output (which makes it active) and only then
// finishes; a worksheet picked in between is the user's choice and stays.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, DataStruct } from "../../../lib/types";
import { useSignalOperationSeed } from "../../../store/signalOperationSeed";
import { useApp } from "../../../store/useApp";
import SignalProcessingPanel from "./SignalProcessingPanel";

const { correctionMock, createSignalMock } = vi.hoisted(() => ({ correctionMock: vi.fn(), createSignalMock: vi.fn() }));

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  applyCorrections: correctionMock,
}));
vi.mock("../../../store/signalWorksheetCommand", () => ({ createSignalWorksheetFromApp: createSignalMock }));

const data: DataStruct = {
  time: [1, 2, 3, 4, 5, 6, 7, 8],
  values: Array.from({ length: 8 }, (_, i) => [i * i]),
  labels: ["primary"],
  units: ["V"],
  metadata: { xUnit: "s" },
};
const source: Dataset = { id: "signal-source", name: "scan", data };
const toolOpen = () => useApp.getState().signalProcessingOpen;
const pressCreate = async () => {
  const button = await screen.findByRole("button", { name: "Create worksheet" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};

beforeEach(() => {
  vi.clearAllMocks();
  correctionMock.mockImplementation(async () => ({ ...structuredClone(data), values: data.values.map(([v]) => [v + 1]) }));
  useSignalOperationSeed.setState({ op: null, nonce: 0 });
  useApp.setState({ datasets: [source], activeId: source.id, yKeys: [0], signalProcessingOpen: true, analysisResults: [], history: [], future: [] });
});

describe("Signal Processing: the active worksheet after Create", () => {
  it("forces the late-activate race: a worksheet picked before the command finishes stays picked", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    createSignalMock.mockImplementation(async () => {
      useApp.getState().addDataset({ id: "signal-output", name: "scan smoothed", data }); // as the real one: added, so active
      await held;
      return "signal-output";
    });
    render(<SignalProcessingPanel />);
    await pressCreate();
    await waitFor(() => expect(useApp.getState().activeId).toBe("signal-output"));
    act(() => useApp.getState().setActive(source.id));
    await act(async () => release());
    await waitFor(() => expect(toolOpen()).toBe(false));
    expect(useApp.getState().activeId).toBe(source.id);
  });

  it("the same output asked for again shows the worksheet already made", async () => {
    const actual = await vi.importActual<typeof import("../../../store/signalWorksheetCommand")>("../../../store/signalWorksheetCommand");
    createSignalMock.mockImplementation(actual.createSignalWorksheetFromApp);
    const first = render(<SignalProcessingPanel />);
    await pressCreate();
    await waitFor(() => expect(toolOpen()).toBe(false));
    const made = useApp.getState().activeId;
    expect(made).not.toBe(source.id);
    first.unmount();

    act(() => {
      useApp.getState().setActive(source.id);
      useApp.setState({ signalProcessingOpen: true });
    });
    render(<SignalProcessingPanel />);
    await pressCreate();
    await waitFor(() => expect(toolOpen()).toBe(false));
    expect(useApp.getState().datasets).toHaveLength(2); // nothing was made twice
    expect(useApp.getState().activeId).toBe(made);
  });
});
