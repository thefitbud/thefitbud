import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { BackLink } from "../../components/BackLink";
import { previousPath } from "../../layout/pageScroll";

/** The list itself: all of Templates, or one of its type tabs. */
const LIST = /^\/templates(\/(workouts|diets|full-plans|checkins|onboarding))?$/;

/** Whether the page before this one was a Templates list, so going back is one step. */
export function cameFromList(): boolean {
  const from = previousPath();
  return from !== null && LIST.test(from.split("?")[0]!);
}

/**
 * "‹ Templates". Coming from the list, it goes back to it as the trainer left it
 * (tab, filters, place); after a deep link it opens the list fresh.
 */
export function BackToTemplates() {
  const navigate = useNavigate();
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (!cameFromList()) return;
    event.preventDefault();
    navigate(-1);
  }
  return (
    <BackLink to="/templates" onClick={onClick}>Templates</BackLink>
  );
}
