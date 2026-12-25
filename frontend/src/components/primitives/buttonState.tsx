// The behaviour Button and IconButton share (plan 2.3): busy and "disabled with
// a reason".

import { useId, type ButtonHTMLAttributes, type KeyboardEvent, type MouseEvent } from "react";

/** TooltipLayer shows the target's tip at once on this event. */
export const TIP_NOW = "qz-tip-now";

export interface ButtonBehaviour {
  /** Busy: `aria-busy`, a spinner over the label (width unchanged). Blocked like `disabledReason`: no press,
   *  double-click, context-menu or key handler of the caller's runs (Tab and Escape keys still do). */
  loading?: boolean;
  /** Why the button cannot be used. With a reason the button stays focusable
   *  (`aria-disabled`), shows the reason on hover, focus and click, and links
   *  it as the description. Applies unless `disabled` is explicitly false. */
  disabledReason?: string | null | false;
  /** A toggle's state (`aria-pressed`). */
  pressed?: boolean;
}

type Native = ButtonHTMLAttributes<HTMLButtonElement> & {
  "data-tip"?: string;
  "data-tip-desc"?: string;
  "data-tip-key"?: string;
  "data-blocked"?: boolean;
};

export function useButtonState(props: Native & ButtonBehaviour) {
  const { loading = false, disabledReason, pressed, disabled, onClick, title, children, ...rest } = props;
  const reason = disabledReason && disabled !== false ? disabledReason : null;
  const blocked = loading || reason !== null;
  const id = useId();
  // A caller that already points at a visible explanation keeps it; otherwise the reason is linked here.
  const reasonId = reason === null || rest["aria-describedby"] ? undefined : `${id}-why`;

  // A plain `title` stays on the element: TooltipLayer shows it in place of the
  // native bubble. With a reason, the reason is the tooltip.
  const name = rest["data-tip"] ?? rest["aria-label"] ?? (typeof children === "string" ? children : undefined);

  // A native `disabled` button fires none of these; a focusable blocked one must not either.
  const keys = (h?: (e: KeyboardEvent<HTMLButtonElement>) => void) =>
    h && ((e: KeyboardEvent<HTMLButtonElement>) => void ((e.key === "Tab" || e.key === "Escape") && h(e)));
  // Nor may these reach a row or drag surface around it, as they could not from a native disabled button.
  const stop = (e: MouseEvent) => e.stopPropagation();
  const inert = blocked
    ? {
        onMouseDown: stop, onMouseUp: undefined, onPointerDown: undefined, onPointerUp: undefined,
        onDoubleClick: stop, onContextMenu: stop, onKeyDown: keys(rest.onKeyDown), onKeyUp: keys(rest.onKeyUp),
      }
    : undefined;

  const native: Native = {
    ...rest,
    title: reason ?? title,
    disabled: disabled && !blocked ? true : undefined,
    "aria-disabled": blocked ? true : rest["aria-disabled"],
    "data-blocked": blocked || undefined, // the click guard below is in place (test/setup.ts reads it)
    "aria-busy": loading ? true : rest["aria-busy"],
    "aria-pressed": pressed ?? rest["aria-pressed"],
    "aria-describedby": [rest["aria-describedby"], reasonId].filter(Boolean).join(" ") || undefined,
    "data-tip": reason === null ? rest["data-tip"] : (name ?? title ?? reason),
    "data-tip-desc": reason ?? rest["data-tip-desc"],
    onClick: blocked
      ? (e: MouseEvent<HTMLButtonElement>) => {
          e.preventDefault();
          e.stopPropagation();
          if (reason === null) return;
          e.currentTarget.dispatchEvent(new CustomEvent(TIP_NOW, { bubbles: true }));
          void import("../../store/disabledFix").then((m) => m.offerFix(reason)).catch(() => {}); // a link where one step fixes it
        }
      : onClick,
    ...inert,
  };

  // Named by attribute, not by text, so a reason also printed beside the button is not found twice.
  const why = reasonId === undefined ? null : <span id={reasonId} hidden aria-label={reason ?? undefined} />;
  return { native, children, loading, why };
}
