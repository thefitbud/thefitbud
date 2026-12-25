import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { resolveApiBaseUrl } from "../lib/api";
import { reportError } from "../lib/reportError";

/** Signed addresses for photos, by media id. A photo that fails stays an empty tile. */
export function usePhotoUris(ids: readonly string[], where: string): Record<string, string> {
  const { api } = useAuth();
  const [uris, setUris] = useState<Record<string, string>>({});
  const key = ids.join(",");
  useEffect(() => {
    let live = true;
    for (const id of key ? key.split(",") : []) {
      api
        .getDownloadTarget(id)
        .then((target) => {
          if (!live) return;
          const url = /^https?:/i.test(target.downloadUrl)
            ? target.downloadUrl
            : `${resolveApiBaseUrl()}${target.downloadUrl}`;
          setUris((current) => ({ ...current, [id]: url }));
        })
        .catch((err: unknown) => reportError(where, err));
    }
    return () => {
      live = false;
    };
  }, [api, key, where]);
  return uris;
}
