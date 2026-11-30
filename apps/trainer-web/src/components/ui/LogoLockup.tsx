import markUrl from "../../assets/logo/runnerup-honest-week-mark.svg";

/** Honest Week mark + "FitBud" as live text (TWF-1 item 1, D-TWF1-1). */
export function LogoLockup() {
  return (
    <span className="ui-lockup">
      <span className="ui-lockup-mark">
        <img src={markUrl} alt="" />
      </span>
      <span className="ui-lockup-words">FitBud</span>
    </span>
  );
}
