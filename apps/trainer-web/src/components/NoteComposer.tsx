import { useEffect, useMemo, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { TrainerNote } from "@fitbud/contracts";
import {
  formatCivilDate,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../lib/api";
import { stage1Api } from "../lib/stage1-api";
import { createIdempotencyKey } from "../lib/idempotency";
import { Button, ConfirmDialog, Field, Modal, ModalCancel, Seg, SelectInput, TextArea } from "./ui";
import "./NoteComposer.css";

type TrainerNoteVisibility = "private" | "client";

type AboutOption = {
  value: string;
  label: string;
  subjectType: string | null;
  subjectId?: string;
};

const MAX_CHARS = 1000;

/** Typed in the side panel but not saved, by client: opening another client must not lose it. */
const unsent = new Map<string, string>();

function noteCivilDay(iso: string, timeZone?: string | null): string {
  try {
    const civil = timeZone
      ? formatLocalDate(new Date(iso), timeZone)
      : iso.slice(0, 10);
    return formatCivilDate(civil);
  } catch {
    return formatCivilDate(iso.slice(0, 10));
  }
}

export function NoteComposer({
  relationshipId,
  traineeName,
  subjectType,
  subjectId,
  checkinId,
  note,
  readOnly = false,
  dialogTitle,
  onSaved,
  onClose,
}: {
  relationshipId: string;
  traineeName?: string;
  /** Accepted for callers; the copy never words anything by gender. */
  traineeGender?: string | null;
  subjectType?: string;
  subjectId?: string;
  checkinId?: string;
  note?: TrainerNote;
  readOnly?: boolean;
  /** Opens as a dialog of its own; without it the form fills the panel it sits in. */
  dialogTitle?: string;
  /**
   * Called with the confirmation copy ("Saved privately" / "Shared with Rohan")
   * once the note is saved. The parent shows it and closes the composer: the
   * composer itself may unmount when the workspace reloads, so it can't own
   * the confirmation.
   */
  onSaved?: (message: string) => void;
  onClose: () => void;
}) {
  const { me } = useAuth();
  const isEdit = Boolean(note);
  // A dialog is closed on purpose; the panel can close with a click on the next client.
  const keep = !note && dialogTitle == null && checkinId == null;
  const firstBody = () => note?.body ?? (keep ? unsent.get(relationshipId) : undefined) ?? "";
  const [body, setBody] = useState(firstBody);
  const [visibility, setVisibility] = useState<TrainerNoteVisibility>(
    note?.visibility === "client" ? "client" : "private",
  );
  const [aboutValue, setAboutValue] = useState("none");
  const [aboutOptions, setAboutOptions] = useState<AboutOption[]>([
    { value: "none", label: "None", subjectType: null },
  ]);
  const [earlierNotes, setEarlierNotes] = useState<TrainerNote[]>([]);
  const [editingNote, setEditingNote] = useState<TrainerNote | undefined>(note);
  const [pendingDelete, setPendingDelete] = useState<TrainerNote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const firstName = useMemo(() => {
    const raw = (traineeName ?? "Client").trim().split(/\s+/)[0];
    return raw || "Client";
  }, [traineeName]);

  const trainerFirstName = useMemo(() => {
    const raw = (me?.trainerProfile?.displayName ?? "").trim().split(/\s+/)[0];
    return raw || "your coach";
  }, [me?.trainerProfile?.displayName]);

  const trainerTz = me?.timezone ?? null;

  useEffect(() => {
    setEditingNote(note);
    setBody(firstBody());
    setVisibility(note?.visibility === "client" ? "client" : "private");
  }, [note]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [notesResult, planResult] = await Promise.all([
          apiClient.listTrainerNotes(relationshipId).then(
            (value) => ({ ok: true as const, value }),
            () => ({ ok: false as const }),
          ),
          apiClient.getEffectivePlan(relationshipId).then(
            (value) => ({ ok: true as const, value }),
            () => ({ ok: false as const }),
          ),
        ]);
        if (cancelled) return;

        if (notesResult.ok) {
          const items = notesResult.value.items;
          setEarlierNotes(
            editingNote
              ? items.filter((item) => item.id !== editingNote.id)
              : items,
          );
        }

        const options: AboutOption[] = [
          { value: "none", label: "None", subjectType: null },
        ];
        const plan = planResult.ok ? planResult.value.plan : null;
        if (plan) {
          options.push({
            value: `plan:${plan.id}`,
            label: `Workout plan · ${plan.title}`,
            subjectType: "workout",
            subjectId: plan.id,
          });
        }
        if (subjectType === "checkin" && (subjectId || checkinId)) {
          options.push({
            value: `checkin:${subjectId ?? checkinId}`,
            label: "Check-in",
            subjectType: "checkin",
            subjectId: subjectId ?? checkinId ?? undefined,
          });
        }
        setAboutOptions(options);

        if (subjectType && (subjectId || checkinId)) {
          const match = options.find(
            (opt) =>
              opt.subjectType === subjectType &&
              (opt.subjectId === subjectId ||
                opt.subjectId === checkinId ||
                !opt.subjectId),
          );
          if (match) setAboutValue(match.value);
        } else if (plan && !note) {
          setAboutValue(`plan:${plan.id}`);
        }
      } catch {
        /* earlier notes / about are progressive enhancement */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    relationshipId,
    subjectType,
    subjectId,
    checkinId,
    note,
    editingNote?.id,
  ]);

  if (readOnly) {
    return (
      <p className="muted" role="status">
        Coaching has ended. Notes are read-only.
      </p>
    );
  }

  async function reloadEarlier() {
    try {
      const result = await apiClient.listTrainerNotes(relationshipId);
      setEarlierNotes(
        editingNote
          ? result.items.filter((item) => item.id !== editingNote.id)
          : result.items,
      );
    } catch {
      /* keep prior list */
    }
  }

  async function save() {
    const trimmed = body.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    const about = aboutOptions.find((opt) => opt.value === aboutValue);
    const resolvedType = about?.subjectType ?? subjectType ?? null;
    const resolvedId =
      about?.subjectId ?? subjectId ?? checkinId ?? undefined;
    try {
      if (editingNote) {
        await stage1Api.patchTrainerNote(
          relationshipId,
          editingNote.id,
          { body: trimmed, visibility },
          createIdempotencyKey(),
        );
      } else {
        await apiClient.createTrainerNote(
          relationshipId,
          {
            body: trimmed,
            visibility,
            subjectType: resolvedType,
            subjectId: resolvedId,
            checkinId: checkinId ?? null,
          },
          createIdempotencyKey(),
        );
      }
      const message =
        visibility === "client"
          ? `Shared with ${firstName}`
          : "Saved privately";
      if (!isEdit && !editingNote) {
        setBody("");
        setVisibility("private");
      }
      if (keep && !editingNote) unsent.delete(relationshipId);
      onSaved?.(message);
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not save note." }),
      );
    } finally {
      setSubmitting(false);
    }
  }

  function type(text: string) {
    setBody(text);
    if (keep && !editingNote) unsent.set(relationshipId, text);
  }

  function startEdit(target: TrainerNote) {
    setEditingNote(target);
    setBody(target.body);
    setVisibility(target.visibility === "client" ? "client" : "private");
    setEarlierNotes((prev) => {
      const without = prev.filter((item) => item.id !== target.id);
      if (note && note.id !== target.id) {
        return [note, ...without.filter((item) => item.id !== note.id)];
      }
      if (editingNote && editingNote.id !== target.id && !note) {
        return [editingNote, ...without.filter((item) => item.id !== editingNote.id)];
      }
      return without;
    });
    setError(null);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    setDeleteError(null);
    try {
      await apiClient.deleteTrainerNote(relationshipId, pendingDelete.id);
      setPendingDelete(null);
      if (editingNote?.id === pendingDelete.id) {
        setEditingNote(undefined);
        setBody("");
        setVisibility("private");
      }
      await reloadEarlier();
    } catch (err) {
      setDeleteError(userFacingMessage(err, { fallback: "Could not delete note." }));
    } finally {
      setBusyId(null);
    }
  }

  const shared = visibility === "client";
  const dirty =
    body.trim() !== (editingNote?.body ?? "") ||
    shared !== (editingNote?.visibility === "client");

  const fields = (
    <div className="ui-form note-fields">
      <Field
        label="Note"
        aside={`${body.length.toLocaleString("en-IN")} of ${MAX_CHARS.toLocaleString("en-IN")}`}
      >
        <TextArea autoFocus={dialogTitle != null} rows={5} maxLength={MAX_CHARS} value={body} onChange={type} />
      </Field>

      <Field label="About" optional>
        <SelectInput
          value={aboutValue}
          onChange={setAboutValue}
          disabled={Boolean(editingNote)}
          options={aboutOptions}
        />
      </Field>

      <Field
        label="Who can see this note"
        group
        help={
          shared
            ? `${firstName} sees it on Today and gets one notification.`
            : "Only you can see this note."
        }
      >
        <Seg
          aria-label="Who can see this note"
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: "private", label: "Only me" },
            { value: "client", label: `${firstName} too` },
          ]}
        />
      </Field>

      {shared ? (
        <div className="note-look">
          <p>
            {editingNote?.visibility === "client"
              ? `${firstName} can see this on their Today screen.`
              : `${firstName} will see this on their Today screen.`}
          </p>
          <div className="note-look-card">
            <b>From {trainerFirstName} · just now</b>
            <span className={body.trim() ? undefined : "is-blank"}>{body.trim() || "Your note"}</span>
          </div>
        </div>
      ) : null}

      {earlierNotes.length > 0 ? (
        <section className="note-earlier" aria-label="Earlier notes">
          <h3>Earlier notes</h3>
          <ul>
            {earlierNotes.map((item) => (
              <li key={item.id}>
                <p>{item.body}</p>
                <div className="note-earlier-meta">
                  <span>
                    {labelFor("trainer_note_visibility", item.visibility)} ·{" "}
                    <time dateTime={item.createdAt}>{noteCivilDay(item.createdAt, trainerTz)}</time>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === item.id}
                    onClick={() => startEdit(item)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === item.id}
                    onClick={() => {
                      setDeleteError(null);
                      setPendingDelete(item);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );

  const saveButton = (
    <Button type="submit" disabled={submitting || !body.trim()}>
      {submitting ? "Saving…" : editingNote ? "Save changes" : "Save note"}
    </Button>
  );

  return (
    <>
      {dialogTitle != null ? (
        <Modal
          open
          onClose={onClose}
          title={dialogTitle}
          dirty={dirty}
          busy={submitting}
          error={error}
          onSubmit={() => void save()}
          footer={
            <>
              <ModalCancel />
              {saveButton}
            </>
          }
        >
          <div data-testid="screen-TW-34">{fields}</div>
        </Modal>
      ) : (
        <form
          className="note-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="ui-modal-b">{fields}</div>
          <footer className="ui-modal-f">
            {error ? (
              <p className="ui-modal-note ui-err" role="alert">
                {error}
              </p>
            ) : null}
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            {saveButton}
          </footer>
        </form>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete this note?"
        confirmLabel="Delete note"
        busyLabel="Deleting…"
        busy={busyId !== null}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
      >
        <p>&ldquo;{pendingDelete?.body}&rdquo; will be deleted. You can&apos;t undo this.</p>
      </ConfirmDialog>
    </>
  );
}
