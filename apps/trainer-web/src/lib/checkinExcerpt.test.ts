import { describe, expect, it } from "vitest";
import { checkinExcerpt } from "./checkinExcerpt";

describe("checkinExcerpt", () => {
  it("prefers the client's notes, then the longest thing they wrote", () => {
    expect(
      checkinExcerpt({ notes: "  Slept badly\nall week ", fieldAnswers: { a: "Something much longer" } }),
    ).toBe("Slept badly all week");
    expect(
      checkinExcerpt({ fieldAnswers: { a: "Felt good", b: "Felt strong on squats", c: 4, d: true } }),
    ).toBe("Felt strong on squats");
  });

  it("never shows a choice's stored id, a number or a tick", () => {
    expect(checkinExcerpt({ fieldAnswers: { mood: "option_good", weight: 71.2, slept: true } })).toBeNull();
    expect(checkinExcerpt(null)).toBeNull();
  });

  it("cuts long text at a word", () => {
    const text = checkinExcerpt({ notes: "one two three four five" }, 12);
    expect(text).toBe("one two…");
  });
});
