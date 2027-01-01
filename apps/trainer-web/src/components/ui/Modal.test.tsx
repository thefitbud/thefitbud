/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { DateInput, Field, TextInput } from "./Field";
import { Modal, ModalCancel, useModalLeave } from "./Modal";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

afterEach(cleanup);

function Elsewhere({ onGo }: { onGo: () => void }) {
  const leave = useModalLeave();
  return <button onClick={() => leave(onGo)}>Open the match</button>;
}

function Form({
  onClose,
  onSave = () => {},
  onGo = () => {},
  busy,
}: {
  onClose: () => void;
  onSave?: () => void;
  onGo?: () => void;
  busy?: boolean;
}) {
  const [name, setName] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      title="New exercise"
      dirty={name !== ""}
      busy={busy}
      onSubmit={onSave}
      footer={
        <>
          <ModalCancel />
          <Button type="submit">Add exercise</Button>
        </>
      }
    >
      <Field label="Name">
        <TextInput value={name} onChange={setName} autoFocus />
      </Field>
      <Elsewhere onGo={onGo} />
    </Modal>
  );
}

const type = () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Pull-up" } });
const scrim = () => document.querySelector(".ui-scrim") as HTMLElement;

describe("Modal", () => {
  it.each([
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["a click outside", () => fireEvent.mouseDown(scrim())],
  ])("closes at once with %s when nothing was typed, and asks first when something was", (_way, leave) => {
    const onClose = vi.fn();
    render(<Form onClose={onClose} />);
    leave();
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();

    onClose.mockClear();
    render(<Form onClose={onClose} />);
    type();
    leave();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Discard what you typed?")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("button", { name: "Add exercise" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("goes back to the last field when Cancel made way for the question", () => {
    render(<Form onClose={() => {}} />);
    const field = screen.getByRole("textbox", { name: "Name" });
    field.focus();
    type();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    cancel.focus();
    fireEvent.click(cancel);
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(document.activeElement).toBe(field);
  });

  it("keeps the text and gives the field back when the coach keeps editing", () => {
    const onClose = vi.fn();
    render(<Form onClose={onClose} />);
    const field = screen.getByLabelText("Name") as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    type();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Discard what you typed?")).toBeNull();
    expect(screen.getByRole("button", { name: "Add exercise" })).toBeTruthy();
    expect(field.value).toBe("Pull-up");
    expect(document.activeElement).toBe(field);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks before a link inside goes somewhere else, then goes there", () => {
    const onClose = vi.fn();
    const onGo = vi.fn();
    render(<Form onClose={onClose} onGo={onGo} />);
    type();
    fireEvent.click(screen.getByRole("button", { name: "Open the match" }));
    expect(onGo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("saves with Enter and stays open while it saves", () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    const { rerender } = render(<Form onClose={onClose} onSave={onSave} />);
    fireEvent.submit(screen.getByLabelText("Name"));
    expect(onSave).toHaveBeenCalledTimes(1);
    rerender(<Form onClose={onClose} onSave={onSave} busy />);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.mouseDown(scrim());
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Close" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("answers Escape on the dialog on top only", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    function Both() {
      const [asking, setAsking] = useState(false);
      return (
        <Modal open onClose={outer} title="Add note">
          <button onClick={() => setAsking(true)}>Delete</button>
          <ConfirmDialog
            open={asking}
            onClose={() => {
              inner();
              setAsking(false);
            }}
            title="Delete this note?"
            confirmLabel="Delete"
            onConfirm={() => {}}
          >
            <p>It is gone for good.</p>
          </ConfirmDialog>
        </Modal>
      );
    }
    render(<Both />);
    const opener = screen.getByRole("button", { name: "Delete" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(outer).toHaveBeenCalledTimes(1);
  });
});

describe("ConfirmDialog", () => {
  it("asks a question, says what happens, and does nothing while it runs", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const props = {
      open: true,
      onClose,
      onConfirm,
      title: "Archive this exercise?",
      confirmLabel: "Archive",
      busyLabel: "Archiving…",
      children: <p>Plans that use it keep it.</p>,
    };
    const { rerender } = render(<ConfirmDialog {...props} />);
    const dialog = screen.getByRole("dialog", { name: "Archive this exercise?" });
    const described = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(described?.textContent).toBe("Plans that use it keep it.");
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(<ConfirmDialog {...props} busy error="Something went wrong on our side. Try again." />);
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
    expect((screen.getByRole("button", { name: "Archiving…" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => void fireEvent.keyDown(document, { key: "Escape" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Field", () => {
  it("ties the label, the help and the error to its control", () => {
    const { rerender } = render(
      <Field label="Calories" optional help="Per 100 g">
        <TextInput value="265" suffix="kcal" onChange={() => {}} />
      </Field>,
    );
    const input = screen.getByLabelText("Calories (optional)");
    const note = () => document.getElementById(input.getAttribute("aria-describedby") ?? "");
    expect(note()?.textContent).toBe("Per 100 g");
    expect(input.hasAttribute("aria-invalid")).toBe(false);

    rerender(
      <Field label="Calories" optional error="Enter a number." help="Per 100 g">
        <TextInput value="lots" suffix="kcal" onChange={() => {}} />
      </Field>,
    );
    expect(note()?.textContent).toBe("Enter a number.");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByText("Per 100 g")).toBeNull();
  });

  it("shows a date in words, never as the machine writes it", () => {
    render(
      <Field label="Starts">
        <DateInput value="2026-10-21" onChange={() => {}} />
      </Field>,
    );
    expect(screen.getByText("Wed 21 Oct")).toBeTruthy();
    expect(document.body.textContent).not.toContain("2026-10-21");
  });
});
