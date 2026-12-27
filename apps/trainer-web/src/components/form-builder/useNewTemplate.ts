import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { cameFromList } from "../../pages/templates/BackToTemplates";
import { createIdempotencyKey } from "../../lib/idempotency";
import { flash } from "../flash";
import { useLeaveGuard } from "./useLeaveGuard";

/**
 * A template that is not stored yet: nothing is written until the trainer saves, and
 * leaving with something entered asks first. `store` writes it and answers with the
 * saved template's address, or null when it is not ready (the page says why).
 */
export function useNewTemplate({
  dirty,
  store,
}: {
  dirty: boolean;
  store: (keyFor: (body: unknown) => string) => Promise<string | null>;
}) {
  const navigate = useNavigate();
  const guard = useLeaveGuard(dirty);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const attempt = useRef({ body: "", key: "" });

  /** The same key for a retry of the same content, so it is only ever stored once. */
  function keyFor(body: unknown): string {
    const json = JSON.stringify(body);
    if (attempt.current.body !== json) {
      attempt.current = { body: json, key: createIdempotencyKey() };
    }
    return attempt.current.key;
  }

  async function run(): Promise<string | null> {
    if (busy.current) return null;
    busy.current = true;
    setSaving(true);
    try {
      const path = await store(keyFor);
      if (path) flash("Template saved");
      return path;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return {
    saving,
    leaving: guard.leaving,
    stay: guard.stay,
    async save() {
      const path = await run();
      if (path) navigate(path, { replace: true });
    },
    /** Save from the question asked on the way out, then carry on to where they were going. */
    async saveAndLeave() {
      if (busy.current) return;
      if (await run()) guard.leaveReplacing();
      else guard.stay();
    },
    leave: guard.leaveReplacing,
    discard() {
      guard.ask(cameFromList() ? -1 : "/templates");
    },
  };
}

export type NewTemplate = ReturnType<typeof useNewTemplate>;
