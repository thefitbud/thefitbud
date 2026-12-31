import { describe, expect, it } from "vitest";
import { storeLinks } from "./storeLinks";

describe("storeLinks", () => {
  it("points the live site at the real app and every other site at the staging app", () => {
    expect(storeLinks("app.thefitbud.com")).toEqual({
      apple: "https://apps.apple.com/app/id6830533558",
      google: "https://play.google.com/store/apps/details?id=com.thefitbud.mobile",
    });
    expect(storeLinks("app-staging.thefitbud.com")).toEqual({
      apple: "https://apps.apple.com/app/id6837745310",
      google: "https://play.google.com/store/apps/details?id=com.thefitbud.mobile.staging",
    });
  });
});
