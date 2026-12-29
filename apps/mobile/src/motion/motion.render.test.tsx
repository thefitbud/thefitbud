/**
 * The motion pieces (DESIGN-SYSTEM-v3 §7): when each one plays, what is on
 * screen while it does, and that none plays when the phone asks for reduced
 * motion. react-native-web swaps `Animated` for one that finishes at once under
 * test, so a test that needs the time in between holds the animation itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { act, render, screen } from "../test/render";
import { Bone, breath, useTakesPlace } from "./Bone";
import { FOLD_MS, Fold } from "./Fold";
import { OpeningHost, useOpeningReady } from "./OpeningHost";
import { REVEAL_STEP_MS, Reveal } from "./Reveal";
import { STEP_MS, StepPane, useStepSide } from "./StepPane";
import { TAB_FADE_MS, TabPane } from "./TabPane";

const after = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** Animations that start and wait to be finished by the test. */
function heldTimings() {
  const running: Array<(result: { finished: boolean }) => void> = [];
  const spy = vi.spyOn(Animated, "timing").mockImplementation(
    () =>
      ({
        start: (done?: (result: { finished: boolean }) => void) => void (done && running.push(done)),
        stop: () => undefined,
        reset: () => undefined,
      }) as unknown as Animated.CompositeAnimation,
  );
  return { spy, finish: () => act(() => running.splice(0).forEach((done) => done({ finished: true }))) };
}
const durations = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.map((call) => (call[1] as Animated.TimingAnimationConfig).duration);

const setReduced = async (on: boolean) => {
  vi.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(on);
  // The hook remembers the phone's answer; one render teaches it.
  const { unmount } = render(
    <Reveal play={false}>
      <Text>warm up</Text>
    </Reveal>,
  );
  await after(0);
  unmount();
};

