import { describe, expect, it } from "vitest";
import { ageBand, bandAgeAnswer, clientNames, isContactQuestion, maskContacts, maskPayload } from "./pii.js";
import { formatDay, formatDayTime } from "./time.js";

describe("maskContacts", () => {
  it.each([
    ["mail me at rohan.mehta+gym@gmail.co.in today", "mail me at [email hidden] today"],
    ["call 9876543210", "call [phone hidden]"],
    ["call 98765 43210.", "call [phone hidden]."],
    ["WhatsApp +91 98765-43210 or 09876543210", "WhatsApp [phone hidden] or [phone hidden]"],
    ["wa.me/919876543210", "wa.me/[phone hidden]"],
    ["UK number +44 7700 900123", "UK number [phone hidden]"],
  ])("hides %s", (input, output) => expect(maskContacts(input)).toBe(output));

  it.each([
    "3 x 10 at 60 kg, then 8 8 8 10 10 12",
    "Fri 2026-12-25 08:25",
    "2026-12-25 to 2026-12-31",
    "walked 9800 steps, 1745 kcal, 101 g protein",
    "+2 kg since 14 Dec 2026",
    "order 1234567890",
  ])("leaves coaching text alone: %s", (text) => expect(maskContacts(text)).toBe(text));

  it("reaches nested text and keeps ids and page markers exact", () => {
    const id = "98765432-1098-4765-8432-109876543210";
    expect(
      maskPayload({ items: [{ id, checkinId: id, note: "ring 9876543210", tags: ["a@b.co"] }], nextCursor: "9876543210" }),
    ).toEqual({
      items: [{ id, checkinId: id, note: "ring [phone hidden]", tags: ["[email hidden]"] }],
      nextCursor: "9876543210",
    });
  });

  it("keeps inviteUrl exact so path tokens are not phone-masked", () => {
    const inviteUrl = "https://app.thefitbud.com/invite/98765432109876543210abcdef";
    expect(maskPayload({ inviteUrl, note: "mail a@b.co" })).toEqual({
      inviteUrl,
      note: "mail [email hidden]",
    });
  });

  it("stays fast on long text", () => {
    const started = performance.now();
    maskContacts("a".repeat(10_000) + " " + "1 ".repeat(5_000) + "+".repeat(5_000));
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe("isContactQuestion", () => {
  it.each(["Email", "Your e-mail ID", "Phone number", "Mobile", "Mobile no.", "WhatsApp number", "Whats app", "Home address",
    "Emergency contact", "Date of birth", "DOB", "Birthday", "Full name", "Name", "PIN code"])("drops %s", (label) => {
    expect(isContactQuestion(label)).toBe(true);
  });
  it.each(["Goals", "Injuries or pain", "Medical conditions", "Medications", "Equipment you have", "Days you can train", "Diet",
    "Any contact sports?", "How mobile are your hips?", "Name one habit you want to keep", "Sleep"])("keeps %s", (label) => {
    expect(isContactQuestion(label)).toBe(false);
  });
});

describe("clientNames", () => {
  const names = (...people: Array<[string | null, string | null]>) => [
    ...clientNames(new Map(people.map(([trainerSetName, profileName], i) => [String(i), { trainerSetName, profileName }]))).values(),
  ];
  it("uses the trainer's name, else the first name", () => {
    expect(names([null, "Rohan Mehta"], ["Fatty Fatima gym", "Fatima Khan"])).toEqual(["Rohan", "Fatty Fatima gym"]);
  });
  it("tells two clients with one first name apart, with as little as it takes", () => {
    expect(names([null, "Priya Sharma"], [null, "Priya Kapoor"], [null, "Arun Rao"])).toEqual(["Priya S.", "Priya K.", "Arun"]);
    expect(names([null, "Priya Sharma"], [null, "priya Singh"])).toEqual(["Priya Sh.", "priya Si."]);
    expect(names([null, "Priya"], [null, "Priya Singh"])).toEqual(["Priya", "Priya S."]);
  });
  it("never spells out a last name, and numbers people it cannot tell apart", () => {
    expect(names([null, "Priya Sharma"], [null, "Priya Sharma"])).toEqual(["Priya Sha. (1)", "Priya Sha. (2)"]);
    expect(names([null, "Priya Rao"], [null, "Priya Raodeo"])).toEqual(["Priya Ra.", "Priya Rao."]);
    expect(names([null, "Priya"], [null, "priya"], ["Priya", "Asha Rao"])).toEqual(["Priya (1)", "priya (2)", "Priya (3)"]);
    expect(names([null, "Asha K."], [null, "Asha K"])).toEqual(["Asha K. (1)", "Asha K. (2)"]);
  });
  it("keeps the next word when the first is an initial or a title", () => {
    expect(names([null, "S. Rajan"], [null, "K Srinivas Rao"], [null, "Dr Meera Iyer"])).toEqual(["S. Rajan", "K Srinivas", "Dr Meera"]);
  });
  it("never uses an email or a phone number as a name", () => {
    expect(names([null, "rohan@example.com"], ["9876543210", "Asha Rao"], [null, null])).toEqual(["Client (1)", "Asha", "Client (2)"]);
  });
});

it("gives an age band, never an age", () => {
  expect([null, 15, 18, 29, 30, 39, 67, 81].map(ageBand)).toEqual([
    null, "under 18", "18-29", "18-29", "30-39", "30-39", "60-69", "80 or over",
  ]);
});

it("bands an age asked for in the trainer's own form", () => {
  expect(bandAgeAnswer("Age", "34")).toBe("30-39");
  expect(bandAgeAnswer("How old are you?", "34 years")).toBe("30-39");
  expect(bandAgeAnswer("Average steps", "34")).toBe("34");
  expect(bandAgeAnswer("Training age (years)", "3")).toBe("3");
});

it("writes dates with their weekday, in the client's own time", () => {
  expect(formatDay("2026-12-25")).toBe("Fri 2026-12-25");
  expect(formatDayTime("2026-12-25T20:55:00.000Z", "Asia/Kolkata")).toBe("Sat 2026-12-26 02:25");
  expect(formatDayTime("2026-12-25T20:55:00.000Z", "Europe/London")).toBe("Fri 2026-12-25 20:55");
});
