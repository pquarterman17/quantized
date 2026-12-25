import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { layoutCommands } from "../workshops/windowlayout/useLayoutCommands";

describe("View's panel rows show what is open", () => {
  it.each(["data", "analysis"] as const)("%s panel is a check row", (kind) => {
    const checked = () => {
      const c = layoutCommands().find((x) => x.id === `layout-toggle-${kind}`)!.checked;
      return typeof c === "function" ? c() : c;
    };
    useApp.setState({ windowLayout: null });
    expect(checked()).toBe(false);
    useApp.setState({ windowLayout: { placements: { [kind]: { open: true } } } as never });
    expect(checked()).toBe(true);
    useApp.setState({ windowLayout: null });
  });
});
