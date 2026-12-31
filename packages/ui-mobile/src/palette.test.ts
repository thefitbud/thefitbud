import { describe, expect, it } from "vitest";
import {
  MIN_RATIO,
  contrastRatio,
  measurePairs,
  parseColor,
  sideLabel,
  type PairKind,
} from "@fitbud/tokens/contrast";
import { mobileDarkColors, mobileLightColors, type ColorToken } from "./palette.js";

const SCHEMES = { light: mobileLightColors, dark: mobileDarkColors } as const;

/** Pairs the mobile design adds to the shared list. */
const MOBILE_PAIRS: ReadonlyArray<[ColorToken, ColorToken, PairKind]> = [
  ["onSolid", "solid", "text"],
  ["ink", "mast", "text"],
  ["ink3", "mast", "text"],
  ["brand", "mast", "text"],
  ["ink", "mastBtn", "graphic"],
  ["ink3", "fill2", "text"],
  ["onDay", "day", "text"],
  ["dayMark", "day", "graphic"],
  ["dayLive", "day", "graphic"],
  ["dayMissed", "day", "graphic"],
  ["coral", "card", "graphic"],
  ["coral", "mast", "graphic"],
  ["coral", "heroB", "graphic"],
  ["tickDone", "card", "graphic"],
  ["track", "fill2", "graphic"],
  ["ghost", "card", "text"],
  ["ink", "current", "text"],
  ["ink3", "current", "text"],
  ["currentEdge", "card", "graphic"],
  ["ink", "input", "text"],
  ["ink3", "input", "text"],
  ["ink", "inset", "text"],
  ["ink3", "inset", "text"],
  ["brand", "inset", "text"],
  ["ink", "stepper", "text"],
  ["onStepper", "stepperBtn", "text"],
  ["heroSub", "heroB", "text"],
  ["heroSub", "heroA", "text"],
  ["heroFg", "heroA", "text"],
  ["crit", "bg", "text"],
  ["brand", "bg", "text"],
  ["ink3", "brandTint", "text"],
  ["ink2", "fill2", "text"],
  ["brandInk", "fill2", "text"],
];

/** OKLCH follows what an eye calls purple better than RGB or HSL does. */
function oklch(value: string): { light: number; chroma: number; hue: number } {
  const { r, g, b } = parseColor(/^[\d,]+$/.test(value) ? `rgb(${value})` : value);
  const lin = (c: number) =>
    c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    light: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(x, y),
    hue: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
  };
}

/** Violet to magenta with enough colour to be seen: a pale tint needs less of it. */
function isPurple(value: string): boolean {
  const { light, chroma, hue } = oklch(value);
  return hue > 265 && hue < 345 && chroma > (light > 0.85 ? 0.02 : 0.055);
}

describe("no purple (owner, 31 Dec 2026)", () => {
  it("knows the purples this app used to have", () => {
    const was = ["#4527C6", "#1A1248", "#EDEAFF", "#DDD7FF", "#B9A7FF", "#322568", "#342E57", "#6245D9"];
    expect(was.filter((value) => !isPurple(value))).toEqual([]);
  });

  it("lets navy-black, the greys, coral, red and green through", () => {
    const now = ["#17122E", "#E6E5EA", "#4B4A62", "#FF587D", "#C62839", "#08755E"];
    expect(now.filter(isPurple)).toEqual([]);
  });

  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme} has none`, () => {
      const purple = Object.entries(SCHEMES[scheme]).filter(([, value]) => isPurple(value));
      expect(purple).toEqual([]);
    });
  }
});

for (const scheme of ["light", "dark"] as const) {
  const tokens = SCHEMES[scheme];
  describe(`mobile palette contrast, ${scheme}`, () => {
    for (const r of measurePairs(scheme, tokens)) {
      it(`${sideLabel(r.fg)} on ${sideLabel(r.bg)} is at least ${r.min}:1`, () => {
        expect(r.ratio).toBeGreaterThanOrEqual(r.min);
      });
    }
    for (const [fg, bg, kind] of MOBILE_PAIRS) {
      it(`${fg} on ${bg} is at least ${MIN_RATIO[kind]}:1`, () => {
        expect(contrastRatio(tokens[fg], tokens[bg], tokens.bg)).toBeGreaterThanOrEqual(
          MIN_RATIO[kind],
        );
      });
    }
  });
}
