// Test helper: answers the File > Export dialog that the Statistics stage's "Export" button opens
// (lib/exportFigureCommand.ts asks for format, style and DPI through `askParams`). It resolves the
// pending ask with each field's own default, as pressing the dialog's Export button does, plus any
// overrides, so a stage test can keep asserting the request the export posts.

import { waitFor } from "@testing-library/react";
import { expect } from "vitest";

import type { ParamValues } from "../../lib/params";
import { useParamDialog } from "../../store/paramDialog";

/** Wait for the Export dialog, check its title, answer it; resolves with the fields it offered. */
export async function confirmExportDialog(over: ParamValues = {}): Promise<string[]> {
  await waitFor(() => expect(useParamDialog.getState().title).toMatch(/^Export figure/));
  const { fields, resolve, close } = useParamDialog.getState();
  const values: ParamValues = Object.fromEntries(fields.map((f) => [f.key, f.default as ParamValues[string]]));
  resolve?.({ ...values, ...over });
  close();
  return fields.map((f) => f.key);
}

/** Cancel the pending Export dialog (Escape / Cancel). */
export async function cancelExportDialog(): Promise<void> {
  await waitFor(() => expect(useParamDialog.getState().title).toMatch(/^Export figure/));
  const { resolve, close } = useParamDialog.getState();
  resolve?.(null);
  close();
}
