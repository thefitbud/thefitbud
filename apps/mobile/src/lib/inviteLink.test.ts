import { describe, expect, it } from "vitest";
import { inviteParamsFromUrl } from "./inviteLink";

describe("inviteParamsFromUrl", () => {
  it("reads fitbud://invite/TOKEN", () => {
    expect(inviteParamsFromUrl("fitbud://invite/fitbud-demo-anita-invite-pending")).toEqual({
      token: "fitbud-demo-anita-invite-pending",
      email: null,
    });
  });

  it("reads fitbud://i/TOKEN", () => {
    expect(inviteParamsFromUrl("fitbud://i/fitbud-demo-anita-invite-pending")).toEqual({
      token: "fitbud-demo-anita-invite-pending",
      email: null,
    });
  });

  it("reads fitbud://?invite=T&email=E", () => {
    expect(
      inviteParamsFromUrl(
        "fitbud://?invite=fitbud-demo-anita-invite-pending&email=anita.invite%40demo.fitbud.test",
      ),
    ).toEqual({
      token: "fitbud-demo-anita-invite-pending",
      email: "anita.invite@demo.fitbud.test",
    });
  });

  it("reads https://<app host>/i/T", () => {
    expect(
      inviteParamsFromUrl("https://app.thefitbud.com/i/fitbud-demo-anita-invite-pending"),
    ).toEqual({
      token: "fitbud-demo-anita-invite-pending",
      email: null,
    });
  });

  it("keeps email on a custom-scheme invite path", () => {
    expect(
      inviteParamsFromUrl(
        "fitbud://invite/fitbud-demo-anita-invite-pending?email=anita.invite%40demo.fitbud.test",
      ),
    ).toEqual({
      token: "fitbud-demo-anita-invite-pending",
      email: "anita.invite@demo.fitbud.test",
    });
  });

  it("returns empty for a non-invite URL", () => {
    expect(inviteParamsFromUrl("fitbud://today/self")).toEqual({
      token: null,
      email: null,
    });
  });
});
