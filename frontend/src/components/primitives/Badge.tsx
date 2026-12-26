// `Badge`: only lazy panels and rows draw one (bundle diet).

import clsx from "clsx";
import type { ReactNode } from "react";

import type { Tone } from "./index";

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "qz-badge",
        tone === "accent" && "qz-accent",
        tone === "ok" && "qz-ok",
        tone === "danger" && "qz-danger",
        tone === "warn" && "qz-warn",
        className,
      )}
    >
      {children}
    </span>
  );
}
