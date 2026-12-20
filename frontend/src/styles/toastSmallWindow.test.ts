// A toast in a small window (narrower than 900 px or shorter than 640 px) takes the status bar's row of chips, as under an
// open modal. jsdom does not lay out, so this pins the stylesheet: the small-window rules carry the modal rules' declarations,
// one for one, and the media query is the one the Statistics tray's "starts folded" height uses.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "platform.css"), "utf8");
const media = /@media \(max-width: 899px\), \(max-height: 639px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const MODAL = ".qzk-app:has(.qz-overlay-backdrop)";
const SMALL = ".qzk-app.qzk-app:has(.qzk-main)";

/** The declarations of each rule whose selector starts with `prefix`, keyed by what follows it. */
function rules(source: string, prefix: string): Map<string, string> {
  const out = new Map<string, string>();
  const rx = /^\s*([^{}/][^{}]*?)\s*\{([^}]*)\}/gm;
  for (const m of source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(rx)) {
    if (m[1].startsWith(prefix)) out.set(m[1].slice(prefix.length).trim(), m[2].replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim());
  }
  return out;
}

it("has a small-window block", () => {
  expect(media).toContain(".qzk-toaster.qzk-toaster");
});

it("the small-window rules say what the modal rules say", () => {
  const modal = rules(css.replace(media, ""), MODAL);
  const small = rules(media, SMALL);
  expect(small.size).toBeGreaterThanOrEqual(5);
  for (const [selector, body] of small) {
    if (selector.startsWith(".qzk-toast.qzk-toast") && !modal.has(selector)) continue;
    expect(modal.get(selector), selector).toBe(body);
  }
});

it("blanks the status bar's own text under a toast, as the modal rule does", () => {
  expect(media).toMatch(/\.qzk-app:has\(\.qzk-toast\) \.qzk-statusbar > \* \{ opacity: 0; \}/);
});

it("lets the status message, and only it, shrink to an ellipsis in the status bar", () => {
  const shell = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "shell.css"), "utf8");
  expect(/^\.qzk-conn \{([^}]*)\}/m.exec(shell)?.[1]).toMatch(/min-width:\s*0/);
  const rule = /^\.qzk-conn > \[role="status"\] \{([^}]*)\}/m.exec(shell)?.[1] ?? "";
  expect(rule).toMatch(/overflow:\s*hidden/);
  expect(rule).toMatch(/text-overflow:\s*ellipsis/);
});

it("the window layout at a normal size keeps a toast whole: over the Library, or a chip row whose buttons never shorten", () => {
  const normal = /@media \(min-width: 900px\) and \(min-height: 640px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  // Library open: a column over the Library, not a one-line chip, with room for three failures
  expect(normal).toMatch(/:has\(\.qzk-main\.wl:not\(\.lc\)\) \.qzk-toaster\.qzk-toaster \{[^}]*left: 8px;[^}]*flex-direction: column;/);
  expect(normal).toMatch(/max-height: calc\(100vh - 160px\)/);
  // Library folded: the message is the part that shortens, the buttons and the x are not, and hover / focus shows it all
  expect(normal).toMatch(/\.qzk-toast-msg \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; \}/);
  expect(normal).toMatch(/\.qzk-toast-action,\s*\.qzk-app:has\(\.qzk-main\.wl\.lc\) \.qzk-toast-close \{ flex: none; position: static; \}/);
  expect(normal).toMatch(/:is\(:hover, :focus-within\)/);
  // the normal-size rules are not written for a small window, which keeps the chip row above
  expect(normal).not.toContain("max-width: 899px");
});
