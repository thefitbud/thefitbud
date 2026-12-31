import {
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { SafeArea } from "./SafeArea";
import type { ReactNode } from "react";
import { spacing } from "@fitbud/ui-mobile";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { BrandMark } from "./BrandMark";
import { PAGE_PADDING } from "./pagePadding";
import { Text } from "./Text";

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /**
   * `toast` is a floating slot above the tab bar (no bar border) for
   * snackbars like frame 05 Mark reviewed Undo.
   */
  footerVariant?: "bar" | "toast";
  /** `app` matches the trainee design: no product stamp, canvas background. */
  chrome?: "page" | "app";
  /** Auth screens use the Honest Week mark instead of the wordmark. */
  brandDisplay?: "text" | "mark" | "none";
  /**
   * Header block drawn edge to edge above the content (`Mast`). It replaces
   * the built-in title block and colours the area behind the status bar.
   */
  mast?: ReactNode;
  /** When false, omit the in-screen title block (shell provides AppTopBar). */
  showHeader?: boolean;
  refreshing?: boolean;
  /**
   * Pull-to-refresh handler. List screens should pass this (with `refreshing`)
   * instead of a manual Refresh button; screens that omit it still render fine.
   */
  onRefresh?: () => void;
  /**
   * Opt this screen in to dark (Z12-36): set it once the screen is migrated
   * to v3 tokens in its own W12 task. Without it the screen renders light
   * whatever the system says, because unmigrated content still uses v2 light
   * colours. Z12-58 checks that every screen sets it.
   */
  v3?: boolean;
};

/** Screen container. Light unless `v3` opts the screen in to the system theme. */
export function Screen({ v3 = false, ...props }: Props) {
  if (!v3) return <ScreenBody {...props} />;
  return (
    <ThemeScope scheme="system">
      <ScreenBody {...props} />
    </ThemeScope>
  );
}

function ScreenBody({
  title,
  subtitle,
  children,
  footer,
  footerVariant = "bar",
  chrome = "page",
  brandDisplay,
  mast,
  showHeader = true,
  refreshing,
  onRefresh,
}: Omit<Props, "v3">) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <SafeArea
      style={[styles.safe, mast ? styles.safeMast : null]}
      accessibilityRole="summary"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, mast ? styles.contentMast : null]}
        keyboardShouldPersistTaps="handled"
        // iPhone: the field being typed in stays above the keyboard, and a drag
        // puts the keyboard away. Android resizes the window by itself.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing ?? false}
              onRefresh={onRefresh}
              tintColor={theme.colors.ink3}
              colors={[theme.colors.brand]}
              progressBackgroundColor={theme.colors.card}
            />
          ) : undefined
        }
      >
        <View
          // `main` is a web/ARIA landmark, not an Android accessibilityRole:
          // react-native-web renders role="main" as <main>, and on Android the
          // `role` prop goes through the nullable Role.fromValue, so it is
          // ignored instead of throwing. See apps/mobile/src/components/accessibilityRole.test.ts.
          role="main"
          style={styles.main}
        >
          {mast ? <View style={styles.mast}>{mast}</View> : null}
          {showHeader && !mast ? (
            <>
              {chrome === "page"
                ? (() => {
                    const display = brandDisplay ?? "text";
                    if (display === "none") return null;
                    if (display === "mark") {
                      return (
                        <View style={styles.markBrand}>
                          <BrandMark size={40} />
                        </View>
                      );
                    }
                    return (
                      <Text style={styles.brand} accessibilityRole="header">
                        FitBud
                      </Text>
                    );
                  })()
                : null}
              <Text
                variant="largeTitle"
                style={[styles.title, chrome === "app" ? styles.titleApp : null]}
                accessibilityRole="header"
                accessibilityLabel={title}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text variant="body" tone="ink2" style={styles.subtitle} accessibilityRole="text">
                  {subtitle}
                </Text>
              ) : null}
            </>
          ) : null}
          <View style={styles.body}>{children}</View>
        </View>
      </ScrollView>
      {footer ? (
        <View
          style={
            footerVariant === "toast" ? styles.toastFooter : styles.footer
          }
        >
          {footer}
        </View>
      ) : null}
    </SafeArea>
  );
}


const useStyles = createThemedStyles((t) => ({
  safe: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  safeMast: { backgroundColor: t.colors.mast },
  scroll: { backgroundColor: t.colors.bg },
  content: {
    paddingBottom: 26,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 18,
  },
  contentMast: { paddingTop: 0 },
  mast: {
    marginBottom: 12,
    marginHorizontal: -PAGE_PADDING,
  },
  main: {
    flexGrow: 1,
  },
  brand: {
    ...t.text.label.style,
    color: t.colors.brand,
    fontSize: 13,
    letterSpacing: 1.1,
    marginBottom: spacing.sm,
  },
  markBrand: {
    marginBottom: spacing.sm,
  },
  title: {
    marginBottom: spacing.sm,
  },
  titleApp: {
    marginBottom: spacing.xs,
  },
  subtitle: {
    marginBottom: spacing.lg,
  },
  body: {
    flexGrow: 1,
  },
  footer: {
    paddingHorizontal: PAGE_PADDING,
    paddingBottom: spacing.lg,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: t.colors.line,
    backgroundColor: t.colors.mast,
  },
  toastFooter: {
    backgroundColor: "transparent",
    paddingBottom: spacing.md,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 0,
  },
}));
