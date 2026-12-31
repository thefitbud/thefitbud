import { useEffect, useState } from "react";
import { storeLinks } from "../../lib/storeLinks";
import { Modal } from "../ui";
import "./get-app.css";

/** The coach app is for a phone: on a computer each store comes with a code to scan. */
export function GetAppDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { apple, google } = storeLinks();
  return (
    <Modal open={open} onClose={onClose} title="Get the coach app">
      <p className="get-app-lead">
        <span className="get-app-scan">Point your phone&apos;s camera at a code. </span>
        Sign in with the same account you use here.
      </p>
      <div className="get-app">
        <Store name="iPhone" store="App Store" url={apple} />
        <Store name="Android" store="Google Play" url={google} />
      </div>
    </Modal>
  );
}

function Store({ name, store, url }: { name: string; store: string; url: string }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("qrcode")
      .then(({ default: QRCode }) => QRCode.toDataURL(url, { width: 296, margin: 0 }))
      .then((data) => {
        if (live) setCode(data);
      })
      // Without the code there is still the link under it.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <figure>
      {code ? <img src={code} width={148} height={148} alt="" /> : <span className="ui-skel" />}
      <figcaption>
        <b>{name}</b>
        <a className="ui-btn ui-btn-secondary" href={url} target="_blank" rel="noreferrer">
          {store}
        </a>
      </figcaption>
    </figure>
  );
}
