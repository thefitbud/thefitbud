import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { PlanContent } from "@fitbud/contracts";
import { reportError } from "../../lib/reportError";
import { contentProblem, lostInstructions } from "./planEdit";

export type DraftDoc = { title: string; content: PlanContent };
export type StoredDraft = DraftDoc & { recordVersion: number };

/** Where a draft lives: a client's plan version, or a template. */
export type DraftStore = {
  /** Resolves to what is stored now. */
  save: (
    doc: DraftDoc,
    recordVersion: number,
  ) => Promise<{ recordVersion: number; content: PlanContent }>;
  /** The stored copy as it is now; null when it can't be edited any more. */
  read: () => Promise<StoredDraft | null>;
};

export type SaveState =
  | "saved"
  | "waiting"
  | "saving"
  /** Can't be stored as it is (no name, nothing in it). */
  | "invalid"
  | "failed"
  /** Someone saved another copy since this one was read. */
  | "conflict"
  /** Published, or deleted, somewhere else. */
  | "closed";

const TYPING_MS = 800;

/**
 * The content as text, whatever order its keys came in, without exercise
 * instructions, and without ids: a saved template comes back with new ones.
 */
function print(content: PlanContent): string {
  return JSON.stringify(content, (key, value: unknown) => {
    if (key === "id" || value === null) return undefined;
    if (typeof value !== "object" || Array.isArray(value)) return value;
    const isExercise = "setTargets" in value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([name]) => !(isExercise && name === "instructions"))
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  });
}

/** Exercise instructions are left out: the API may have replaced those (see `lostInstructions`). */
function same(a: DraftDoc, b: DraftDoc): boolean {
  return a.title === b.title && print(a.content) === print(b.content);
}

/**
 * Keeps a draft saved while it is edited: one save at a time, each on top of
 * the record version the last one returned. A copy saved elsewhere is never
 * written over without asking.
 */
export function usePlanDraft(initial: StoredDraft, store: DraftStore) {
  const [doc, setDoc] = useState<DraftDoc>({ title: initial.title, content: initial.content });
  const [state, setState] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef(doc);
  const version = useRef(initial.recordVersion);
  const edits = useRef(0);
  const stored = useRef(0);
  const stopped = useRef(false);
  /** The last copy sent whose answer never came: it may be the stored one. */
  const unanswered = useRef<DraftDoc | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(true);
  const storeRef = useRef(store);
  storeRef.current = store;

  const show = useCallback((next: SaveState, why: string | null = null) => {
    if (!live.current) return;
    setState(next);
    setProblem(why);
  }, []);

  const run = useCallback(async (): Promise<boolean> => {
    let resent = -1;
    const landed = (at: number, sent: DraftDoc, now: { recordVersion: number; content: PlanContent }) => {
      version.current = now.recordVersion;
      unanswered.current = null;
      // Once the exercise is in the stored copy, sending it again keeps the coach's words.
      if (resent !== at && lostInstructions(sent.content, now.content)) resent = at;
      else stored.current = at;
    };
    while (stored.current !== edits.current) {
      if (stopped.current) return false;
      const at = edits.current;
      const next = { ...current.current, title: current.current.title.trim() };
      const why = contentProblem(next.title, next.content);
      if (why) {
        show("invalid", why);
        return false;
      }
      show("saving");
      try {
        landed(at, next, await storeRef.current.save(next, version.current));
      } catch (err) {
        const code = err instanceof ApiClientError ? err.code : "";
        const status = err instanceof ApiClientError ? err.status : 0;
        if (code.endsWith("_VERSION_CONFLICT")) {
          const theirs = await storeRef.current.read().catch(() => undefined);
          if (theirs && same(theirs, next)) {
            // Our own save, whose answer was lost on the way.
            landed(at, next, theirs);
            continue;
          }
          if (theirs && unanswered.current && same(theirs, unanswered.current)) {
            // An earlier save of ours: this edit goes on top of it.
            unanswered.current = null;
            version.current = theirs.recordVersion;
            continue;
          }
          stopped.current = true;
          show(theirs === null ? "closed" : "conflict");
          return false;
        }
        if (code === "PLAN_VERSION_IMMUTABLE" || status === 404) {
          stopped.current = true;
          show("closed");
          return false;
        }
        unanswered.current = next;
        reportError("plan-editor.save", err);
        show("failed", userFacingMessage(err, { fallback: "Couldn't save the draft." }));
        return false;
      }
    }
    show("saved");
    return true;
  }, [show]);

  /** Saves what is not saved yet. False when something stands in the way. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!running.current) {
      running.current = run().finally(() => {
        running.current = null;
      });
    }
    return running.current;
  }, [run]);

  const change = useCallback(
    (next: DraftDoc, when: "now" | "typing" = "now") => {
      current.current = next;
      edits.current += 1;
      setDoc(next);
      if (stopped.current) return;
      if (timer.current) clearTimeout(timer.current);
      if (when === "now") {
        // A save in flight picks this edit up when it lands.
        void flush();
        return;
      }
      show("waiting");
      timer.current = setTimeout(() => void flush(), TYPING_MS);
    },
    [flush, show],
  );

  /** After a conflict: write this copy over the other one, or take the other one. */
  const settle = useCallback(
    async (keep: "mine" | "theirs"): Promise<void> => {
      try {
        const theirs = await storeRef.current.read();
        if (!theirs) {
          show("closed");
          return;
        }
        version.current = theirs.recordVersion;
        stopped.current = false;
        if (keep === "theirs") {
          current.current = { title: theirs.title, content: theirs.content };
          stored.current = edits.current;
          if (live.current) setDoc(current.current);
          show("saved");
        } else {
          await flush();
        }
      } catch (err) {
        reportError("plan-editor.conflict", err);
        show("conflict", userFacingMessage(err, { fallback: "Couldn't load the other copy." }));
      }
    },
    [flush, show],
  );

  // Leaving by a swipe or a notification still saves the last edit.
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (stored.current !== edits.current && !stopped.current) void flush();
    };
  }, [flush]);

  return {
    doc,
    state,
    problem,
    change,
    flush,
    settle,
    /** The record version of the last save. */
    recordVersion: () => version.current,
    /** Whether anything was changed since the editor opened. */
    touched: () => edits.current > 0,
    /** Nothing more is saved (the draft was published or deleted here). */
    stop: useCallback(() => {
      stopped.current = true;
    }, []),
  };
}
