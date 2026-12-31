/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";
import { useDialog } from "./useDialog";

afterEach(cleanup);

function Harness({ spy }: { spy: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Modal
        open={open}
        title="Add note"
        // Inline on purpose: a new function identity on every parent render.
        onClose={() => {
          spy(count);
          setOpen(false);
        }}
      >
        <textarea aria-label="Note" onChange={() => setCount((c) => c + 1)} />
      </Modal>
    </>
  );
}

describe("useDialog", () => {
  it("keeps focus in a field across parent re-renders, uses the latest onClose and restores focus", () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    const opener = screen.getByRole("button", { name: "Open it" });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);

    const field = screen.getByLabelText("Note");
    field.focus();
    fireEvent.change(field, { target: { value: "a" } }); // parent re-renders
    fireEvent.change(field, { target: { value: "ab" } });
    expect(document.activeElement).toBe(field);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(2); // latest closure, not the first render's
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("beside a usable page, gives the focus back to what was used last there", () => {
    function Page({ open, second = true }: { open: boolean; second?: boolean }) {
      return (
        <main>
          <button>First row</button>
          {second ? <button>Second row</button> : null}
          {open ? <Beside /> : null}
        </main>
      );
    }
    function Beside() {
      const ref = useRef<HTMLDivElement>(null);
      useDialog(true, () => undefined, ref, { trap: false });
      return <div ref={ref} role="dialog" tabIndex={-1} />;
    }
    const { rerender } = render(<Page open={false} />);
    screen.getByRole("button", { name: "First row" }).focus();
    rerender(<Page open />);
    const second = screen.getByRole("button", { name: "Second row" });
    second.focus();
    screen.getByRole("dialog").focus();
    rerender(<Page open={false} />);
    expect(document.activeElement).toBe(second);

    // The row used last has left the list: back to the one that opened the panel.
    screen.getByRole("button", { name: "First row" }).focus();
    rerender(<Page open />);
    second.focus();
    screen.getByRole("dialog").focus();
    rerender(<Page open second={false} />);
    rerender(<Page open={false} second={false} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First row" }));
  });

  it("keeps Tab inside, past controls that are hidden", () => {
    render(
      <Modal open title="Preview" onClose={() => {}}>
        <button>Training</button>
        <div hidden>
          <button>Nutrition</button>
        </div>
      </Modal>,
    );
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Training" }));
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);
  });
});
