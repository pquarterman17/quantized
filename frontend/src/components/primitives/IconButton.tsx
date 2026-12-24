// Split out of primitives/index.tsx (R8 bundle-diet pass, 2026-08-23) — see
// that file's header comment for why: it must not live in the eager barrel.
import type { ButtonHTMLAttributes, Ref } from "react";
import clsx from "clsx";

import { useButtonState, type ButtonBehaviour } from "./buttonState";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "title">, ButtonBehaviour {
  /** The accessible name AND the tooltip: they cannot differ. */
  label: string;
  /** One line under the name in the tooltip. */
  description?: string;
  /** Formatted shortcut shown in the tooltip. */
  shortcut?: string;
  active?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, description, shortcut, active = false, className, ...props }: IconButtonProps) {
  // A description that only repeats the name is no second line.
  const line = description === label ? undefined : description;
  const { native, children, loading, why } = useButtonState({
    ...props,
    // Kept as the element's title (TooltipLayer draws it): it is also the description.
    title: description ?? label,
    "aria-label": label,
    "data-tip": label,
    "data-tip-desc": line ?? (props as { "data-tip-desc"?: string })["data-tip-desc"],
    "data-tip-key": shortcut ?? (props as { "data-tip-key"?: string })["data-tip-key"],
  });
  return (
    <>
      <button
        type="button"
        className={clsx("qz-icon-btn", (active || props.pressed) && "qz-active", loading && "qz-loading", className)}
        {...native}
      >
        {children}
        {loading && <span className="qz-spinner" aria-hidden="true" />}
      </button>
      {why}
    </>
  );
}
