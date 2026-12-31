import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { AttentionRow } from "./attentionRows";

/**
 * The client's panel beside a list (D-W7-2, D-WEB-41). The address says what is open:
 * `?client=` for a client's open items, `?exception=` for the one to show.
 */
export function useClientPanel(rows: readonly AttentionRow[]) {
  const [params, setParams] = useSearchParams();
  const exceptionId = params.get("exception");
  const clientId = params.get("client");
  const isOpen = Boolean(exceptionId || clientId);
  // DR1 QA F2: a quick reopen of the same item can land before the close commits, so the
  // panel never remounts; a new number tells it this is a fresh open.
  const [openSeq, setOpenSeq] = useState(0);
  // HB1: a second close (Escape landing right after a close, before the address changes)
  // never pushes an extra history entry.
  const openRef = useRef(false);
  openRef.current = Boolean(exceptionId);
  // DR2: Back before the close committed brings the same item back without a new render,
  // so only the address says that the panel is open again and can be closed.
  useEffect(() => {
    const onPopState = () => {
      openRef.current = new URLSearchParams(window.location.search).has("exception");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /** Opens a client's items, on one of them if it is named. */
  const openClient = useCallback(
    (id: string, exception?: string) => {
      setOpenSeq((n) => n + 1);
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("ask");
          next.set("client", id);
          if (exception) next.set("exception", exception);
          else next.delete("exception");
          return next;
        },
        // Going from client to client keeps one step: Back closes the panel.
        { replace: isOpen },
      );
    },
    [isOpen, setParams],
  );

  const close = useCallback(() => {
    if (!openRef.current) return;
    openRef.current = false;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("exception");
      return next;
    });
  }, [setParams]);

  // RP-05 (W13-13): the client after the open panel's client in the Needs attention
  // order. Once that client leaves the list (all resolved), the client that followed it
  // stays next while it still waits; otherwise the first other client waiting.
  const nextRef = useRef<{ from: string; id: string } | null>(null);
  const nextClient = useMemo(() => {
    if (!clientId) return null;
    const idx = rows.findIndex((row) => row.group.relationshipId === clientId);
    let next: AttentionRow | undefined;
    if (idx >= 0) {
      next = rows[idx + 1];
      nextRef.current = next ? { from: clientId, id: next.group.relationshipId } : null;
    } else {
      const remembered = nextRef.current?.from === clientId ? nextRef.current.id : null;
      next =
        rows.find((row) => row.group.relationshipId === remembered) ??
        rows.find((row) => row.group.relationshipId !== clientId);
    }
    return next ? { id: next.group.relationshipId, name: next.group.traineeDisplayName } : null;
  }, [clientId, rows]);

  return { exceptionId, clientId, openSeq, openClient, close, nextClient };
}
