// A real second jsdom window, tracked the way the pop-out host tracks one, for tests of content that can stand in a
// desktop window of its own (plans/MULTI_WINDOW_PLAN.md). It has its own classes and listeners, so code that asks the
// global `document` / `window` fails against it as it does in the app.
import { JSDOM } from "jsdom";

import { markFocused, trackDocument } from "../lib/focusedDoc";

export type SecondWindow = Window & typeof globalThis;

export function openSecondWindow(): { win: SecondWindow; host: HTMLElement; close: () => void } {
  const win = new JSDOM("<!doctype html><html><body><div></div></body></html>", { url: "about:blank" }).window as unknown as SecondWindow;
  const untrack = trackDocument(win.document);
  return {
    win,
    host: win.document.body.firstElementChild as HTMLElement,
    close: () => {
      markFocused(document);
      untrack();
    },
  };
}

/** A clipboard of one window's own, standing in for `navigator.clipboard` there. */
export function fakeClipboard(win: Window, text = ""): { text: string } {
  const clip = { text };
  Object.defineProperty(win.navigator, "clipboard", {
    configurable: true,
    value: {
      readText: () => Promise.resolve(clip.text),
      writeText: (t: string) => ((clip.text = t), Promise.resolve()),
    },
  });
  return clip;
}
