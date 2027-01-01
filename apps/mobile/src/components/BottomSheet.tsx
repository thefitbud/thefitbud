import { useEffect, useState, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { IconButton } from "./IconTile";
import { Text } from "./Text";
import { spacing } from "@fitbud/ui-mobile";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";

type Props = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  /** The child draws its own title and close button. */
  headerless?: boolean;
  onDismiss: () => void;
  /**
   * iOS: fires when the Modal has finished leaving (RN `onDismiss`). Use this
   * to open the next sheet; opening in the same tick as `visible` goes false
   * never shows there. No-op on Android/web.
   */
  onClosed?: () => void;
  /** Stays above the scrolling content (a search box). */
  pinned?: ReactNode;
  /** Stays below the scrolling content (the sheet's buttons). */
  footer?: ReactNode;
  /** A new value starts the content at the top: for a sheet with steps. */
  scrollKey?: string;
  children: ReactNode;
};

/**
 * Android: a spacer as tall as the keyboard while it is up. A `statusBarTranslucent` modal is
 * not resized by `adjustResize`, so the keyboard covered the weight value and
 * Save on Android (Z14-9); iOS is handled by `KeyboardAvoidingView` padding.
 */
function AndroidKeyboardSpacer({ active }: { active: boolean }) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!active) {
      setHeight(0);
      return;
    }
    const show = Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
      setHeight(0);
    };
  }, [active]);
  // The root is bottom-anchored, so a spacer under the sheet lifts it above the keyboard.
  return height > 0 ? <View style={{ height }} testID="sheet-keyboard-spacer" /> : null;
}

/**
 * Every sheet follows the system theme itself: some are opened from the app
 * shell, outside any page's ThemeScope, and drew a white sheet in dark mode.
 */
export function BottomSheet(props: Props) {
  // A forced dark parent (the gallery and its tests) stays dark.
  const forcedDark = useTheme().scheme === "dark";
  return (
    <ThemeScope scheme={forcedDark ? "dark" : "system"} drivesSystemBars={false}>
      <Sheet {...props} />
    </ThemeScope>
  );
}

function Sheet({
  visible,
  title,
  subtitle,
  headerless = false,
  onDismiss,
  onClosed,
  pinned,
  footer,
  scrollKey,
  children,
}: Props) {
  const styles = useStyles();
  const isWeb = Platform.OS === "web";
  const isIos = Platform.OS === "ios";
  return (
    <Modal
      animationType="slide"
      transparent
      statusBarTranslucent={Platform.OS === "android"}
      visible={visible}
      onRequestClose={onDismiss}
      onDismiss={onClosed}
    >
      {/* iOS does not resize a transparent modal for the keyboard, so pad the
          bottom-anchored sheet by the keyboard height (Android uses the spacer below; ate out, portion, resolve and note sheets). */}
      <KeyboardAvoidingView
        accessibilityViewIsModal
        behavior={isIos ? "padding" : undefined}
        style={[styles.root, !isWeb ? styles.rootNative : null]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss sheet"
          style={styles.scrim}
          onPress={onDismiss}
        />
        <View style={[styles.sheet, !isWeb ? styles.sheetNative : null]}>
          {!headerless && (title || subtitle) ? (
            <View style={styles.headBlock}>
              {title ? (
                <View style={styles.head}>
                  <Text variant="title" accessibilityRole="header" style={styles.title}>
                    {title}
                  </Text>
                  <IconButton
                    icon="close"
                    tone="brand"
                    accessibilityLabel="Close"
                    onPress={onDismiss}
                  />
                </View>
              ) : null}
              {subtitle ? (
                <Text variant="subhead" style={styles.subtitle}>{subtitle}</Text>
              ) : null}
            </View>
          ) : null}
          {pinned ? <View style={styles.pinned}>{pinned}</View> : null}
          <ScrollView
            key={scrollKey}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
        {Platform.OS === "android" ? <AndroidKeyboardSpacer active={visible} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The prototype's `.sheet`: title and close on one line, as tall as its content. */
const SHEET_PADDING = 21;

const useStyles = createThemedStyles((t) => ({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  rootNative: {
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: t.colors.scrim,
  },
  sheet: {
    backgroundColor: t.colors.card,
    borderTopLeftRadius: t.radii.sheet,
    borderTopRightRadius: t.radii.sheet,
    // Dark has no shadows: depth is the card on the scrim plus a 1 px edge (DESIGN-SYSTEM-v3 §4).
    borderTopWidth: t.scheme === "dark" ? 1 : 0,
    borderColor: t.colors.edge,
    maxHeight: "92%",
    paddingBottom: spacing.xl,
    paddingHorizontal: SHEET_PADDING,
    paddingTop: 18,
  },
  sheetNative: {
    maxHeight: "88%",
  },
  title: { flex: 1 },
  head: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginRight: -3,
  },
  headBlock: { marginBottom: 14 },
  subtitle: {
    marginTop: 3,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    // As wide as the sheet: a scroll area cuts off the shadow of a tile at its edge.
    marginHorizontal: -SHEET_PADDING,
  },
  pinned: { marginBottom: 10 },
  footer: { gap: 9, paddingTop: 4 },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
    paddingHorizontal: SHEET_PADDING,
  },
}));
