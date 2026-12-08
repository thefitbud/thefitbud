/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const REL_ID = "c422296e-ed7b-4196-a2b4-647096af3002";
const NOTE = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  coachingRelationshipId: REL_ID,
  trainerUserId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  checkinId: null,
  body: "Knee felt sore on walking lunges.",
  visibility: "private" as const,
  subjectType: null,
  subjectId: null,
  sharedAt: null,
  seenAt: null,
  createdAt: "2026-10-13T10:00:00.000Z",
  updatedAt: "2026-10-13T10:00:00.000Z",
};

const api = vi.hoisted(() => ({
  listTrainerNotes: vi.fn(),
  createTrainerNote: vi.fn(),
  deleteTrainerNote: vi.fn(),
  getEffectivePlan: vi.fn(),
}));
const stage1 = vi.hoisted(() => ({ patchTrainerNote: vi.fn() }));
vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../lib/stage1-api", () => ({ stage1Api: stage1 }));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    me: { timezone: "Asia/Kolkata", trainerProfile: { displayName: "Rahul Verma" } },
  }),
}));

import { WorkspaceModals, type WorkspaceModal } from "./WorkspaceModals";

beforeEach(() => {
  api.listTrainerNotes.mockResolvedValue({ items: [] });
  api.getEffectivePlan.mockResolvedValue({ plan: null, version: null });
  api.createTrainerNote.mockResolvedValue({ ...NOTE, id: "new-note" });
  stage1.patchTrainerNote.mockResolvedValue(NOTE);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function Harness({
  initial,
  ended = false,
  onNoteSaved,
}: {
  initial: WorkspaceModal;
  ended?: boolean;
  onNoteSaved: (message: string) => void;
}) {
  const [modal, setModal] = useState<WorkspaceModal>(null);
  return (
    <>
      <button type="button" onClick={() => setModal(initial)}>
        Open
      </button>
      <WorkspaceModals
        relationshipId={REL_ID}
        traineeName="Rohan Mehta"
        ended={ended}
        modal={modal}
        onClose={() => setModal(null)}
        onChanged={() => undefined}
        onNoteSaved={(message) => {
          onNoteSaved(message);
          setModal(null);
        }}
      />
    </>
  );
}

describe("WorkspaceModals note dialog (D-TWF2-4)", () => {
  it("add: shared modal, titled with the first name, Esc closes and focus returns", async () => {
    render(<Harness initial={{ type: "note" }} onNoteSaved={() => undefined} />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);

    const dialog = await screen.findByRole("dialog", { name: "Add note for Rohan" });
    expect(within(dialog).getByTestId("screen-TW-34")).toBeTruthy();
    expect(document.querySelector(".drawer-panel, .drawer-backdrop")).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("edit: titled Edit note, Save changes calls onNoteSaved", async () => {
    const onNoteSaved = vi.fn();
    render(<Harness initial={{ type: "note", note: NOTE }} onNoteSaved={onNoteSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog", { name: "Edit note for Rohan" });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onNoteSaved).toHaveBeenCalledWith("Saved privately"));
    expect(stage1.patchTrainerNote).toHaveBeenCalledTimes(1);
  });

  it("scrim click closes", async () => {
    render(<Harness initial={{ type: "note" }} onNoteSaved={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog");
    fireEvent.mouseDown(document.querySelector(".ui-scrim")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ended client: no note dialog", () => {
    render(<Harness initial={{ type: "note" }} ended onNoteSaved={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
