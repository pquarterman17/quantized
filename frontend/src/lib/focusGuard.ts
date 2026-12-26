import type { KeyboardEvent } from "react";
import { isDeleteKey } from "./deleteKey";

export function absorbStrayDeleteOnContainer(e: KeyboardEvent<HTMLElement>): void {
  if (e.target === e.currentTarget && isDeleteKey(e)) {
    e.preventDefault();
  }
}

export * from "./focusGuardDeferred";
