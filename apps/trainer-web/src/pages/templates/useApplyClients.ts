import { useEffect, useRef, useState } from "react";
import { apiClient } from "../../lib/api";
import { pageClientDirectory } from "../../lib/clients";
import { withRelationship, type ApplyClient } from "./shared";

/**
 * The client directory, loaded only when a "Use for client" flow opens (once per
 * open), never with the page (TWL-9b).
 */
export function useApplyClients() {
  const [clients, setClients] = useState<ApplyClient[]>([]);
  const [preparing, setPreparing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function loadClientsThen(open: () => void) {
    if (preparing) return;
    setPreparing(true);
    try {
      const items = await pageClientDirectory((query) => apiClient.listClients(query));
      if (mounted.current) setClients(withRelationship(items));
    } catch {
      if (mounted.current) setClients([]);
    }
    if (!mounted.current) return;
    setPreparing(false);
    open();
  }

  return { clients, preparing, loadClientsThen };
}
