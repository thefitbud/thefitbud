import { describe, expect, it } from "vitest";
import { coachFirstName, inviteFormErrors, mobileDigits, mobileText } from "./inviteForm";

const full = { name: "Meera Iyer", mobile: "9876543210", email: "meera@example.com", password: "Str0ng-enough" };

describe("invite form", () => {
  it.each([
    ["98765 43210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["09876543210", "9876543210"],
    // A number that starts with 91 is a number, not a country code.
    ["91234 56789", "9123456789"],
    ["91234 567890", "9123456789"],
    ["", ""],
  ])("%s becomes the ten digits", (typed, digits) => {
    expect(mobileDigits(typed)).toBe(digits);
  });

  it("shows the number in two groups", () => {
    expect(mobileText("98765")).toBe("98765");
    expect(mobileText("9876543210")).toBe("98765 43210");
  });

  it("asks for a name, a whole number, an email and eight characters", () => {
    expect(inviteFormErrors(full)).toEqual({});
    expect(inviteFormErrors({ ...full, mobile: "" })).toEqual({});
    expect(Object.keys(inviteFormErrors({ name: " ", mobile: "98765", email: "meera", password: "short" }))).toEqual([
      "name",
      "mobile",
      "email",
      "password",
    ]);
  });

  it("names the coach by first name, or not at all", () => {
    expect(coachFirstName("Rahul Verma")).toBe("Rahul");
    expect(coachFirstName("  ")).toBeNull();
    expect(coachFirstName(null)).toBeNull();
  });
});
