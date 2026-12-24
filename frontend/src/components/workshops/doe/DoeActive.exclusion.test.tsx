import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { doeEffects } from "../../../lib/api/doe";
import { designData } from "../../../lib/doeTestData";
import { useApp } from "../../../store/useApp";
import DoeActive from "./DoeActive";

vi.mock("../../../lib/api/doe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/doe")>()),
  doeEffects: vi.fn(),
}));

describe("DOE effects and excluded runs", () => {
  it("computes the effects without the excluded run", async () => {
    vi.mocked(doeEffects).mockRejectedValue(new Error("unbalanced"));
    const data = designData([5, 11, 6, 12]);
    const five = { ...data, time: [...data.time, 5], values: [...data.values, data.values[0]!] };
    useApp.setState({ datasets: [{ id: "d", name: "design", data: five, excludedRows: [4] }], activeId: "d" });
    render(<DoeActive />);
    expect(await screen.findByText("unbalanced")).toBeTruthy();
    expect(vi.mocked(doeEffects).mock.calls.at(-1)![0].response).toEqual([5, 11, 6, 12]);
  });
});
