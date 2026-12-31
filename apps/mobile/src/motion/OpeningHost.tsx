import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { Opening } from "./BrandDots";

const OpeningReady = createContext<() => void>(() => undefined);

/** Lays the opening over the app once per launch. The app mounts and loads under it. */
export function OpeningHost({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [over, setOver] = useState(false);
  const markReady = useMemo(() => () => setReady(true), []);
  return (
    <OpeningReady.Provider value={markReady}>
      <View style={{ flex: 1 }}>
        {/* Covered, the app can't be touched: a screen reader must not offer it yet. */}
        <View
          style={{ flex: 1 }}
          aria-hidden={!leaving}
          accessibilityElementsHidden={!leaving}
          importantForAccessibility={leaving ? "auto" : "no-hide-descendants"}
        >
          {children}
        </View>
        {over ? null : (
          <Opening
            ready={ready}
            onLeave={() => setLeaving(true)}
            onDone={() => setOver(true)}
          />
        )}
      </View>
    </OpeningReady.Provider>
  );
}

/** Tells the opening that the first page is known, so it doesn't hold it back. */
export function useOpeningReady(ready: boolean): void {
  const markReady = useContext(OpeningReady);
  useEffect(() => {
    if (ready) markReady();
  }, [markReady, ready]);
}
