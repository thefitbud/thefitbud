/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listTrainerNotes: vi.fn(),
  deleteTrainerNote: vi.fn(),
}));

vi.mock("../../lib/api", () => ({ apiClient: api }));

import { CoachNotesCard } from "./CoachNotesCard";

const REL_ID = "018f0000-0000-7000-8000-000000000601";
const note = {
  id: "018f0000-0000-7000-8000-000000000611",
  coachingRelationshipId: REL_ID,
  trainerUserId: "018f0000-0000-7000-8000-000000000612",
  checkinId: null,
  body: "Prefers morning sessions",
  visibility: "private",
  sharedAt: null,
  seenAt: null,
  createdAt: "2026-12-20T05:00:00.000Z",
  updatedAt: "2026-12-20T05:00:00.000Z",
};

async function openDelete(online = true) {
  render(
    <CoachNotesCard
      relationshipId={REL_ID}
      refreshEpoch={0}
      online={online}
      first={3}
      screenId="TW-09"
      onAdd={vi.fn()}
      onEdit={vi.fn()}
    />,
  );
  const trigger = await screen.findByRole("button", {
    name: "More actions for the note “Prefers morning sessions”",
  });
  trigger.focus();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  return { trigger, dialog: screen.getByRole("dialog", { name: "Delete this note?" }) };
}

describe("CoachNotesCard: delete a note", () => {
  beforeEach(() => {
    api.listTrainerNotes.mockResolvedValue({ items: [note] });
    api.deleteTrainerNote.mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("asks first, quoting the note, then deletes it", async () => {
    const { dialog } = await openDelete();
    expect(dialog.textContent).toContain("“Prefers morning sessions” will be deleted.");
    expect(api.deleteTrainerNote).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete note" }));
    await waitFor(() => expect(api.deleteTrainerNote).toHaveBeenCalledWith(REL_ID, note.id));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape keeps the note and returns to its menu", async () => {
    const { trigger, dialog } = await openDelete();
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(api.deleteTrainerNote).not.toHaveBeenCalled();
  });
});
