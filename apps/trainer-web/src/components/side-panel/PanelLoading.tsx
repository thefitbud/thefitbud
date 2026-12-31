import "./side-panel.css";

/** Where an item's title and age go while it loads. */
export function PanelTitleLoading() {
  return (
    <div className="sp-item-tx sp-wait" aria-hidden>
      <span className="ui-skel is-title" />
      <span className="ui-skel is-sub" />
    </div>
  );
}

/** The shape of one item while it loads: the card with the facts, then a line. */
export function PanelLoading() {
  return (
    <div className="sp-wait" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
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
