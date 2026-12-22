// One cell of the worksheet's Sparkline label row: a canvas holding the column's line (lib/sparkline.ts). It is mounted only
// for the columns the header draws (the windowed, visible ones), and paints when its line, width or the theme changes; the
// line itself comes from a cache keyed by the column's data, so scrolling and repainting never walk the rows.

import { useEffect, useRef } from "react";

import { SPARK_HEIGHT, sparkBuilt, sparkLine, sparkRuns } from "../../../lib/sparkline";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { pxRatioOf } from "../../../lib/ownDocument";

export interface SparkLineProps {
  data: Pick<DataStruct, "time" | "values">;
  col: number;
  /** Rows left out of analysis (`droppedRows`): not drawn. Keep the identity while they are the same. */
  drop: ReadonlySet<number> | undefined;
  /** The column's width in pixels; the canvas takes what the header cell leaves. */
  cellWidth: number;
  label: string;
}

export default function SparkLine({ data, col, drop, cellWidth, label }: SparkLineProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme); // the line takes the accent colour of the theme: repaint when it changes
  const width = Math.max(16, Math.floor(cellWidth - 22)); // the header cell's padding and borders
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const paint = () => {
      const dpr = Math.max(1, Math.round(pxRatioOf(canvas)));
      canvas.width = width * dpr;
      canvas.height = SPARK_HEIGHT * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, SPARK_HEIGHT);
      ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue("--accent-text").trim() || "#888";
      ctx.lineWidth = 1;
      ctx.lineJoin = "round";
      for (const run of sparkRuns(sparkLine(data, col, drop, width), width, SPARK_HEIGHT)) {
        ctx.beginPath();
        if (run.length === 2) ctx.rect(run[0] - 0.5, run[1] - 0.5, 1, 1); // a lone value is a dot
        else {
          ctx.moveTo(run[0], run[1]);
          for (let i = 2; i < run.length; i += 2) ctx.lineTo(run[i], run[i + 1]);
        }
        ctx.stroke();
      }
    };
    if (sparkBuilt(data, col, drop, width)) return paint();
    const task = window.setTimeout(paint, 0); // a column read for the first time is built in a task of its own
    return () => window.clearTimeout(task);
  }, [data, col, drop, width, theme]);
  return <canvas ref={ref} data-label-row="spark" role="img" aria-label={label} style={{ display: "block", width, height: SPARK_HEIGHT }} />;
}
