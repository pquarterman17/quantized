import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { openCopyAsMenu } from "./copyAsMenu";
import { closeFloating } from "./floating";

afterEach(async () => {
  await act(async () => closeFloating());
});

describe("Copy as…", () => {
  it("lists every way to copy, with a reason on the ones that need a graph", async () => {
    useApp.setState({ activeId: null });
    await act(async () => openCopyAsMenu(useApp.getState));
    const menu = screen.getByRole("menu", { name: "Copy as" });
    for (const name of [/Figure$/, /Figure \(vector\)/, /Image \(screen\)/, /Data \(TSV\)/]) {
      const row = [...menu.querySelectorAll('[role="menuitem"]')].find((r) => name.test(r.querySelector(".qzk-ctx-label")?.textContent ?? r.textContent ?? ""));
      expect(row, String(name)).toBeTruthy();
      expect(row).toHaveAttribute("aria-disabled", "true");
    }
  });
});
