// "Simulate R(Q)" sends the first stack's nuclear layers only: the pane says so when the model holds more than that.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { starterModel } from "./reflWsModelOps";
import SimulatePane from "./SimulatePane";

afterEach(cleanup);
const base = () => starterModel(TEST_PRESETS, "neutron");
const note = () => screen.queryByText(/not in these curves/);

it("says nothing for a plain stack", () => {
  render(<SimulatePane model={base()} presets={TEST_PRESETS} />);
  expect(note()).toBeNull();
});

it("names a magnetic moment as left out", () => {
  const m = base();
  m.layers[1].msld = { ...m.layers[1].msld, value: 1e-6 };
  render(<SimulatePane model={m} presets={TEST_PRESETS} />);
  expect(note()).toHaveTextContent("magnetic SLD");
});

it("names the second stack as left out", () => {
  const m = base();
  m.mixture = { layers: base().layers, fraction: { value: 0.5, vary: true, min: null, max: null } };
  render(<SimulatePane model={m} presets={TEST_PRESETS} />);
  expect(note()).toHaveTextContent("second stack");
});

it("names a moment that only another data set has", () => {
  const m = base();
  m.layers[1].perSample = { S2: { msld: { ...m.layers[1].msld, value: 1e-6 } } };
  render(<SimulatePane model={m} presets={TEST_PRESETS} />);
  expect(note()).toHaveTextContent("magnetic SLD");
});
