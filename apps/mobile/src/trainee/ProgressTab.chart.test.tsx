/**
 * Z11b-6: the pure chart helpers behind the Progress tab.
 * `.test.tsx` because ProgressTab imports react-native (render project).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

const {
  checkMeasurementValue,
  clampMarkerLeft,
  monthTickPoints,
  monthTickTextAnchor,
  weightSeriesLast12Weeks,
} = await import("./ProgressTab");

describe("clampMarkerLeft", () => {
  it("centres the pill on the marker when there is room", () => {
    expect(clampMarkerLeft(160, 100, 329)).toBe(110);
  });
  it("never goes past the left edge", () => {
    expect(clampMarkerLeft(8, 180, 329)).toBe(0);
  });
  it("never goes past the right edge", () => {
    expect(clampMarkerLeft(320, 180, 329)).toBe(149);
  });
  it("stays at 0 when the pill is wider than the chart", () => {
    expect(clampMarkerLeft(100, 400, 329)).toBe(0);
  });
  it("before measuring, only keeps off the left edge", () => {
    expect(clampMarkerLeft(0, 0, 329)).toBe(0);
  });
});

describe("monthTickTextAnchor", () => {
  it("insets the first and last labels so Aug is not clipped as ug", () => {
    expect(monthTickTextAnchor(0, 3)).toBe("start");
    expect(monthTickTextAnchor(1, 3)).toBe("middle");
    expect(monthTickTextAnchor(2, 3)).toBe("end");
  });
  it("a single label starts at the left edge", () => {
    expect(monthTickTextAnchor(0, 1)).toBe("start");
  });
});

describe("monthTickPoints", () => {
  it("returns the first point of each distinct month", () => {
    const pts = [
      { date: "2026-10-02" },
      { date: "2026-10-09" },
      { date: "2026-10-30" },
    ];
    expect(monthTickPoints(pts)).toEqual([{ date: "2026-10-02" }]);
  });
  it("labels each month once across a boundary", () => {
    const pts = [
      { date: "2026-09-25" },
      { date: "2026-10-02" },
      { date: "2026-10-09" },
      { date: "2026-11-03" },
    ];
    expect(monthTickPoints(pts).map((p) => p.date)).toEqual([
      "2026-09-25",
      "2026-10-02",
      "2026-11-03",
    ]);
  });
});

describe("weightSeriesLast12Weeks", () => {
  it("keeps the last reading of each civil day", () => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 3);
    const ymd = d.toISOString().slice(0, 10);
    const m = (t: string, value: number) =>
      ({ type: "body_weight_kg", value, observedAt: `${ymd}T${t}:00.000Z` }) as never;
    const series = weightSeriesLast12Weeks(
      [m("15:30", 81), m("02:42", 82)],
      "UTC",
    );
    expect(series).toEqual([{ date: ymd, value: 81 }]);
  });
});

const { formatChartTick, weightChartBox } = await import("./ProgressTab");

describe("formatChartTick", () => {
  it("shows the full value: whole numbers bare, halves with one decimal", () => {
    expect(formatChartTick(77)).toBe("77");
    expect(formatChartTick(76.5)).toBe("76.5");
    expect(formatChartTick(76.04)).toBe("76");
    expect(formatChartTick(100.25)).toBe("100.3");
  });
});

describe("weightChartBox (Z14-9)", () => {
  const labels = ["104.5", "98", "91.5"];
  for (const width of [320 - 32, 360 - 32, 393 - 32, 430 - 32]) {
    it(`keeps every y label inside the SVG at ${width} pt`, () => {
      const box = weightChartBox(width, labels);
      // Labels are right-aligned at labelX; their left edge stays right of the plot.
      expect(box.labelX).toBeLessThanOrEqual(width);
      expect(box.labelLeft).toBeGreaterThanOrEqual(box.plotRight);
      expect(box.plotWidth).toBeGreaterThan(150);
      expect(box.plotRight).toBeLessThan(width);
    });
  }
  it("reserves more room for longer labels", () => {
    expect(weightChartBox(300, ["100.5"]).padRight).toBeGreaterThan(weightChartBox(300, ["77"]).padRight);
  });
});

describe("checkMeasurementValue (D-MFX1-7)", () => {
  it("rejects weights outside 20-300 kg", () => {
    expect(checkMeasurementValue("body_weight_kg", 19, 80).kind).toBe("reject");
    expect(checkMeasurementValue("body_weight_kg", 301, 80).kind).toBe("reject");
    expect(checkMeasurementValue("body_weight_kg", 1000, null).kind).toBe("reject");
  });
  it("rejects measurements outside 10-250 cm", () => {
    expect(checkMeasurementValue("waist_cm", 9, 80).kind).toBe("reject");
    expect(checkMeasurementValue("waist_cm", 251, 80).kind).toBe("reject");
  });
  it("confirms a jump over max(10, 15%) and accepts a normal change", () => {
    expect(checkMeasurementValue("body_weight_kg", 100, 80).kind).toBe("confirm");
    expect(checkMeasurementValue("body_weight_kg", 79, 80).kind).toBe("ok");
    expect(checkMeasurementValue("body_weight_kg", 180, 150).kind).toBe("confirm");
    expect(checkMeasurementValue("body_weight_kg", 170, 160).kind).toBe("ok");
    expect(checkMeasurementValue("waist_cm", 100, 80).kind).toBe("confirm");
  });
  it("confirms a first weigh-in outside 30-250 kg only", () => {
    expect(checkMeasurementValue("body_weight_kg", 25, null).kind).toBe("confirm");
    expect(checkMeasurementValue("body_weight_kg", 70, null).kind).toBe("ok");
  });
});
