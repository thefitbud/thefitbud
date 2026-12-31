import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import banned from "../../../../docs/spec/banned-strings.json";
import { helpClip } from "./clips";
import { HELP_TOPICS, helpHref, searchHelp } from "./topics";

const texts = HELP_TOPICS.flatMap((topic) => [
  topic.title,
  topic.summary,
  ...(topic.steps ?? []),
  ...topic.answers.flatMap((answer) => [answer.q, ...answer.a]),
]);

describe("the handbook", () => {
  it("has one address for each topic and each answer", () => {
    const ids = HELP_TOPICS.map((topic) => topic.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const topic of HELP_TOPICS) {
      const answers = topic.answers.map((answer) => answer.id);
      expect(new Set(answers).size, topic.id).toBe(answers.length);
    }
  });

  it("closes every bold name", () => {
    for (const text of texts) expect(text.split("**").length % 2, text).toBe(1);
  });

  it("uses no banned words", () => {
    const rules = banned.patterns.filter((rule) => rule.severity === "error" && rule.scope !== "mobile");
    expect(rules.length).toBeGreaterThan(5);
    for (const rule of rules) {
      const pattern = new RegExp(rule.regex, rule.flags);
      for (const text of texts) expect(pattern.test(text), `${rule.id}: ${text}`).toBe(false);
    }
  });

  it("has a moment in the video for every step, and the files are there", () => {
    const filmed = HELP_TOPICS.filter((topic) => topic.clip);
    expect(filmed).toHaveLength(5);
    for (const topic of filmed) {
      const clip = helpClip(topic.clip!);
      expect(clip.marks, topic.id).toHaveLength(topic.steps!.length);
      expect([...clip.marks].sort((a, b) => a - b)).toEqual(clip.marks);
      expect(clip.marks.at(-1)!).toBeLessThan(clip.seconds);
      for (const file of [clip.src, clip.poster]) {
        expect(existsSync(path.join(__dirname, "../../public", file)), file).toBe(true);
      }
    }
  });
});

describe("searching it", () => {
  const top = (query: string) => {
    const hit = searchHelp(query)[0];
    return hit ? helpHref(hit.topic, hit.answer) : null;
  };

  it.each([
    ["resend invite", "/settings/help/invite#expiry"],
    ["how do I pause a client", "/settings/help/pause-end#pause"],
    ["rpe", "/settings/help/set-up#rpe"],
    ["quiet hours", "/settings/help/notifications"],
    ["noted", "/settings/help/needs-attention#noted"],
    ["upi", "/settings/help/payments#collect"],
  ])("finds %s", (query, href) => {
    expect(top(query)).toBe(href);
  });

  it("says nothing for small words and for what is not in it", () => {
    expect(searchHelp("how do I")).toEqual([]);
    expect(searchHelp("spaceship")).toEqual([]);
  });
});
