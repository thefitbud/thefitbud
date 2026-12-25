import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async (load) => {
  const rn = await load<typeof import("react-native")>();
  return {
    ...rn,
    Platform: { ...rn.Platform, OS: "android" },
    StatusBar: { currentHeight: 40 },
  };
});

const { ModalPages, SafeArea, androidTopInset } = await import("./SafeArea");

const top = (id: string) =>
  getComputedStyle(screen.getByTestId(id)).paddingTop || "0px";

describe("SafeArea on Android", () => {
  it("clears the status bar once, however deep the pages nest", () => {
    render(
      <SafeArea testID="page">
        <SafeArea testID="inner" />
      </SafeArea>,
    );
    expect(androidTopInset).toBe(40);
    expect(top("page")).toBe("40px");
    expect(top("inner")).toBe("0px");
  });

  it("adds nothing in a full-screen modal, which already opens below the bar", () => {
    render(
      <ModalPages>
        <SafeArea testID="modal-page" />
      </ModalPages>,
    );
    expect(top("modal-page")).toBe("0px");
  });
});
