import { describe, expect, it } from "vitest";
import { app } from "../index.js";
import { deployedRelease } from "./release.js";

describe("deployedRelease", () => {
  it("reports the deploy's commit SHA", () => {
    expect(deployedRelease({ SENTRY_RELEASE: "c6f8a6ccbe98aa88745fe832e5e8ee613d2f264b" })).toBe(
      "c6f8a6ccbe98aa88745fe832e5e8ee613d2f264b",
    );
    expect(deployedRelease({ SENTRY_RELEASE: " C6F8A6C " })).toBe("c6f8a6c");
  });

  it("reports null when there is no SHA, and never echoes anything else", () => {
    expect(deployedRelease({})).toBeNull();
    expect(deployedRelease({ SENTRY_RELEASE: "" })).toBeNull();
    expect(deployedRelease({ SENTRY_RELEASE: "release-2026-11-29" })).toBeNull();
    expect(deployedRelease({ SENTRY_RELEASE: "<script>" })).toBeNull();
    expect(deployedRelease({ SENTRY_RELEASE: 42 })).toBeNull();
  });
});

describe("GET /health", () => {
  it("carries the deployed commit so a QA run can say which API it tested", async () => {
    const response = await app.request("/health", {}, {
      SENTRY_RELEASE: "c6f8a6ccbe98aa88745fe832e5e8ee613d2f264b",
    } as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { status: "ok", service: "fitbud-api", release: "c6f8a6ccbe98aa88745fe832e5e8ee613d2f264b" },
    });
  });
});
