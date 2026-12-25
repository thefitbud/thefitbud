import { useEffect, useState } from "react";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { reportError } from "../lib/reportError";

/** The signed-in trainee's name, kept for the app session, keyed by profile. */
const names = new Map<string, string>();

/** The trainee's first name for the Today greeting; null until it is known. */
export function useTraineeFirstName(): string | null {
  const { api, me } = useAuth();
  const key = me?.traineeProfileId ?? null;
  const [name, setName] = useState<string | null>(key ? (names.get(key) ?? null) : null);

  useEffect(() => {
    if (!key) return;
    const known = names.get(key);
    if (known) {
      setName(known);
      return;
    }
    let cancelled = false;
    Promise.resolve()
      .then(() => api.getTraineeProfile())
      .then((profile) => {
        const full = formatPersonName(profile.displayName);
        if (!full) return;
        names.set(key, full);
        if (!cancelled) setName(full);
      })
      .catch((err: unknown) => {
        // The greeting falls back to "Today"; nothing else needs the name.
        reportError("useTraineeFirstName", err);
      });
    return () => {
      cancelled = true;
    };
  }, [api, key]);

  return name?.split(/\s+/)[0] || null;
}
