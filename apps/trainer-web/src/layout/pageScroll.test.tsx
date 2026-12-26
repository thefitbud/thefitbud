/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { previousPath, resetVisits, useBackTo, usePageScroll } from "./pageScroll";

let height = 2000;

function Frame() {
  usePageScroll();
  const navigate = useNavigate();
  return (
    <>
      <main id="main">
        <Routes>
          <Route
            path="/clients"
            element={
              <>
                <h1>Clients</h1>
                <Link to="/clients?status=active">Filter</Link>
                <Link to="/clients/1">Open</Link>
              </>
            }
          />
          <Route path="/clients/1" element={<Client />} />
        </Routes>
      </main>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

function Client() {
  const back = useBackTo("/clients");
  return (
    <Link to="/clients" onClick={back}>
      Back to clients
    </Link>
  );
}

function open(path = "/clients") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Frame />
    </MemoryRouter>,
  );
  const main = document.getElementById("main")!;
  Object.defineProperty(main, "scrollHeight", { configurable: true, get: () => height });
  Object.defineProperty(main, "clientHeight", { configurable: true, get: () => 800 });
  return main;
}

function scrollTo(main: HTMLElement, top: number) {
  main.scrollTop = top;
  main.dispatchEvent(new Event("scroll"));
}

const nextFrames = () => act(() => new Promise((done) => setTimeout(done, 60)));

describe("page scroll", () => {
  beforeEach(() => {
    height = 2000;
    sessionStorage.clear();
    resetVisits();
  });
  afterEach(cleanup);

  it("starts a page the trainer opens at the top", () => {
    const main = open();
    scrollTo(main, 500);
    fireEvent.click(screen.getByText("Open"));
    expect(main.scrollTop).toBe(0);
  });

  it("opens at the top when an address is loaded afresh, whatever page the tab began on", async () => {
    scrollTo(open(), 900);
    cleanup();
    resetVisits(); // A new document: only sessionStorage is left.
    const main = open("/clients/1");
    await nextFrames();
    expect(main.scrollTop).toBe(0);
    expect(previousPath()).toBeNull();
  });

  it("keeps the place when the same page is reloaded", async () => {
    scrollTo(open(), 900);
    cleanup();
    resetVisits();
    const main = open();
    await nextFrames();
    expect(main.scrollTop).toBe(900);
  });

  it("moves nothing when only the filter changes", () => {
    const main = open();
    scrollTo(main, 500);
    fireEvent.click(screen.getByText("Filter"));
    expect(main.scrollTop).toBe(500);
  });

  it("puts Back where the trainer was, once the page is tall enough again", async () => {
    const main = open();
    fireEvent.click(screen.getByText("Filter"));
    scrollTo(main, 700);
    fireEvent.click(screen.getByText("Open"));
    height = 900; // the list is still loading
    fireEvent.click(screen.getByText("Browser back"));
    main.dispatchEvent(new Event("scroll")); // the browser clamps the short page
    await nextFrames();
    expect(main.scrollTop).toBe(0);
    height = 2000;
    await nextFrames();
    expect(main.scrollTop).toBe(700);
  });

  it("leaves the page alone when the trainer scrolls before it is ready", async () => {
    const main = open();
    scrollTo(main, 700);
    fireEvent.click(screen.getByText("Open"));
    height = 900;
    fireEvent.click(screen.getByText("Browser back"));
    fireEvent.wheel(window);
    height = 2000;
    await nextFrames();
    expect(main.scrollTop).toBe(0);
  });

  it("returns a back link to the list as it was left, and opens it fresh after a deep link", async () => {
    const main = open();
    fireEvent.click(screen.getByText("Filter"));
    scrollTo(main, 300);
    fireEvent.click(screen.getByText("Open"));
    fireEvent.click(screen.getByText("Back to clients"));
    await nextFrames();
    expect(screen.getByRole("heading", { name: "Clients" })).toBeTruthy();
    expect(main.scrollTop).toBe(300);
    cleanup();
    resetVisits();
    sessionStorage.clear();
    const fresh = open("/clients/1");
    fireEvent.click(screen.getByText("Back to clients"));
    expect(screen.getByRole("heading", { name: "Clients" })).toBeTruthy();
    expect(fresh.scrollTop).toBe(0);
  });
});
