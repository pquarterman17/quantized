// Write an axis title's TEXT and keep the "Show title" switch (`TitleLook.hide`) in step with it: a lone space is the hidden
// mark (the switch off), anything else shows the title again, so typed text can never sit under a stale hidden switch. Lazy-only:
// reached from the Titles card, the quick axis fields, the graph builder and the corrections card (one undo step each).

import { isBlankTitle } from "../lib/sharedAxisTitle";
import { richFor } from "../lib/richSpans";
import { lookOf, withLook } from "../lib/titleLook";
import type { AxisKey } from "../lib/types";
import { useApp } from "./useApp";

type Setter = "setXAxisLabel" | "setYAxisLabel" | "setY2AxisLabel";
const SETTER: Record<AxisKey, Setter> = { x: "setXAxisLabel", y: "setYAxisLabel", y2: "setY2AxisLabel" };

export function setAxisTitleText(axis: AxisKey, text: string): void {
  const s = useApp.getState();
  s[SETTER[axis]](text); // records the undo entry
  // The span source is dropped once the text it belongs to is edited here (it would be stale: it is never drawn then).
  const style = withLook(s.axisLabelStyles[axis], { hide: isBlankTitle(text) ? true : undefined, rich: richFor(lookOf(s.axisLabelStyles[axis]).rich, text) }, axis);
  const styles = { ...useApp.getState().axisLabelStyles };
  if (style) styles[axis] = style;
  else delete styles[axis];
  if (JSON.stringify(styles) !== JSON.stringify(useApp.getState().axisLabelStyles)) useApp.setState({ axisLabelStyles: styles });
}
