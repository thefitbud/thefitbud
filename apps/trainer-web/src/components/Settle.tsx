import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LoadingCards } from "./StatePanels";
import "./settle.css";

/** After this long the page shows with whatever is still loading in its own card. */
const LONGEST_WAIT_MS = 1500;

/** What a card says while its own data is on the way. */
const LOADING = '[aria-busy="true"], [data-loading]';

/**
 * A page made of cards that each load their own data. The cards show together once
 * they all have it, so no button moves away under a finger (D-WEB-43). It only waits
 * the first time; a later refresh changes the cards in place.
 */
export function Settle({ label, children }: { label: string; children: ReactNode }) {
  const cards = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(false);

  useLayoutEffect(() => {
    const node = cards.current;
    if (settled || !node) return;
    const check = () => {
      if (!node.querySelector(LOADING)) setSettled(true);
    };
    check();
    const watch = new MutationObserver(check);
    watch.observe(node, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-busy", "data-loading"],
    });
    const cap = window.setTimeout(() => setSettled(true), LONGEST_WAIT_MS);
    return () => {
      watch.disconnect();
      window.clearTimeout(cap);
    };
  }, [settled]);

  return (
    <div className={settled ? "settle" : "settle is-waiting"}>
      <div ref={cards} className="settle-cards">
        {children}
      </div>
      {settled ? null : <LoadingCards rail label={label} />}
    </div>
  );
}
