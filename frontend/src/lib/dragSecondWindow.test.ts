// Drags in a REAL second window (a separate jsdom window with its own classes and
// documents). The pointer's moves and its release arrive on the document of the
// element that was pressed, never on the main document: a drag that listens on
// the main document never moves and never ends there (plans/MULTI_WINDOW_PLAN.md
// step 3, part 1).
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { enableTitleDrag } from "./uplotTitleLook";
import { gripRow } from "./legendRowGrip";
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

  it("a legend row grip moves with the other window's pointer and lets go on its release", () => {
    const w = otherWindow();
    const target = w.document.getElementById("host") as HTMLElement;
    useApp.setState({ legendStatic: true });
    const seen: [number, number][] = [];
    gripRow({ button: 0, clientX: 0, clientY: 0, target }, null, (x, y) => [x, y], (xy) => seen.push(xy));
    w.document.dispatchEvent(new w.MouseEvent("mousemove", { clientX: 40, clientY: 40 }));
    expect(seen.length).toBeGreaterThan(0);
    w.document.dispatchEvent(new w.MouseEvent("mouseup"));
    const n = seen.length;
    w.document.dispatchEvent(new w.MouseEvent("mousemove", { clientX: 80, clientY: 80 }));
    expect(seen.length).toBe(n); // released: no longer following
    useApp.setState({ legendStatic: false });
  });
});
