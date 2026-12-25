import { describe, expect, it } from "vitest";
import { clientTone, clientToneClass } from "./avatar";

describe("client initials colour", () => {
  it("is stable for a person whatever the casing or stray spaces", () => {
    expect(clientTone("Rohan Mehta")).toBe(clientTone(" rohan mehta "));
  });

  it("always lands on one of the six kit pairs", () => {
    for (const name of ["", "A", "Priya Nair", "आशा", "Farhan Qureshi", "Zoë"]) {
      expect(clientTone(name)).toBeGreaterThanOrEqual(1);
      expect(clientTone(name)).toBeLessThanOrEqual(6);
      expect(clientToneClass(name)).toMatch(/^ui-av[1-6]$/);
    }
  });

  it("spreads a real roster over several colours", () => {
    const names = ["Rohan Mehta", "Farhan Qureshi", "Imran Sheikh", "Ishita Banerjee", "Pooja Agarwal", "Deepak Nair", "Arjun Kapoor", "Neha Reddy", "Priya Nair", "Meera Iyer"];
    expect(new Set(names.map(clientTone)).size).toBeGreaterThanOrEqual(4);
  });
});
