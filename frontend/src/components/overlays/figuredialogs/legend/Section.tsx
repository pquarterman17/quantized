// One block of a legend popup under its own heading: the legend's box, its text, its rows.
import type { ReactNode } from "react";

export default function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="qzk-field-lbl" style={{ margin: 0, fontWeight: 700 }}>{title}</div>
      {children}
    </section>
  );
}
