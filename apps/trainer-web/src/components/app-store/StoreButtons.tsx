import { storeLinks } from "../../lib/storeLinks";

/** For someone who needs the app and not this site. */
export function StoreButtons() {
  const { apple, google } = storeLinks();
  return (
    <div className="auth-store-links">
      <a className="button-secondary" href={apple}>
        App Store
      </a>
      <a className="button-secondary" href={google}>
        Google Play
      </a>
    </div>
  );
}