/** happy-dom lays nothing out: every measured view says it is 120 tall. */
vi.stubGlobal(
  "ResizeObserver",
  class {
    constructor(private readonly report: (entries: unknown[]) => void) {}
    observe(target: HTMLElement) {
      target.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 120 }) as DOMRect;
      for (const [key, value] of [["offsetHeight", 120], ["offsetWidth", 300]] as const) {
        Object.defineProperty(target, key, { value, configurable: true });
      }
      queueMicrotask(() => this.report([{ target }]));
    }
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await setReduced(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("OpeningHost", () => {
  function Page({ ready }: { ready: boolean }) {
    useOpeningReady(ready);
    return <Text>Today</Text>;
  }

  it.each([true, false])(
    "covers the app while it loads under it, then goes away (page ready: %s)",
    async (ready) => {
      render(
        <OpeningHost>
          <Page ready={ready} />
        </OpeningHost>,
      );
      const page = screen.getByText("Today");
      expect(screen.getByTestId("opening")).toBeTruthy();
      // Covered: there for the app, not yet for a screen reader or a tap.
      expect(page.closest("[aria-hidden='true']")).toBeTruthy();
      await after(600);
      expect(screen.getByTestId("opening")).toBeTruthy();
      await after(2000);
      expect(screen.queryByTestId("opening")).toBeNull();
      expect(screen.getByText("Today")).toBe(page);
      expect(page.closest("[aria-hidden='true']")).toBeNull();
    },
  );
});

describe("OpeningHost with reduced motion", () => {
  it("does not hold a ready app behind a still logo", async () => {
    await setReduced(true);
    function Page() {
      useOpeningReady(true);
      return <Text>Today</Text>;
    }
    render(
      <OpeningHost>
        <Page />
      </OpeningHost>,
    );
    await after(800);
    expect(screen.queryByTestId("opening")).toBeNull();
  });
});

describe("Reveal", () => {
  it("each card follows the one above it", () => {
    const { spy } = heldTimings();
    render(
      <Reveal index={2}>
        <Text>Meals</Text>
      </Reveal>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![1]).toMatchObject({ toValue: 1, delay: 2 * REVEAL_STEP_MS });
  });

  it("is simply there on a page that opened with its data, and with reduced motion", async () => {
    await setReduced(true);
    const { spy } = heldTimings();
    render(
      <>
        <Reveal play={false}>
          <Text>Meals</Text>
        </Reveal>
        <Reveal>
          <Text>Steps</Text>
        </Reveal>
      </>,
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("Bone", () => {
  it("a page of blocks breathes as one, and not at all with reduced motion", async () => {
    const loop = vi.spyOn(Animated, "loop");
    const timing = vi.spyOn(Animated, "timing");
    const { unmount } = render(
      <>
        <Bone />
        <Bone />
      </>,
    );
    expect(loop).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls.map(([, config]) => config.easing)).toEqual([breath, breath]);
    unmount();
    await setReduced(true);
    loop.mockClear();
    render(<Bone testID="bone" />);
    expect(loop).not.toHaveBeenCalled();
    expect(screen.getByTestId("bone").style.opacity).toBe("");
  });

  it("breathes in a few steps, from one end to the other", () => {
    const frames = Array.from({ length: 46 }, (_, i) => breath(i / 45));
    expect(frames[0]).toBe(0);
    expect(frames.at(-1)).toBe(1);
    expect(frames).toEqual([...frames].sort((a, b) => a - b));
    expect(new Set(frames).size).toBe(9);
  });

  it("content takes a shape's place only right after it", async () => {
    let takes: () => boolean = () => false;
    function Probe({ loading }: { loading: boolean }) {
      takes = useTakesPlace(loading);
      return null;
    }
    const { rerender } = render(<Probe loading />);
    expect(takes()).toBe(false);
    rerender(<Probe loading={false} />);
    expect(takes()).toBe(true);
    await after(700);
    expect(takes()).toBe(false);
  });
});

describe("Fold", () => {
  const Card = ({ open }: { open: boolean }) => (
    <Fold open={open}>{open ? <Text>Log lunch</Text> : null}</Fold>
  );

  it("open from the start is simply there", () => {
    const { spy } = heldTimings();
    render(<Card open />);
    expect(screen.getByText("Log lunch")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });

  it("keeps its last content until it has closed, whatever its parent renders meanwhile", async () => {
    const { spy, finish } = heldTimings();
    const { rerender } = render(<Card open />);
    await after(0);
    // Logging a meal renders the page several times in the next frames.
    for (let i = 0; i < 4; i++) {
      rerender(<Card open={false} />);
      const closing = screen.getByText("Log lunch");
      expect(closing.closest("[aria-hidden='true']")).toBeTruthy();
    }
    expect(durations(spy)).toEqual([FOLD_MS]);
    finish();
    expect(screen.queryByText("Log lunch")).toBeNull();
  });

  it("closes at once with reduced motion", async () => {
    await setReduced(true);
    heldTimings();
    const { rerender } = render(<Card open />);
    await after(0);
    rerender(<Card open={false} />);
    expect(screen.queryByText("Log lunch")).toBeNull();
  });
});

describe("StepPane", () => {
  function Flow({ at }: { at: number }) {
    const from = useStepSide(at);
    return (
      <StepPane key={at} from={from}>
        <Text>{`Step ${at} from ${from ?? "nowhere"}`}</Text>
      </StepPane>
    );
  }

  it("opens still, goes on from the right and back from the left", () => {
    const { spy } = heldTimings();
    const { rerender } = render(<Flow at={0} />);
    expect(screen.getByText("Step 0 from nowhere")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    rerender(<Flow at={1} />);
    expect(screen.getByText("Step 1 from right")).toBeTruthy();
    rerender(<Flow at={1} />);
    expect(screen.getByText("Step 1 from right")).toBeTruthy();
    expect(durations(spy)).toEqual([STEP_MS]);
    rerender(<Flow at={0} />);
    expect(screen.getByText("Step 0 from left")).toBeTruthy();
  });
});

describe("TabPane", () => {
  it("the tab the app opens with is there; the others fade in when they are shown", () => {
    const { spy } = heldTimings();
    const panes = (shown: "a" | "b") => (
      <>
        <TabPane shown={shown === "a"} appear={false} style={{}}>
          <Text>Today</Text>
        </TabPane>
        {shown === "b" ? (
          <TabPane shown appear style={{}}>
            <Text>Diet</Text>
          </TabPane>
        ) : null}
      </>
    );
    const { rerender } = render(panes("a"));
    expect(spy).not.toHaveBeenCalled();
    rerender(panes("b"));
    expect(durations(spy)).toEqual([TAB_FADE_MS]);
    rerender(panes("a"));
    expect(durations(spy)).toEqual([TAB_FADE_MS, TAB_FADE_MS]);
  });
});
