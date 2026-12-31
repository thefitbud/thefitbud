import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Colours come from `useTheme()`. This keeps the retired purple from coming back
 * as a literal in a screen (D-MFX1-52); the palette itself is checked in
 * `packages/ui-mobile/src/palette.test.ts`.
 */
const SRC = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Blue leads and green trails: violet, lavender and the greys tinted with them. */
function isPurple(r: number, g: number, b: number): boolean {
  return b - g > 5 && r > g && b > r;
}

const HEX = /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const RGB = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/gi;

function purples(text: string): string[] {
  const hex = [...text.matchAll(HEX)].filter(([, digits]) => {
    const full = digits!.length === 3 ? digits!.replace(/./g, "$&$&") : digits!;
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16));
    return isPurple(r!, g!, b!);
  });
  const rgb = [...text.matchAll(RGB)].filter(([, r, g, b]) =>
    isPurple(Number(r), Number(g), Number(b)),
  );
  return [...hex, ...rgb].map(([literal]) => literal);
}

describe("no purple written into a screen", () => {
  it("knows the purples this app used to have", () => {
    const was = ["#5B3DF5", "#4527C6", "#3A1D9A", "#1A1248", "#E7E5F2", "#F2F1F7", "rgba(69, 39, 198, 0.2)"];
    expect(was.filter((value) => purples(value).length === 0)).toEqual([]);
  });

  it("finds none in the app's source", () => {
    const found = sources(SRC).flatMap((path) =>
      purples(readFileSync(path, "utf8")).map((value) => `${relative(SRC, path)} ${value}`),
    );
    expect(found).toEqual([]);
  });

  it("finds none in the launch screen and system bars", () => {
    expect(purples(readFileSync(join(SRC, "../app.json"), "utf8"))).toEqual([]);
  });
});
