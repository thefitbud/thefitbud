import { createContext, useContext, type ReactNode } from "react";
import { Platform, SafeAreaView, StatusBar, type ViewProps } from "react-native";

/**
 * Top inset for Android, which draws the app edge to edge (under the status
 * bar); iOS gets its inset from SafeAreaView.
 */
export const androidTopInset =
  Platform.OS === "android" ? (StatusBar.currentHeight ?? 24) : 0;

/** What the next `SafeArea` down still has to clear. */
const TopInset = createContext(androidTopInset);

/**
 * The root of a full page: clears the status bar on both platforms. A page
 * inside another one adds nothing, so the inset is never applied twice.
 */
export function SafeArea({ style, children, ...props }: ViewProps) {
  const inset = useContext(TopInset);
  return (
    <TopInset.Provider value={0}>
      <SafeAreaView
        {...props}
        style={[style, inset > 0 ? { paddingTop: inset } : null]}
      >
        {children}
      </SafeAreaView>
    </TopInset.Provider>
  );
}

/**
 * Wraps the pages of a full-screen `Modal`: Android already opens a modal's
 * window below the status bar.
 */
export function ModalPages({ children }: { children: ReactNode }) {
  return <TopInset.Provider value={0}>{children}</TopInset.Provider>;
}
