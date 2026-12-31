/**
 * The FitBud mark as the sign that something is loading: the three days fill one
 * after another, then today's ring lights up. Drawn here, not an image, so each dot
 * can move. The words for screen readers come from the element around it. `once` fills the
 * days a single time, for a moment that has an end.
 */
export function LogoLoader({
  size = 40,
  onNavy = false,
  once = false,
}: {
  size?: number;
  onNavy?: boolean;
  once?: boolean;
}) {
  return (
    <svg
      className={["ui-logo-loader", onNavy ? "is-on-navy" : "", once ? "is-once" : ""]
        .filter(Boolean)
        .join(" ")}
      viewBox="0 34 100 32"
      width={size}
      height={size * 0.32}
      aria-hidden="true"
    >
      {[14, 38, 62].map((x, index) => (
        <circle key={x} cx={x} cy="50" r="10.8" style={{ animationDelay: `${index * 0.14}s` }} />
      ))}
      <circle className="is-today" cx="86" cy="50" r="9" style={{ animationDelay: "0.42s" }} />
    </svg>
  );
}
