// Drags in a REAL second window (a separate jsdom window with its own classes and
// documents). The pointer's moves and its release arrive on the document of the
// element that was pressed, never on the main document: a drag that listens on
// the main document never moves and never ends there (plans/MULTI_WINDOW_PLAN.md
// step 3, part 1).
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { enableTitleDrag } from "./uplotTitleLook";
import { dragLegend } from "../store/legendMove";
import { useApp } from "../store/useApp";

type OtherWin = Window & typeof globalThis;
const otherWindow = () => new JSDOM("<!doctype html><body><div id=host><div class=u-title>T</div></div></body>").window as unknown as OtherWin;

describe("drags in a second window", () => {
  it("the title drag follows moves of the window that shows the title", () => {
    const w = otherWindow();
    const root = w.document.getElementById("host") as HTMLElement;
    enableTitleDrag(root, () => undefined);
    const title = root.querySelector(".u-title") as HTMLElement;
    title.dispatchEvent(new w.MouseEvent("mousedown", { button: 0, clientX: 10, clientY: 10, bubbles: true }));
    w.document.dispatchEvent(new w.MouseEvent("mousemove", { clientX: 30, clientY: 25, bubbles: true }));
    expect(title.style.transform).toBe("translate(20px, 15px)");
    // a move in the MAIN window's document is not this drag's
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 99, clientY: 99 }));
    expect(title.style.transform).toBe("translate(20px, 15px)");
  });

  it("a legend drag moves with the other window's pointer and lets go on its release", () => {
    const w = otherWindow();
    const stage = w.document.getElementById("host") as HTMLElement;
    const box = w.document.createElement("div");
    stage.appendChild(box);
    const rect = (width: number, height: number) => () => ({ left: 0, top: 0, width, height, right: width, bottom: height }) as DOMRect;
    stage.getBoundingClientRect = rect(400, 400);
    box.getBoundingClientRect = rect(40, 40);
    useApp.setState({ legendXY: null, legendFrameXY: null });
    dragLegend({ x: 0, y: 0 }, box);
    w.document.dispatchEvent(new w.MouseEvent("mousemove", { clientX: 100, clientY: 200 }));
    expect(useApp.getState().legendXY).toEqual([0.25, 0.5]);
    w.document.dispatchEvent(new w.MouseEvent("mouseup"));
    w.document.dispatchEvent(new w.MouseEvent("mousemove", { clientX: 200, clientY: 200 }));
    expect(useApp.getState().legendXY).toEqual([0.25, 0.5]);
  });
});
