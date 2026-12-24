// "Review column roles": from the plot's "How this was plotted" line to the
// existing role editors (the Inspector's Channels card, and Error columns when
// the dataset has error roles). Nothing new edits a role here: the cards keep
// their own manual-choice and undo paths. This only brings them on screen
// (Inspector shown, the cards opened, the Channels header focused) and gives
// focus back: Escape from inside a card it opened returns to the button that
// asked, so selection (untouched here) and keyboard position are where the
// user left them. Reached only from the lazy plot-readouts chunk.

import { listenEachDocument, queryAnywhere } from "./focusedDoc";
import { inspectorShown, toggleInspector } from "../store/inspectorToggle";
import { useApp } from "../store/useApp";

/** Programmatic focus from a mouse click is not :focus-visible in Chromium, so the ring would stay invisible. Ask for it
 *  (`focusVisible`, where supported) and carry a fallback attribute the stylesheet draws, cleared on blur. */
export function focusWithRing(el: HTMLElement): void {
  el.setAttribute("data-focus-ring", "");
  el.addEventListener("blur", () => el.removeAttribute("data-focus-ring"), { once: true });
  el.focus({ focusVisible: true } as FocusOptions);
}

/** Open the cards and focus the Channels header once the (lazy) Inspector has rendered them; gives up after ~1 s.
 *  The cards are opened through their own `<details>`: its toggle event reports to the Inspector's card state (which
 *  remembers it), so this module needs no import of that store (it would become a chunk of its own, in the entry's
 *  preload list, for a few bytes of eager JS). */
function revealCards(withErrors: boolean, tries = 0): void {
  const card = (id: string) => queryAnywhere<HTMLDetailsElement>(`[data-card-id="${id}"]`);
  const channels = card("Channels");
  const head = channels?.querySelector<HTMLElement>(":scope > summary");
  if (channels && head) {
    for (const el of [channels, withErrors ? card("Error columns") : null]) if (el) el.open = true;
    if (head.ownerDocument !== document) head.ownerDocument.defaultView?.focus(); // Style in a window of its own
    focusWithRing(head);
    // Bring the first role the user can change into view, not just the header above it.
    const first = channels.querySelector<HTMLElement>("select, input, button, [tabindex]");
    (first ?? head).scrollIntoView?.({ block: "nearest" });
    head.scrollIntoView?.({ block: "nearest" });
  } else if (tries < 40) window.setTimeout(revealCards, 25, withErrors, tries + 1);
}

/** Open the role editors for the active dataset; `back` is where Escape returns focus to. */
export function reviewColumnRoles(back: HTMLElement | null): void {
  const s = useApp.getState();
  if (!inspectorShown()) toggleInspector();
  const ds = s.datasets.find((d) => d.id === s.activeId);
  revealCards((ds?.errorRoles?.length ?? 0) > 0);
  if (!back) return;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    const inside = (e.target as Element).ownerDocument.activeElement?.closest?.('[data-card-id="Channels"], [data-card-id="Error columns"]');
    if (!inside) return;
    e.preventDefault();
    offKey();
    if (!back.isConnected) return;
    if (back.ownerDocument !== (e.target as Element).ownerDocument) back.ownerDocument.defaultView?.focus();
    back.focus();
  };
  const offKey = listenEachDocument("keydown", onKey, true);
  // One return per request: a later click elsewhere retires the listener.
  const offDown = listenEachDocument("pointerdown", () => (offKey(), offDown()), true);
}
