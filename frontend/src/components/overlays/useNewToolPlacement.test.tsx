import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { cascadePosition } from "../../lib/toolWindowPlacement";
import { useApp } from "../../store/useApp";
import ToolWindow from "./ToolWindow";

const view = { width: 1440, height: 900 };

describe("cascadePosition", () => {
  const base = { x: 238, y: 90 };
  it("opens at the base spot when it is free", () => {
    expect(cascadePosition(base, [{ x: 700, y: 400 }], view, 380)).toEqual(base);
  });
  it("steps 24 px down and right past each window standing there", () => {
    expect(cascadePosition(base, [base], view, 380)).toEqual({ x: 262, y: 114 });
    expect(cascadePosition(base, [base, { x: 262, y: 114 }], view, 380)).toEqual({ x: 286, y: 138 });
  });
  it("steps left at the right edge and stays inside the viewport", () => {
    const edge = { x: 1052, y: 90 };
    expect(cascadePosition(edge, [edge], view, 380)).toEqual({ x: 1052, y: 114 });
    const low = cascadePosition({ x: 100, y: 2000 }, [], view, 380);
    expect(low.y).toBe(900 - 24 - 200);
  });
});

describe("two new tool windows", () => {
  afterEach(cleanup);
  it("do not open on top of each other", () => {
    useApp.setState({ layoutMode: "classic", toolWindowLayout: {} });
    render(
      <>
        <ToolWindow id="one" title="One">a</ToolWindow>
        <ToolWindow id="two" title="Two">b</ToolWindow>
      </>,
    );
    const spot = (text: string) => {
      const win = screen.getByText(text).closest<HTMLElement>(".qzk-win");
      return `${win?.style.left},${win?.style.top}`;
    };
    expect(spot("a")).not.toBe(spot("b"));
  });
});
