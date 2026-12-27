import { useCallback, useEffect, useRef, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { CheckinReviewContext, CheckinReviewOutcome } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { refreshNavBadges } from "../../lib/navBadges";
import { createIdempotencyKey } from "../../lib/idempotency";

/** What the trainer has typed and not saved yet. */
export type ReviewDraft = {
  outcome: CheckinReviewOutcome;
  note: string;
  visible: boolean;
  /** The review is stored but its note is not yet: saving again sends the note alone. */
  noteOwed?: boolean;
};

const NOTE_OWED = "The review is saved, but your note isn't. Try again.";

const EMPTY: ReviewDraft = { outcome: "acknowledged", note: "", visible: false };

/**
 * One check-in under review: load, save and schedule the next one. Used by the
 * desk on Check-ins and by the client's review page.
 */
export function useCheckinReview({
  checkinId,
  refreshEpoch = 0,
  draft,
  onDraft,
  onSaved,
  onSaveFailed,
}: {
  checkinId: string;
  refreshEpoch?: number;
  /** Kept by the desk so that leaving a row does not lose what was typed. */
  draft?: ReviewDraft;
  onDraft?: (checkinId: string, draft: ReviewDraft | null) => void;
  /** After a successful save. Return true when the caller moves on itself. */
  onSaved?: (outcome: CheckinReviewOutcome, relationshipId: string) => boolean | void;
  /** The error is in `error`; this is for a caller that may show another check-in by now. */
  onSaveFailed?: (missing: "review" | "note") => void;
}) {
  const online = useOnline();
  const [context, setContext] = useState<CheckinReviewContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<ReviewDraft>(
    () => draft ?? EMPTY,
  );
  const noteOwed = form.noteOwed === true;
  const [saveFailed, setSaveFailed] = useState(false);
  /** One key per request, so a retry after a lost answer is not a second review or note. */
  const keys = useRef(new Map<string, string>());
  // Only the newest load may apply its response (a refresh can overlap a save
  // or a change of check-in and resolve out of order).
  const latestLoad = useRef(0);

  /**
   * "initial" (open, change of check-in, after a save) shows the loading state.
   * "refresh" (workspace refresh: saves elsewhere, realtime hints) updates the data
   * quietly. Neither touches what the trainer has typed.
   */
  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!checkinId) return;
      const loadId = ++latestLoad.current;
      if (mode === "initial") setLoading(true);
      setError(null);
      setSaveFailed(false);
      try {
        const result = await apiClient.getCheckinReviewContext(checkinId);
        if (loadId !== latestLoad.current) return;
        setContext(result);
      } catch (err) {
        if (loadId !== latestLoad.current) return;
        setError(userFacingMessage(err, { fallback: "Could not load this check-in." }));
      } finally {
        // The newest load ends loading, whichever mode it is (it may supersede an initial one).
        if (loadId === latestLoad.current) setLoading(false);
      }
    },
    [checkinId],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  // The workspace stays mounted while it refreshes (#88): refetch on its
  // refresh instead of relying on a remount.
  const seenRefreshEpoch = useRef(refreshEpoch);
  useEffect(() => {
    if (seenRefreshEpoch.current === refreshEpoch) return;
    seenRefreshEpoch.current = refreshEpoch;
    void load("refresh");
  }, [load, refreshEpoch]);

  const change = useCallback(
    (patch: Partial<ReviewDraft>) => {
      const next = { ...form, ...patch };
      setForm(next);
      onDraft?.(checkinId, next);
    },
    [form, onDraft, checkinId],
  );

  const relationshipId = context?.checkin.coachingRelationshipId ?? "";

  function keyFor(request: object): string {
    const what = JSON.stringify(request);
    const key = keys.current.get(what) ?? createIdempotencyKey();
    keys.current.set(what, key);
    return key;
  }

  async function save() {
    // Without the check-in there is no client to send the note to.
    if (!context || !online) return;
    setActing(true);
    setError(null);
    setSaveFailed(false);
    setMessage(null);
    const body = form.note.trim();
    let stored = noteOwed;
    try {
      if (!stored) {
        // The client's app shows a review's own notes, so a private note never goes there.
        const review = { outcome: form.outcome, notes: form.visible && body ? body : null };
        await apiClient.recordCheckinReview(checkinId, review, keyFor(review));
        stored = true;
      }
      if (body && relationshipId) {
        const note = {
          body,
          visibility: form.visible ? ("client" as const) : ("private" as const),
          checkinId,
          subjectType: "checkin" as const,
          subjectId: checkinId,
        };
        await apiClient.createTrainerNote(relationshipId, note, keyFor(note));
      }
      keys.current.clear();
      onDraft?.(checkinId, null);
      setForm(EMPTY);
      refreshNavBadges();
      if (onSaved?.(form.outcome, relationshipId) === true) return;
      setMessage("Review saved.");
      await load();
    } catch (err) {
      setSaveFailed(true);
      // Kept with the draft, so another row and back does not lose what is still to send.
      if (stored) change({ noteOwed: true });
      else setError(userFacingMessage(err, { fallback: "Could not save review." }));
      onSaveFailed?.(stored ? "note" : "review");
    } finally {
      setActing(false);
    }
  }

  async function scheduleNext() {
    if (!relationshipId || !checkinId || !online) return;
    setActing(true);
    setError(null);
    try {
      const result = await apiClient.scheduleNextCheckin(
        relationshipId,
        { fromCheckinId: checkinId },
        createIdempotencyKey(),
      );
      setMessage(
        result.created
          ? `Next check-in scheduled for ${formatCivilDate(result.checkin.localDate)}.`
          : `Next check-in already exists for ${formatCivilDate(result.checkin.localDate)}.`,
      );
    } catch (err) {
      setError(userFacingMessage(err, { fallback: "Could not schedule next check-in." }));
    } finally {
      setActing(false);
    }
  }

  return {
    context,
    loading,
    acting,
    error: error ?? (context && noteOwed && !acting ? NOTE_OWED : null),
    message,
    online,
    form,
    change,
    /** Only the note is still to send: the outcome and who sees it are settled. */
    noteOwed,
    /** The server takes one review, and only once the client has sent the answers. */
    writing:
      noteOwed ||
      (context?.checkin.recordStatus === "submitted" && context.checkin.review === null),
    save,
    scheduleNext,
    /** Does the thing that failed again. */
    retry: () => void (context && (saveFailed || (noteOwed && !error)) ? save() : load()),
  };
}

export type CheckinReviewState = ReturnType<typeof useCheckinReview>;
