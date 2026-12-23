// The value row of a data set: the note beside the scale (ported from the old shared scale pane), that typing edits the shared
// value, that "own" gives a data set a value of its own on purpose, and that the free/fixed dot works on whichever it shows.

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SampleId, SetField, WsModel } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { appendSample } from "../../../lib/reflWsLayerOps";
import { applySetSharing } from "../../../lib/reflWsSetSharing";
import SetValueRow from "./SetValueRow";
import { fromLegacy } from "./reflWsFromLegacy";

const Row = ({ id = "S1", field = "scale" }: { id?: SampleId; field?: SetField }) => {
  const model = useReflWorkspace((s) => s.model) as WsModel;
  return <SetValueRow model={model} id={id} field={field} name="1 T" edit={(fn) => useReflWorkspace.setState({ model: fn(useReflWorkspace.getState().model as WsModel) })} />;
};
const two = (): WsModel => {
  const m = fromLegacy({ layers: [], presets: [], radiation: "xray" });
  const made = (appendSample(m) as { model: WsModel }).model;
  const row = (sample: SampleId) => ({ sample, channel: { datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const } });
  return { ...made, data: [row("S1"), row("S2")] };
};

beforeEach(() => {
  const m = fromLegacy({ layers: [], presets: [], radiation: "xray" });
  useReflWorkspace.setState({ model: { ...m, globals: { ...m.globals, scale: { ...m.globals.scale, value: 0.8628 }, scaleSource: "file" } } });
});
afterEach(cleanup);

describe("the note beside the scale", () => {
  it("says the value is the file's, and goes when the user edits it", () => {
    render(<Row />);
    expect(screen.getByRole("note")).toHaveTextContent("From the file.");
    act(() => useReflWorkspace.getState().setGlobal("scale", { value: 1.1 }));
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("is not shown for the starting 1 or a restored scale", () => {
    act(() => useReflWorkspace.setState({ model: fromLegacy({ layers: [], presets: [], radiation: "xray" }) }));
    render(<Row />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("the value of a data set", () => {
  it("typing edits the shared value and makes it the user's; the mark says fixed until the menu fits it", async () => {
    const user = userEvent.setup();
    render(<Row />);
    const field = screen.getByLabelText("1 T scale");
    await user.clear(field);
    await user.type(field, "1.3{Enter}");
    expect(useReflWorkspace.getState().model?.globals.scale.value).toBe(1.3);
    expect(useReflWorkspace.getState().model?.globals.scaleSource).toBeUndefined();
    expect(screen.getByRole("button", { name: "1 T scale fixed" })).toHaveAttribute("data-state", "fixed");
  });

  it("a second data set starts with a scale of its own, and typing edits that one", async () => {
    const user = userEvent.setup();
    useReflWorkspace.setState({ model: two() });
    render(<Row id="S2" />);
    expect(useReflWorkspace.getState().model?.samples[1].scale).toMatchObject({ value: 1, vary: false });
    await user.clear(screen.getByLabelText("1 T scale"));
    await user.type(screen.getByLabelText("1 T scale"), "3{Enter}");
    expect(useReflWorkspace.getState().model?.samples[1].scale?.value).toBe(3);
    expect(useReflWorkspace.getState().model?.globals.scale.value).toBe(1);
  });

  it("a second data set that shares the scale edits the shared value", async () => {
    const user = userEvent.setup();
    const m = two();
    const shared = applySetSharing(m, "scale", { state: "shared" }) as WsModel;
    useReflWorkspace.setState({ model: shared });
    render(<Row id="S2" />);
    await user.clear(screen.getByLabelText("1 T scale"));
    await user.type(screen.getByLabelText("1 T scale"), "2{Enter}");
    expect(useReflWorkspace.getState().model?.globals.scale.value).toBe(2);
    expect(useReflWorkspace.getState().model?.samples[1].scale).toBeUndefined();
  });

  it("an instrument value nobody has used shows 0 fixed, and typing writes the shared one", async () => {
    const user = userEvent.setup();
    render(<Row field="theta_offset" />);
    expect((screen.getByLabelText("1 T angle offset") as HTMLInputElement).value).toBe("0");
    await user.clear(screen.getByLabelText("1 T angle offset"));
    await user.type(screen.getByLabelText("1 T angle offset"), "0.02{Enter}");
    expect(useReflWorkspace.getState().model?.globals.thetaOffset).toMatchObject({ value: 0.02, vary: false });
  });
});
