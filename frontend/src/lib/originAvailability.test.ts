import { beforeEach, describe, expect, it, vi } from "vitest";

const originComStatus = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ originComStatus }));

const load = async () => {
  vi.resetModules();
  return import("./originAvailability");
};
const settled = () => new Promise((r) => setTimeout(r, 0));

describe("Send to Origin availability", () => {
  beforeEach(() => originComStatus.mockReset());

  it.each([true, false])("follows the backend's answer (%s), whatever the browser runs on", async (available) => {
    originComStatus.mockResolvedValue({ available });
    const m = await load(); // jsdom is not Windows
    m.probeOriginCom();
    await settled();
    expect(m.originComAvailable()).toBe(available);
    expect(originComStatus).toHaveBeenCalledTimes(1);
  });

  it("asks again on the next menu build after a failed probe", async () => {
    originComStatus.mockRejectedValueOnce(new Error("starting")).mockResolvedValue({ available: true });
    const m = await load();
    m.probeOriginCom();
    await settled();
    expect(m.originComAvailable()).toBe(false); // this read starts the retry
    await settled();
    expect(m.originComAvailable()).toBe(true);
  });
});
