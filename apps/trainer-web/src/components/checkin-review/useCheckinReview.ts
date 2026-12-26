import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
};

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
  onSaveFailed?: () => void;
}) {
  const online = useOnline();
  const [context, setContext] = useState<CheckinReviewContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<ReviewDraft>(
    () => draft ?? { outcome: "acknowledged", note: "", visible: false },
  );
  const [editing, setEditing] = useState(false);
  // Read by a background refresh, which must never discard a review being edited.
  const editingRef = useRef(editing);
  useLayoutEffect(() => {
    editingRef.current = editing;
  }, [editing]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // Only the newest load may apply its response (a refresh can overlap a save
  // or a change of check-in and resolve out of order).
  const latestLoad = useRef(0);

  /**
   * "initial" (open, change of check-in, after a save) shows the loading state
   * and seeds the review form. "refresh" (workspace refresh: saves elsewhere,
   * realtime hints) updates the data quietly and leaves a form the trainer is
   * editing untouched.
   */
  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!checkinId) return;
      const loadId = ++latestLoad.current;
      if (mode === "initial") setLoading(true);
      setError(null);
      try {
        const result = await apiClient.getCheckinReviewContext(checkinId);
        if (loadId !== latestLoad.current) return;
        setContext(result);
        if (mode === "refresh" && editingRef.current) return;
        const review = result.checkin.review;
        if (draftRef.current) {
          setForm(draftRef.current);
          setEditing(true);
        } else if (review) {
          setForm((prev) => ({ ...prev, outcome: review.outcome, note: review.notes ?? "" }));
          setEditing(false);
        } else {
          setEditing(true);
        }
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

  async function save() {
    if (!checkinId || !online) return;
    setActing(true);
    setError(null);
    setMessage(null);
    const note = form.note.trim();
    try {
      await apiClient.recordCheckinReview(
        checkinId,
        { outcome: form.outcome, notes: note || null },
        createIdempotencyKey(),
      );
      if (note && relationshipId) {
        await apiClient.createTrainerNote(
          relationshipId,
          {
            body: note,
            visibility: form.visible ? "client" : "private",
            checkinId,
            subjectType: "checkin",
            subjectId: checkinId,
          },
          createIdempotencyKey(),
        );
      }
      draftRef.current = undefined;
      onDraft?.(checkinId, null);
      setEditing(false);
      editingRef.current = false;
      refreshNavBadges();
      if (onSaved?.(form.outcome, relationshipId) === true) return;
      setMessage("Review saved.");
      await load();
    } catch (err) {
      setError(userFacingMessage(err, { fallback: "Could not save review." }));
      onSaveFailed?.();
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
    error,
    message,
    online,
    form,
    change,
    editing,
    edit: () => setEditing(true),
    save,
    scheduleNext,
    reload: () => void load(),
  };
}

export type CheckinReviewState = ReturnType<typeof useCheckinReview>;
