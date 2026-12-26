// A scan the shown cross section has no points in still shows, and keeps, the scan's scale.
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CombineCurve } from "../../../lib/api/combineScans";
import CombineTable from "./CombineTable";
import type { Row } from "./combineModel";

const row = (id: string): Row => ({ id, name: id, role: "scan", exposure: "1", scale: "", fit: true, bg: "none" });
const info = (name: string, scale: number, scaleSource: "reference" | "fitted") => ({ name, n: 2, scale, scaleErr: 0.1, scaleSource, nOutsideBackground: 0, nOneSided: 0, nNegative: 0 });

it("falls back to the chain's scale, also when Fit is unticked", () => {
  const curve = { order: [0], scans: [info("a", 1, "reference")], allScans: [{ scan: 0, ...info("a", 1, "reference") }, { scan: 1, ...info("b", 4, "fitted") }] } as unknown as CombineCurve;
  const setRow = vi.fn();
  render(<CombineTable rows={[row("a"), row("b")]} datasets={[]} curve={curve} setRow={setRow} />);
  expect(screen.getByLabelText("Scale of b").textContent).toContain("4.000");
  fireEvent.click(screen.getByLabelText("Fit the scale of b"));
  expect(setRow).toHaveBeenCalledWith("b", { fit: false, scale: "4" });
});
