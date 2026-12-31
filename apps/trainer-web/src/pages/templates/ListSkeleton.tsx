import "./ListSkeleton.css";

/** The list while it loads: the same card and row height, so nothing jumps. */
export function ListSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <div className="list-skel" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true">
          <span className="ui-skel list-skel-tile" />
          <span className="list-skel-lines">
            <span className="ui-skel" />
            <span className="ui-skel" />
          </span>
        </div>
      ))}
    </div>
  );
}
