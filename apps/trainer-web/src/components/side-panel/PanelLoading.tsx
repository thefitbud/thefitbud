import "./side-panel.css";

/** The shape of one item while it loads: its title and age, the card with the facts, a line. */
export function PanelLoading() {
  return (
    <div className="sp-wait" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <span className="ui-skel is-title" />
      <span className="ui-skel is-sub" />
      <div className="sp-wait-card" aria-hidden>
        {["58%", "40%", "48%"].map((width) => (
          <span key={width} className="sp-wait-row">
            <span className="ui-skel" />
            <span className="ui-skel" style={{ width }} />
          </span>
        ))}
      </div>
      <span className="ui-skel is-line" />
    </div>
  );
}
