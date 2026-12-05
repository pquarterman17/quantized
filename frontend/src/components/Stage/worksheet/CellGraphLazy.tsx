// The picture of a graph in a sheet, loaded the first time a sheet draws one (the grid itself stays small): the box stands in at its size
// until the chunk arrives.

import { lazy, Suspense } from "react";

import type { CellGraphBoxProps } from "./CellGraphBox";

const Box = lazy(() => import("./CellGraphBox"));

export default function CellGraphLazy(props: CellGraphBoxProps) {
  return (
    <Suspense fallback={<div className="qzk-cellgraph" aria-hidden="true" style={{ position: "absolute", left: -1, top: -1, width: props.box.width, height: props.box.height, zIndex: 1, boxSizing: "border-box", border: "1px solid var(--border)", background: "var(--surface-0)" }} />}>
      <Box {...props} />
    </Suspense>
  );
}
