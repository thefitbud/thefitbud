import { describe, expect, it } from "vitest";
import {
  MIN_RATIO,
  contrastRatio,
  measurePairs,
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
  ["tickDone", "card", "graphic"],
  ["track", "fill2", "graphic"],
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
];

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
