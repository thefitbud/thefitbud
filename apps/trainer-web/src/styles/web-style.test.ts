import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as kit from "../components/ui";

const guide = readFileSync(path.join(__dirname, "../../../../docs/design/WEB-STYLE.md"), "utf8");
const css = readFileSync(path.join(__dirname, "tokens.css"), "utf8");

/** The first value of a token: the desktop one, before any media query. */
const token = (name: string) => css.match(new RegExp(`\\s${name}:\\s*([^;]+);`))?.[1]?.trim();

/** `| `--token` | cell | cell |` rows of one section. */
function rows(section: string): string[][] {
  const text = guide.split(/^## /m).find((part) => part.startsWith(section)) ?? "";
  return [...text.matchAll(/^\| `(--[\w-]+)` \|(.+)\|$/gm)].map((row) => [
    row[1]!,
    ...row[2]!.split("|").map((cell) => cell.replaceAll("`", "").trim()),
  ]);
}

describe("docs/design/WEB-STYLE.md says what tokens.css does", () => {
  it.each([...rows("Colour"), ...rows("Space")])("%s is %s", (name, value) => {
    expect(token(name!)).toBe(value);
  });

  it.each(rows("Type"))("%s is %s, weight %s", (name, size, weight) => {
    expect(token(name!)).toBe(`${weight} ${size} var(--font-family)`);
  });

  it("reads every table it checks", () => {
    expect(rows("Colour").length).toBeGreaterThanOrEqual(12);
    expect(rows("Type")).toHaveLength(8);
    expect(rows("Space").length).toBeGreaterThanOrEqual(7);
  });

  it("names only tokens that exist", () => {
    for (const [, name] of guide.matchAll(/`(--[\w-]+)`/g)) {
      expect(token(name!), name).toBeDefined();
    }
  });

  it("names only shared parts that exist", () => {
    const table = guide.split("## Which part to use")[1]!.split("Rules that go")[0]!;
    const parts = [...table.matchAll(/`([A-Z]\w+)`/g)].map((match) => match[1]!);
    expect(parts.length).toBeGreaterThan(12);
    // FilterDropdown is shared too, one folder up.
    for (const part of parts.filter((name) => name !== "FilterDropdown")) expect(kit, part).toHaveProperty(part);
  });
});
