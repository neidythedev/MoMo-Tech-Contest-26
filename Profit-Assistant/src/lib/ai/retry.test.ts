import { describe, expect, it, vi } from "vitest";
import { isTransientAiError, withRetry } from "./retry";

const overloaded = Object.assign(new Error("high demand"), { status: 503 });
const badRequest = Object.assign(new Error("invalid argument"), { status: 400 });
const noSleep = async () => {};

describe("isTransientAiError", () => {
  it("treats overload, rate limit and server errors as transient", () => {
    for (const status of [429, 500, 502, 503, 504]) {
      expect(isTransientAiError({ status })).toBe(true);
    }
  });

  it("treats request timeouts as transient", () => {
    expect(isTransientAiError(Object.assign(new Error("aborted"), { name: "AbortError" }))).toBe(true);
    expect(isTransientAiError(Object.assign(new Error("timeout"), { name: "TimeoutError" }))).toBe(
      true,
    );
  });

  it("does not retry client errors or unknown values", () => {
    expect(isTransientAiError(badRequest)).toBe(false);
    expect(isTransientAiError(new Error("no status"))).toBe(false);
    expect(isTransientAiError(null)).toBe(false);
  });
});

describe("withRetry", () => {
  it("retries transient errors until the task succeeds", async () => {
    const task = vi.fn().mockRejectedValueOnce(overloaded).mockResolvedValueOnce("ok");
    await expect(withRetry(task, { attempts: 3, baseDelayMs: 10, sleep: noSleep })).resolves.toBe(
      "ok",
    );
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("doubles the delay between attempts", async () => {
    const sleep = vi.fn(noSleep);
    const task = vi.fn().mockRejectedValue(overloaded);
    await expect(withRetry(task, { attempts: 3, baseDelayMs: 100, sleep })).rejects.toBe(
      overloaded,
    );
    expect(task).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[100], [200]]);
  });

  it("throws non-transient errors without retrying", async () => {
    const task = vi.fn().mockRejectedValue(badRequest);
    await expect(withRetry(task, { attempts: 3, baseDelayMs: 10, sleep: noSleep })).rejects.toBe(
      badRequest,
    );
    expect(task).toHaveBeenCalledTimes(1);
  });
});
