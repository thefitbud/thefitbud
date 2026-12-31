import { afterEach, describe, expect, it, vi } from "vitest";
import { Platform } from "react-native";
import { themes } from "@fitbud/ui-mobile";
import { switchColors } from "./switchColors";

const light = themes.light.colors;
const dark = themes.dark.colors;

function onPlatform(os: "ios" | "android") {
  vi.spyOn(Platform, "OS", "get").mockReturnValue(os as never);
}

describe("switchColors", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is navy with a white knob in light on both phones", () => {
    for (const os of ["ios", "android"] as const) {
      onPlatform(os);
      const on = switchColors(light, true);
      expect(on.trackColor?.true).toBe(light.solid);
      expect(on.thumbColor).toBe(light.white);
    }
  });

  it("is white with a navy knob on a dark iPhone, where the knob stays inside", () => {
    onPlatform("ios");
    const on = switchColors(dark, true);
    expect(on.trackColor?.true).toBe(dark.solid);
    expect(on.thumbColor).toBe(dark.onSolid);
  });

  it("keeps the knob visible on a dark Android card, on and off", () => {
    onPlatform("android");
    const on = switchColors(dark, true);
    const off = switchColors(dark, false);
    expect(on.thumbColor).toBe(dark.solid);
    expect(on.trackColor?.true).not.toBe(on.thumbColor);
    expect(off.thumbColor).not.toBe(on.thumbColor);
    expect(off.trackColor?.false).not.toBe(on.trackColor?.true);
  });
});
