// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endGreeting, greet } from "./greeting";
import { SignInCurtain } from "./SignInCurtain";

function motion(reduced: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
}

describe("SignInCurtain (D-WEB-51)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "performance"] });
    motion(false);
  });
  afterEach(() => {
    act(() => endGreeting());
    cleanup();
    document.getElementById("main")?.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function page(loading: boolean) {
    const main = document.createElement("main");
    main.id = "main";
    if (loading) main.innerHTML = '<div aria-busy="true"></div>';
    document.body.append(main);
    return main;
  }

  it("greets by first name after signing in, then makes way for the page", () => {
    page(false);
    render(<SignInCurtain />);
    expect(screen.queryByTestId("sign-in-curtain")).toBeNull();

    act(() => greet("Rahul Verma"));
    const curtain = screen.getByTestId("sign-in-curtain");
    expect(curtain.textContent).toBe("Welcome back, Rahul");
    expect(curtain.getAttribute("aria-hidden")).toBe("true");

    act(() => void vi.advanceTimersByTime(1250));
    expect(curtain.className).toContain("is-parting");
    act(() => void vi.advanceTimersByTime(700));
    expect(screen.queryByTestId("sign-in-curtain")).toBeNull();
  });

  it("waits for a page that is still loading, but not for ever", () => {
    page(true);
    render(<SignInCurtain />);
    act(() => greet("Rahul Verma"));
    act(() => void vi.advanceTimersByTime(1600));
    expect(screen.getByTestId("sign-in-curtain").className).not.toContain("is-parting");
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.getByTestId("sign-in-curtain").className).toContain("is-parting");
  });

  it("does not wait on the first pages, which are there at once", () => {
    const welcome = document.createElement("main");
    welcome.className = "welcome-shell";
    document.body.append(welcome);
    render(<SignInCurtain />);
    act(() => greet(null));
    act(() => void vi.advanceTimersByTime(1250));
    expect(screen.getByTestId("sign-in-curtain").className).toContain("is-parting");
    welcome.remove();
  });

  it("does not claim to know a trainer who has no name yet", () => {
    render(<SignInCurtain />);
    act(() => greet(null));
    expect(screen.getByTestId("sign-in-curtain").textContent).toBe("Welcome to FitBud");
  });

  it("stays away when the trainer asked for less motion", () => {
    motion(true);
    render(<SignInCurtain />);
    act(() => greet("Rahul Verma"));
    expect(screen.queryByTestId("sign-in-curtain")).toBeNull();
  });
});
