/**
 * Time zone list (Z14-14, TR-20h): search by abbreviation, city and country,
 * the "Use phone's time zone" row, the saved toast and the no-match state.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Appearance } from "react-native";
import { themes } from "@fitbud/ui-mobile";
import { ThemeProvider } from "../../providers/ThemeProvider";
import { fireEvent, render, screen } from "../../test/render";
import { TimeZoneScreen } from "./TimeZoneScreen";

function renderList(onPick = vi.fn(), onBack = vi.fn(), current = "Asia/Kolkata") {
  render(
    <TimeZoneScreen current={current} onPick={onPick} onBack={onBack} returnDelayMs={0} />,
  );
  return { onPick, onBack };
}

function search(text: string) {
  fireEvent.change(screen.getByLabelText("Search city or time zone"), {
    target: { value: text },
  });
}

describe("TimeZoneScreen", () => {
  it("lists zones as city, readable name and UTC offset, with the phone row on top", () => {
    renderList();
    expect(screen.getByText("Use phone's time zone")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Kolkata, India Standard Time · UTC\+5:30$/ })).toBeTruthy();
    // The list is virtualised: only the first rows are mounted, not all ~425.
    expect(screen.queryByRole("button", { name: /^Ushuaia,/ })).toBeNull();
    search("London");
    expect(screen.getByRole("button", { name: /^London, Greenwich Mean Time/ })).toBeTruthy();
  });

  it("finds Kolkata by IST, by city and by country, and London by name", () => {
    renderList();
    search("IST");
    expect(screen.getByRole("button", { name: /^Kolkata,/ })).toBeTruthy();
    search("Kolkata");
    expect(screen.getByRole("button", { name: /^Kolkata,/ })).toBeTruthy();
    search("India");
    expect(screen.getByRole("button", { name: /^Kolkata,/ })).toBeTruthy();
    search("London");
    expect(screen.getByRole("button", { name: /^London,/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Kolkata,/ })).toBeNull();
  });

  it("says what to try when nothing matches", () => {
    renderList();
    search("Lakeview");
    expect(screen.getByText("No time zone matches “Lakeview”")).toBeTruthy();
    expect(screen.getByText(/Try the nearest big city/)).toBeTruthy();
  });

  it("saves the pick, shows the toast with the offset and returns", async () => {
    const { onPick, onBack } = renderList();
    fireEvent.click(screen.getByRole("button", { name: /^Dubai,/ }));
    expect(onPick).toHaveBeenCalledWith("Asia/Dubai");
    expect(await screen.findByText("Time zone set to Dubai · UTC+4:00")).toBeTruthy();
    await vi.waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  });

  it("a zone outside the curated cities can be found and saved", () => {
    const { onPick } = renderList();
    search("Ushuaia");
    fireEvent.click(screen.getByRole("button", { name: /^Ushuaia,/ }));
    expect(onPick).toHaveBeenCalledWith("America/Argentina/Ushuaia");
  });

  it("finds a zone by its raw IANA id", () => {
    const { onPick } = renderList();
    search("Pacific/Chatham");
    fireEvent.click(screen.getByRole("button", { name: /^Chatham,/ }));
    expect(onPick).toHaveBeenCalledWith("Pacific/Chatham");
  });

  it("shows no success toast and returns when the save fails", async () => {
    const onPick = vi.fn().mockResolvedValue(false);
    const { onBack } = renderList(onPick);
    fireEvent.click(screen.getByRole("button", { name: /^Dubai,/ }));
    await vi.waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Time zone set to/)).toBeNull();
  });

  it("any zone can be picked, not only the phone's", () => {
    const { onPick } = renderList();
    search("new york");
    fireEvent.click(screen.getByRole("button", { name: /^New York,/ }));
    expect(onPick).toHaveBeenCalledWith("America/New_York");
  });

  it("a zone the platform cannot format still lists, without an offset, and can be saved", () => {
    const RealFormat = Intl.DateTimeFormat;
    const guarded = function (this: unknown, locales?: unknown, options?: { timeZone?: string }) {
      if (options?.timeZone === "Pacific/Kiritimati") throw new RangeError("Invalid time zone");
      return new RealFormat(locales as string, options as Intl.DateTimeFormatOptions);
    } as unknown as typeof Intl.DateTimeFormat;
    guarded.supportedLocalesOf = RealFormat.supportedLocalesOf;
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(guarded);
    try {
      const { onPick } = renderList();
      search("Kiritimati");
      const row = screen.getByRole("button", { name: /^Kiritimati,/ });
      expect(row.getAttribute("aria-label") ?? row.textContent).not.toMatch(/UTC/);
      fireEvent.click(row);
      expect(onPick).toHaveBeenCalledWith("Pacific/Kiritimati");
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("TimeZoneScreen theme scope", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders the page and rows with dark tokens when the system scheme is dark", () => {
    vi.spyOn(Appearance, "getColorScheme").mockReturnValue("dark");
    render(
      <ThemeProvider>
        <TimeZoneScreen current="Asia/Kolkata" onPick={vi.fn()} onBack={vi.fn()} />
      </ThemeProvider>,
    );
    const rgb = (hex: string) => {
      const n = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
      return `rgba(${n(1)}, ${n(3)}, ${n(5)}, 1.00)`;
    };
    const style = (el: HTMLElement, prop: string) =>
      window.getComputedStyle(el).getPropertyValue(prop);
    expect(style(screen.getByTestId("time-zone"), "background-color")).toBe(
      rgb(themes.dark.colors.mast),
    );
    expect(style(screen.getByText("Kolkata"), "color")).toBe(rgb(themes.dark.colors.ink));
  });
});
