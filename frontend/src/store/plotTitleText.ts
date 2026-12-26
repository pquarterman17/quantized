// Write the plot title's TEXT with its span source (plan item P47): the plain text goes to `plotTitle` (release v0.46.0 prints
// that key as typed, so it never holds a tag), the tagged source to `titleFont.look.rich` beside it. ONE undo step. Lazy-only:
// the Titles card's title field (`Inspector/PlotTitleField.tsx`).

import { hasSpans, stripSpans } from "../lib/richSpans";
import { fontStyleOrNull } from "../lib/plotviewDecor";
import { withLook } from "../lib/titleLook";
import { useApp } from "./useApp";

/** `source` is what the field holds: the title with its span tags. A title with no span clears the source. */
export function setPlotTitleSource(source: string): void {
  const typed = source.replace(/\r/g, "").replace(/^\n+|\n+$/g, ""); // typed line breaks are kept
  // One source for the whole title: a span may run over a line break, so the source stays as long as typed (no
  // tags repeated per line, which could push it over the reader's limit and lose every style).
  const rich = hasSpans(typed) ? typed : undefined;
  const text = stripSpans(typed);
  const s = useApp.getState();
  s.setPlotTitle(text); // records the undo entry
  const next = withLook(s.titleFont, { rich })?.look;
  const font = fontStyleOrNull({ ...useApp.getState().titleFont, look: next });
  if (JSON.stringify(font) !== JSON.stringify(useApp.getState().titleFont)) useApp.setState({ titleFont: font });
}
