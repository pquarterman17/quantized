// UX-022: the focus-return rule of the menus. Never <body>.
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import ContextMenu from "../components/overlays/ContextMenu";
import { lastContentFocus, settleFocus } from "./focusReturn";

const page = `
  <div data-app-root tabindex="-1">
    <div class="qzk-menubar"><button id="title">File</button></div>
    <aside class="qzk-library"><div role="treeitem" tabindex="0" id="row">row</div></aside>
    <section data-work-surface tabindex="-1" id="stage"></section>
    <button id="tool">tool</button>
  </div>`;
const el = (id: string) => document.getElementById(id)!;
const mount = () => (document.body.innerHTML = page);
afterEach(() => (document.body.innerHTML = ""));

describe("settleFocus", () => {
  it("returns to the element given", () => {
    mount();
    settleFocus(el("tool"));
    expect(el("tool")).toHaveFocus();
  });

  it("remembers what had focus outside the menus", () => {
    mount();
    el("tool").focus();
    el("title").focus();
    expect(lastContentFocus()).toBe(el("tool"));
  });

  it("falls to the graph when that element is gone, then the Library row, then the app root", async () => {
    mount();
    const gone = document.createElement("button");
    settleFocus(gone, document);
    expect(el("stage")).toHaveFocus();
    el("stage").remove();
    await Promise.resolve(); // it chose the graph, so it watches it: the row is next
    expect(el("row")).toHaveFocus();
    el("row").remove();
    settleFocus(null, document);
    expect(document.querySelector("[data-app-root]")).toHaveFocus();
  });

  it("when a command removes the element after focus came back, moves on (a Library row first)", async () => {
    mount();
    el("row").insertAdjacentHTML("afterend", '<div role="treeitem" tabindex="-1" id="next">next</div>');
    settleFocus(el("row"));
    el("next").setAttribute("tabindex", "0");
    el("row").remove();
    await Promise.resolve(); // the MutationObserver's microtask
    expect(el("next")).toHaveFocus();
  });
});

function Host({ run }: { run: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="qzk-menubar">
        <button onClick={() => setOpen(true)}>Plot</button>
      </div>
      {open && <ContextMenu x={0} y={0} returnToContent returnFocus={screen.queryByRole("button", { name: "Plot" })} items={[{ label: "Grid", run }]} onClose={() => setOpen(false)} />}
      <section data-work-surface="" tabIndex={-1} aria-label="graph" />
    </>
  );
}

describe("a menu-bar menu", () => {
  it.each(["a chosen command", "Escape"])("after %s, focus is back where it was before the bar", (how) => {
    let during: Element | null = null;
    render(<Host run={() => (during = document.activeElement)} />);
    const graph = screen.getByRole("region", { name: "graph" });
    graph.focus();
    const title = screen.getByRole("button", { name: "Plot" });
    title.focus();
    fireEvent.click(title);
    if (how === "Escape") fireEvent.keyDown(document, { key: "Escape" });
    else {
      fireEvent.click(screen.getByRole("menuitem", { name: "Grid" }));
      expect(during).toBe(graph); // already back when the command runs, so its dialog restores there
    }
    expect(screen.queryByRole("menu")).toBeNull();
    expect(graph).toHaveFocus();
  });
});
