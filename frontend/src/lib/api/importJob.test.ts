import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "../api";
import { awaitImportJob } from "./importJob";

// jsdom's XHR cannot reach the stubbed fetch: the XHR transport (byte fraction) is a fetch here.
vi.mock("./uploadProgress", () => ({
  postImportWithProgress: async (path: string, form: FormData) =>
    (await fetch(path, { method: "POST", body: form })).json(),
}));

// A scripted backend: the test moves the job through its states and the client
// is judged on what it did with them (stages shown, result returned), never on
// how many times a mock was called.
interface Job {
  status: "pending" | "running" | "done" | "error" | "cancelled";
  progress: number;
  message: string;
  error?: string;
}

let job: Job;
let cancelRequested: boolean;
let uploadAnswer: unknown;
let uploadUrl: string;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const PAYLOAD = { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };

beforeEach(() => {
  vi.useFakeTimers();
  job = { status: "running", progress: 0.1, message: "Reading workbooks" };
  cancelRequested = false;
  uploadAnswer = { job_id: "j1" };
  uploadUrl = "";
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/parsers/upload")) {
        uploadUrl = u;
        return Promise.resolve(json(uploadAnswer));
      }
      if (u === "/api/jobs/j1/cancel") {
        cancelRequested = true;
        job = { ...job, status: "cancelled" };
        return Promise.resolve(json({ id: "j1", ...job }));
      }
      if (u === "/api/jobs/j1/result") return Promise.resolve(json({ id: "j1", status: "done", result: PAYLOAD }));
      if (u === "/api/jobs/j1") return Promise.resolve(json({ id: "j1", ...job }));
      return Promise.reject(new Error(`unexpected ${u} ${init?.method ?? "GET"}`));
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("awaitImportJob", () => {
  it("shows the job's stage as it moves, then returns the finished payload", async () => {
    const stages: string[] = [];
    const done = awaitImportJob<typeof PAYLOAD>("j1", undefined, (s) => stages.push(s));
    await vi.advanceTimersByTimeAsync(0);
    expect(stages).toEqual(["Reading workbooks · 10%"]);
    job = { status: "running", progress: 0.45, message: "Reading figures 12 of 49" };
    await vi.advanceTimersByTimeAsync(300);
    expect(stages).toEqual(["Reading workbooks · 10%", "Reading figures 12 of 49 · 45%"]);
    job = { status: "done", progress: 1, message: "Encoding the result" };
    await vi.advanceTimersByTimeAsync(300);
    await expect(done).resolves.toEqual(PAYLOAD);
  });

  it("fails with the job's error", async () => {
    job = { status: "error", progress: 0.2, message: "", error: "boom" };
    const done = awaitImportJob("j1");
    const seen = expect(done).rejects.toThrow("boom");
    await vi.advanceTimersByTimeAsync(0);
    await seen;
  });

  it("cancels the job when the user aborts, and rejects like an aborted fetch", async () => {
    const ctl = new AbortController();
    const done = awaitImportJob("j1", ctl.signal);
    const seen = expect(done).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    ctl.abort();
    await vi.advanceTimersByTimeAsync(0);
    await seen;
    expect(cancelRequested).toBe(true);
  });
});

describe("uploadFile for an Origin project", () => {
  const origin = new File(["x"], "Hc2 data.opju");

  it("asks for a job, then waits on it and returns its payload", async () => {
    const stages: string[] = [];
    const done = uploadFile(origin, undefined, (_f, stage) => stage && stages.push(stage));
    await vi.advanceTimersByTimeAsync(0);
    job = { status: "running", progress: 0.5, message: "Reading figures 3 of 6" };
    await vi.advanceTimersByTimeAsync(300);
    job = { status: "done", progress: 1, message: "" };
    await vi.advanceTimersByTimeAsync(300);
    await expect(done).resolves.toEqual(PAYLOAD);
    expect(uploadUrl).toBe("/api/parsers/upload?as_job=true");
    expect(stages).toContain("Reading figures 3 of 6 · 50%");
  });

  it("takes a quick import's payload as it comes, with no polling", async () => {
    uploadAnswer = PAYLOAD;
    await expect(uploadFile(origin)).resolves.toEqual(PAYLOAD);
    job = { status: "error", progress: 0, message: "", error: "never asked" }; // would reject if polled
  });

  it("leaves every other file on the plain upload route", async () => {
    uploadAnswer = PAYLOAD;
    await expect(uploadFile(new File(["a,b"], "a.csv"))).resolves.toEqual(PAYLOAD);
    expect(uploadUrl).toBe("/api/parsers/upload");
  });
});
