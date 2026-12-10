import { ApiClientError } from "@fitbud/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "../../lib/reportError";
import { verifyCodeError } from "./verifyCodeError";

vi.mock("../../lib/reportError", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/reportError")>()),
  reportError: vi.fn(),
}));

function apiError(status: number, code: string, message = "server detail") {
  return new ApiClientError({ status, code, message, requestId: "req-1" });
}

const INVALID = "That code didn't work. Check the latest message or tap Resend.";
const NETWORK = "Couldn't reach FitBud. Check your connection and try again.";

const FRIENDLY = "Something went wrong on our side. Try again.";

describe("verifyCodeError", () => {
  beforeEach(() => {
    vi.mocked(reportError).mockClear();
  });

  it("401 OTP_INVALID keeps the invalid-code copy", () => {
    expect(verifyCodeError(apiError(401, "OTP_INVALID"))).toBe(INVALID);
  });

  it("401 with another code does not claim the code was wrong", () => {
    const msg = verifyCodeError(apiError(401, "UNAUTHENTICATED"));
    expect(msg).toBe(FRIENDLY);
    expect(msg).not.toBe(INVALID);
  });

  it("429 asks to wait then resend", () => {
    expect(verifyCodeError(apiError(429, "RATE_LIMITED"))).toBe(
      "Too many tries. Wait a minute, then tap Resend.",
    );
  });

  it.each([500, 502, 503])("%i shows the friendly line, never the status or message, and reports it", (status) => {
    const err = apiError(status, "INTERNAL", "secret stack detail");
    const msg = verifyCodeError(err);
    expect(msg).toBe(FRIENDLY);
    expect(msg).not.toContain(String(status));
    expect(msg).not.toContain("secret");
    expect(reportError).toHaveBeenCalledWith("verifyCode", err);
  });

  it("network TypeError shows the connection copy", () => {
    expect(verifyCodeError(new TypeError("Network request failed"))).toBe(NETWORK);
  });

  it("timeout AbortError shows the connection copy", () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    expect(verifyCodeError(abort)).toBe(NETWORK);
  });

  it("a non-ApiClientError value shows the connection copy", () => {
    expect(verifyCodeError("boom")).toBe(NETWORK);
  });
});
