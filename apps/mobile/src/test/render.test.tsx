/** The harness itself: a button found as enabled takes the next press, on a busy machine too. */
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "./render";

const setTimer = globalThis.setTimeout;
afterEach(() => {
  globalThis.setTimeout = setTimer;
});

function hold(ms: number) {
  const until = performance.now() + ms;
  while (performance.now() < until);
}

/** After the page is found, testing-library waits on a 0 ms timer: hold the process until it is due. */
function busyMachine() {
  globalThis.setTimeout = ((run: () => void, ms?: number) => {
    const timer = setTimer(run, ms);
    if (ms === 0) hold(3);
    return timer;
  }) as typeof setTimeout;
}

function Save({ save }: { save: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // As long as a real screen takes: React leaves the effects of a render over 5 ms for later.
  hold(8);
  const press = () => {
    setBusy(true);
    void save()
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <Pressable accessibilityRole="button" disabled={busy} onPress={press}>
        <Text>Save</Text>
      </Pressable>
      {failed && !busy ? <Text>Try again</Text> : null}
    </>
  );
}

it.each(["findBy", "waitFor"])("a retry right after %s is pressed", async (how) => {
  const save = vi.fn(() => new Promise<void>((_, refuse) => setTimer(() => refuse(new Error("no")), 5)));
  render(<Save save={save} />);
  busyMachine();
  fireEvent.click(screen.getByRole("button"));
  if (how === "findBy") await screen.findByText("Try again");
  else await waitFor(() => expect(screen.getByText("Try again")).toBeTruthy());
  fireEvent.click(screen.getByRole("button"));
  expect(save).toHaveBeenCalledTimes(2);
});
