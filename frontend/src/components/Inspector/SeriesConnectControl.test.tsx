// The Connect control, over the real store: every kind is a choice, a step writes `step`, "None" is the
// Scatter preset, and a curve over 20,000 points is not offered a fitted kind.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import SeriesConnectControl from "./SeriesConnectControl";

const mk = (n: number): Dataset => ({
  id: "d", name: "s.xy",
  data: { time: Array.from({ length: n }, (_, i) => i), values: Array.from({ length: n }, (_, i) => [i % 7]), labels: ["M"], units: [""], metadata: {} },
});

function Host() {
  const style = useApp((s) => s.seriesStyles[0]) ?? {};
  const set = useApp((s) => s.setSeriesStyle);
  return <SeriesConnectControl channel={0} style={style} setSeriesStyle={set} />;
}
const combo = () => screen.getByRole("combobox", { name: "Line connect" }) as HTMLSelectElement;
const choices = () => Array.from(combo().options).map((o) => o.value);

beforeEach(() => useApp.setState({ datasets: [mk(6)], activeId: "d", xKey: null, seriesStyles: {}, status: "" }));

describe("SeriesConnectControl", () => {
  it("offers every kind Origin has", () => {
    render(<Host />);
    expect(choices()).toEqual(["none", "straight", "spline", "monotone", "bspline", "step-pre", "step-mid", "step-post", "segments2", "segments3"]);
  });

  it("writes connect, step and the scatter preset, one choice at a time", () => {
    render(<Host />);
    const style = () => useApp.getState().seriesStyles[0];
    fireEvent.change(combo(), { target: { value: "monotone" } });
    expect(style()).toMatchObject({ connect: "monotone" });
    fireEvent.change(combo(), { target: { value: "step-mid" } });
    expect(style()?.step).toBe("mid");
    expect(style()?.connect).toBeUndefined();
    fireEvent.change(combo(), { target: { value: "none" } });
    expect(style()).toMatchObject({ width: 0, marker: true });
    fireEvent.change(combo(), { target: { value: "segments3" } });
    expect(style()).toMatchObject({ connect: "segments3" });
    expect(style()?.width).toBeUndefined();
    useApp.getState().undo();
    expect(style()).toMatchObject({ width: 0 });
  });

  it("does not offer a fitted curve above 20,000 points, and says why", () => {
    useApp.setState({ datasets: [mk(20001)] });
    render(<Host />);
    expect(choices()).toEqual(["none", "straight", "step-pre", "step-mid", "step-post", "segments2", "segments3"]);
    expect(screen.getByRole("status").textContent).toMatch(/not offered above 20,000 points/);
  });
});
