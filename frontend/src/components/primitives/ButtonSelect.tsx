// The Button and Select primitives, split out of ./index.tsx (bundle diet slice
// 32): every consumer is a lazy dialog or panel, so they ship with those. The
// barrel re-exports them by name, so no importer changed.

import type { ButtonHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes } from "react";
import clsx from "clsx";

import { useButtonState, type ButtonBehaviour } from "./buttonState";

// ── Button ────────────────────────────────────────────────────────────────
type ButtonVariant = "default" | "primary" | "ghost" | "danger" | "bare";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonBehaviour {
  /** `primary`: the one Enter action of a surface, never a selected state (use `pressed`).
   *  `bare`: no button styling; the caller's class draws it (toolbar and title-bar buttons). */
  variant?: ButtonVariant;
  /** `regular` follows the density's row height; `sm` is for dense rows (never under 24px). */
  size?: "regular" | "sm";
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = "default", size = "regular", icon, className, ...props }: ButtonProps) {
  const { native, children, loading, why } = useButtonState(props);
  return (
    <>
      <button
        className={clsx(
          variant !== "bare" && "qz-btn",
          variant === "primary" && "qz-primary",
          variant === "ghost" && "qz-ghost",
          variant === "danger" && "qz-danger",
          size === "sm" && "qz-sm",
          loading && "qz-loading",
          className,
        )}
        {...native}
      >
        {icon != null && <span className="qz-btn-icon">{icon}</span>}
        {children}
        {loading && <span className="qz-spinner" aria-hidden="true" />}
      </button>
      {why}
    </>
  );
}

// ── Select ──────────────────────────────────────────────────────────────────
interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options: { value: string; label: string }[];
}

export function Select({ options, className, ...rest }: SelectProps) {
  return (
    <select className={clsx("qz-select", className)} {...rest}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
