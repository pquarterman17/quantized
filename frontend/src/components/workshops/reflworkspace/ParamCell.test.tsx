// Every number a layer cell shows is shown whole: the text is at most PARAM_CELL_CHARS characters and
// the input is wide enough for that many (a 46 px box cut "20.07" to "20.0"). The units are checked
// against the preset numbers the server serves (Nickel 6.4e-5 / 9.408e-6 Å⁻², Silicon 2.007e-5 / 2.073e-6).

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ParamCell from "./ParamCell";
import { displayValue, PARAM_CELL_CHARS, PARAM_CELL_WIDTH, toShown } from "./modelPaneView";
import { starterModel } from "./reflWsModelOps";
import type { SldPreset } from "../../../lib/types";

const param = (value: number) => ({ value, vary: false, min: null, max: null });

describe("ParamCell width", () => {
  const CASES: [number, "thickness" | "sld"][] = [
    [-12.345, "thickness"],
    [123456.789, "thickness"],
    [187.45678912, "thickness"],
    [1.23e-4, "thickness"],
    [-0.00098765, "thickness"],
    [20.07e-6, "sld"],
    [-1.23456789e-5, "sld"],
    [1.23e-4, "sld"],
    [2.00123456e-5, "sld"],
  ];

  it.each(CASES)("shows %s (%s) in at most the characters the box holds", (value, field) => {
    render(<ParamCell field={field} label="cell" param={param(value)} onValue={() => undefined} onVary={() => undefined} />);
    const input = screen.getByLabelText("cell") as HTMLInputElement;
    expect(input.value.length).toBeLessThanOrEqual(PARAM_CELL_CHARS);
    // The shown number is the stored one to at least one significant digit, never a different magnitude.
    expect(Math.abs(Number(input.value) / toShown(field, value) - 1)).toBeLessThan(0.55);
    // 7 px a character plus the box's padding and border (8 px) must fit inside the input's width.
    expect(input.style.width).toBe(`${PARAM_CELL_WIDTH}px`);
    expect(PARAM_CELL_WIDTH).toBeGreaterThanOrEqual(input.value.length * 7 + 8);
  });

  it("keeps the full stored number in the tooltip", () => {
    render(<ParamCell field="sld" label="cell" param={param(2.00123456e-5)} onValue={() => undefined} onVary={() => undefined} />);
    expect(screen.getByLabelText("cell").getAttribute("title")).toBe("20.0123456");
  });
});

describe("SLD units", () => {
  const PRESETS: SldPreset[] = [
    { name: "Air / Vacuum", formula: "", sldX: 0, sldN: 0, sldImag: 0, density: 0 },
    { name: "Nickel", formula: "Ni", sldX: 6.4e-5, sldN: 9.408e-6, sldImag: 0, density: 8.91 },
    { name: "Silicon", formula: "Si", sldX: 2.007e-5, sldN: 2.073e-6, sldImag: 0, density: 2.33 },
  ];

  it("the table shows Å⁻² x 10⁶ and nothing scales the value on the way in: X-ray Ni 64, Si 20.07; neutron Ni 9.408, Si 2.073", () => {
    const x = starterModel(PRESETS, "xray");
    expect(x.layers.map((l) => l.sld.value)).toEqual([0, 6.4e-5, 2.007e-5]); // stored in Å⁻², exactly the preset
    expect(x.layers.map((l) => displayValue("sld", l.sld.value))).toEqual([0, 64, 20.07]);
    const n = starterModel(PRESETS, "neutron");
    expect(n.layers.map((l) => displayValue("sld", l.sld.value))).toEqual([0, 9.408, 2.073]);
  });
});
