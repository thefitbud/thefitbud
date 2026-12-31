// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { helpClip } from "../../help/clips";
import { useTour } from "../../tour/tourStore";
import { HelpPage } from "./HelpPage";
import { HelpTopicPage } from "./HelpTopicPage";

vi.mock("../../lib/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/config")>()),
  useConfig: () => ({ config: { supportEmail: "support@example.test" }, loading: false, error: null, refresh: vi.fn() }),
}));

function TourState() {
  return <output data-testid="tour">{String(useTour())}</output>;
}

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TourState />
      <Routes>
        <Route path="/settings/help" element={<HelpPage />} />
        <Route path="/settings/help/:topic" element={<HelpTopicPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const video = () => document.querySelector("video")!;

describe("Help", () => {
  let play: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    play = vi.fn(async function (this: HTMLVideoElement) {
      this.dispatchEvent(new Event("play"));
    });
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Blob(["film"], { type: "video/mp4" }))),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("finds an answer and goes to it", async () => {
    open("/settings/help");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search help" }), {
      target: { value: "resend invite" },
    });
    const hits = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.includes("#"));
    expect(hits[0]?.getAttribute("href")).toBe("/settings/help/invite#expiry");
    fireEvent.click(hits[0]!);
    expect(await screen.findByRole("heading", { level: 1, name: "Add a client" })).toBeTruthy();
  });

  it("starts the tour from the top of the page", async () => {
    open("/settings/help");
    expect(screen.getByTestId("tour").textContent).toBe("null");
    fireEvent.click(screen.getByRole("button", { name: "Take the tour" }));
    await waitFor(() => expect(screen.getByTestId("tour").textContent).not.toBe("null"));
  });

  it("plays from the step that is pressed, and marks it", async () => {
    open("/settings/help/needs-attention");
    await waitFor(() => expect(video().getAttribute("src")).toMatch(/^blob:/));
    fireEvent(video(), new Event("loadedmetadata"));
    expect(play).not.toHaveBeenCalled();

    const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    fireEvent.click(within(steps[2]!).getByRole("button"));
    expect(video().currentTime).toBe(helpClip("resolve").marks[2]);
    expect(play).toHaveBeenCalledTimes(1);
    expect(steps.map((step) => step.className)).toEqual(["is-done", "is-done", "is-now", "", ""]);
  });

  it("remembers a press made before the video is here", async () => {
    open("/settings/help/needs-attention");
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    expect(play).not.toHaveBeenCalled();
    await waitFor(() => expect(video().getAttribute("src")).toMatch(/^blob:/));
    fireEvent(video(), new Event("loadedmetadata"));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("keeps the steps when there is no video to play", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { headers: { "Content-Type": "text/html" } })),
    );
    open("/settings/help/needs-attention");
    expect(await screen.findByText(/can’t play right now/)).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem")).toHaveLength(5);
  });

  it("opens Help itself for a topic that does not exist", () => {
    open("/settings/help/nothing-here");
    expect(screen.getByRole("heading", { level: 1, name: "Help" })).toBeTruthy();
  });
});
