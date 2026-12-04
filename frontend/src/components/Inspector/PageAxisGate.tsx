// The Inspector's page-level range, scale and step fields on an imported page: its panels read their own axes, so these would be ignored.
// They stay on screen, disabled, with the reason (`lib/pageAxisWhy.ts`); on any other plot they are untouched.

import type { ReactNode } from "react";

import { spatialPanelsOf } from "../../lib/composition";
import { PAGE_AXES } from "../../lib/pageAxisWhy";
import { useApp } from "../../store/useApp";

export default function PageAxisGate({ children }: { children: ReactNode }) {
  const on = useApp((s) => spatialPanelsOf(s.composition) !== null);
  return on ? (
    <fieldset disabled title={PAGE_AXES} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <div className="qzk-helptext" role="note">{PAGE_AXES}</div>
      {children}
    </fieldset>
  ) : (
    <>{children}</>
  );
}
