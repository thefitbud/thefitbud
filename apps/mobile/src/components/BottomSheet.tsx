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
import { createThemedStyles } from "../providers/ThemeProvider";

type Props = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  /** When true, only the grab handle and children are shown (child owns the title). */
  headerless?: boolean;
  onDismiss: () => void;
  /**
   * iOS: fires when the Modal has finished leaving (RN `onDismiss`). Use this
   * to open the next sheet; opening in the same tick as `visible` goes false
   * never shows there. No-op on Android/web.
   */
  onClosed?: () => void;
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

export function BottomSheet({
  visible,
  title,
  subtitle,
  headerless = false,
  onDismiss,
  onClosed,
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
          <View style={styles.handle} accessibilityElementsHidden />
          {!headerless && (title || subtitle) ? (
            <View style={styles.headBlock}>
              {title ? (
                <View style={styles.head}>
                  <Text variant="title" style={styles.title}>{title}</Text>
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
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
        {Platform.OS === "android" ? <AndroidKeyboardSpacer active={visible} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Kit `.sheet`: card over the scrim, 22 pt top corners, a fill2 grab handle. */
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
    paddingHorizontal: 21,
    paddingTop: 10,
  },
  sheetNative: {
    maxHeight: "88%",
    minHeight: "42%",
  },
  handle: {
    alignSelf: "center",
    backgroundColor: t.colors.fill2,
    borderRadius: 3,
    height: 5,
    marginBottom: 12,
    width: 38,
  },
  title: { flex: 1 },
  head: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  headBlock: { marginBottom: 14 },
  subtitle: {
    marginTop: 3,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
}));
