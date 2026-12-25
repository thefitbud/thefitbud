import markUrl from "../../assets/logo/runnerup-honest-week-mark.svg";
import markWhiteUrl from "../../assets/logo/honest-week-mark-white.svg";

/**
 * Honest Week mark + "FitBud" as live text (TWF-1 item 1, D-TWF1-1).
 * `onNavy` uses the brand's own white mark, for the navy sidebar (D-WEB-6).
 */
export function LogoLockup({ onNavy = false }: { onNavy?: boolean }) {
  return (
    <span className={onNavy ? "ui-lockup is-on-navy" : "ui-lockup"}>
      <span className="ui-lockup-mark">
        <img src={onNavy ? markWhiteUrl : markUrl} alt="" />
      </span>
      <span className="ui-lockup-words">FitBud</span>
    </span>
  );
}
