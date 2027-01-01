import { Children, type ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { SafeArea } from "../../components/SafeArea";
import { spacing } from "@fitbud/ui-mobile";
import { Button } from "../../components/Button";
import { Glyph, RowArrow } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { LinkButton } from "../../components/LinkButton";
import { PAGE_PADDING } from "../../components/pagePadding";
import { Mast } from "../../components/Mast";
import { Text } from "../../components/Text";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../../providers/ThemeProvider";
import { TileClip } from "../../components/TilePart";

/**
 * Settings building blocks (originally the m2 kit), on v3 tokens since Z12-49.
 * Every colour comes from the theme, so a screen inside `M2Page` (which opts
 * its subtree in to the system theme) renders light or dark (D-W12-12). Used
 * outside an opted-in scope (trainer More), they render v3 light.
 */

export function M2Title({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.titleBlock}>
      <Text variant="largeTitle" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="body" tone="ink2" style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/** Heading above a group, e.g. "Preferences". */
export function M2Section({ label }: { label: string }) {
  const styles = useStyles();
  return (
    <Text variant="headline" style={styles.section} accessibilityRole="header">
      {label}
    </Text>
  );
}

export function M2Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <TileClip>{children}</TileClip>
    </View>
  );
}

/** Card of rows with a hairline between them, inset past the icon (kit `.li + .li`). */
export function M2Group({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <M2Card>
      {items.map((child, index) => (
        <View key={index}>
          {index > 0 ? <View style={styles.sep} /> : null}
          {child}
        </View>
      ))}
    </M2Card>
  );
}

export function M2Row({
  icon,
  label,
  hint,
  value,
  onPress,
  tile = "indigo",
  labelColor,
  showChevron = true,
  trailing,
  accessibilityLabel,
  testID,
}: {
  icon?: ReactNode;
  label: string;
  hint?: string;
  value?: string;
  onPress?: () => void;
  /** `indigo` and `neutral` are the kit's neutral fill tile; `done` a green one (Steps); `critical` crit tint. */
  tile?: "indigo" | "neutral" | "critical" | "done" | "info";
  labelColor?: string;
  showChevron?: boolean;
  trailing?: ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const styles = useStyles();
  const body = (
    <>
      {icon ? (
        <View
          style={[
            styles.tile,
            tile === "critical" ? styles.tileCritical : null,
            tile === "done" ? styles.tileDone : null,
            tile === "info" ? styles.tileInfo : null,
          ]}
        >
          {icon}
        </View>
      ) : null}
      <View style={styles.tx}>
        <Text style={[styles.label, labelColor ? { color: labelColor } : null]}>
          {label}
        </Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {value ? <Text style={styles.val}>{value}</Text> : null}
      {trailing}
      {showChevron && onPress ? (
        <RowArrow />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} testID={testID}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={styles.row}
      testID={testID}
    >
      {body}
    </Pressable>
  );
}

export function M2SwitchRow({
  icon,
  label,
  hint,
  value,
  disabled,
  onValueChange,
  onPressText,
  textAccessibilityLabel,
}: {
  icon?: ReactNode;
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (next: boolean) => void;
  /** The label and hint open a detail (a time, meal times); the switch stays a switch. */
  onPressText?: () => void;
  textAccessibilityLabel?: string;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const text = (
    <>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </>
  );
  return (
    <View style={[styles.row, disabled ? styles.dim : null]}>
      {icon ? <View style={styles.tile}>{icon}</View> : null}
      {onPressText ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={textAccessibilityLabel ?? (hint ? `${label}. ${hint}` : label)}
          onPress={onPressText}
          style={styles.tx}
        >
          {text}
        </Pressable>
      ) : (
        <View style={styles.tx}>{text}</View>
      )}
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.fill2, true: theme.colors.done }}
        thumbColor={theme.colors.white}
        ios_backgroundColor={theme.colors.fill2}
      />
    </View>
  );
}

/** Indented row under a parent switch. */
export function M2SubRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, styles.subRow]}
    >
      <View style={styles.tx}>
        <Text style={styles.subLabel}>{label}</Text>
      </View>
      {value ? <Text style={styles.val}>{value}</Text> : null}
      {onPress ? (
        <RowArrow />
      ) : null}
    </Pressable>
  );
}

/** Preset row (`.radc`). */
export function M2Radio({
  label,
  hint,
  selected,
  onPress,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      style={[styles.radio, selected ? styles.radioOn : null]}
    >
      <View style={[styles.radioDot, selected ? styles.radioDotOn : null]} />
      <View style={styles.tx}>
        <Text style={[styles.radioLabel, selected ? styles.radioLabelOn : null]}>
          {label}
        </Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Circular − / +. */
export function M2Stepper({
  value,
  lessLabel,
  moreLabel,
  onDecrement,
  onIncrement,
}: {
  value: string;
  lessLabel: string;
  moreLabel: string;
  onDecrement: () => void;
  onIncrement: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.rstp}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lessLabel}
        onPress={onDecrement}
        style={styles.rstpBtn}
      >
        <Glyph name="minus" size={20} color={theme.colors.onStepper} />
      </Pressable>
      <Text style={styles.rstpValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={moreLabel}
        onPress={onIncrement}
        style={styles.rstpBtn}
      >
        <Glyph name="plus" size={20} color={theme.colors.onStepper} />
      </Pressable>
    </View>
  );
}

/** Every day / Weekdays / Weekends (`.segc`). */
export function M2Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.seg}>
      {options.map((option) => {
        const on = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.id)}
            style={[styles.segItem, on ? styles.segOn : null]}
          >
            <Text style={[styles.segText, on ? styles.segTextOn : null]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function M2Hero({
  icon,
  title,
  subtitle,
  tone = "ok",
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  tone?: "ok" | "wait";
}) {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <View style={[styles.heroTile, tone === "wait" ? styles.heroTileWait : null]}>
        {icon}
      </View>
      <View style={styles.tx}>
        <Text style={styles.heroTitle}>{title}</Text>
        {subtitle ? <Text style={styles.hint}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export function M2Note({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.note}>
      <Text style={styles.noteText}>{children}</Text>
    </View>
  );
}

export function M2Button({
  label,
  onPress,
  disabled,
  variant = "primary",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}) {
  return (
    <Button
      label={label}
      disabled={disabled}
      onPress={onPress}
      variant={variant === "primary" ? "primary" : "tint"}
    />
  );
}

/**
 * A settings page: v3 nav bar (back chevron and a centred title, kit `.nav`),
 * an optional lead line, then the content. Opts its subtree in to the system
 * theme (Z12-49).
 */
export function M2Page(props: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  testID?: string;
  /** Edit sheets (TR-20b, TR-20g): "Cancel" left and a "Save" action right, instead of Back. */
  onCancel?: () => void;
  onSave?: () => void;
  saveDisabled?: boolean;
  saving?: boolean;
}) {
  return (
    <ThemeScope scheme="system">
      <M2PageBody {...props} />
    </ThemeScope>
  );
}

function M2PageBody({
  title,
  subtitle,
  onBack,
  children,
  footer,
  refreshing,
  onRefresh,
  testID,
  onCancel,
  onSave,
  saveDisabled = false,
  saving = false,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  testID?: string;
  /** Edit sheets (TR-20b, TR-20g): "Cancel" left and a "Save" action right, instead of Back. */
  onCancel?: () => void;
  onSave?: () => void;
  saveDisabled?: boolean;
  saving?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <SafeArea style={styles.page} testID={testID}>
      <Mast
        title={title}
        subtitle={subtitle}
        leading={
          onCancel ? (
            <LinkButton label="Cancel" onPress={onCancel} style={styles.navAction} />
          ) : onBack ? (
            <HeaderBack onPress={onBack} />
          ) : undefined
        }
        actions={
          onSave ? (
            <Button
              size="sm"
              label={saving ? "Saving…" : "Save"}
              accessibilityLabel="Save"
              disabled={saveDisabled || saving}
              onPress={onSave}
            />
          ) : undefined
        }
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.pageContent}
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
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  titleBlock: { paddingBottom: t.layout.block },
  subtitle: { marginTop: 4 },
  // Sits in the page's own 16 pt rhythm: 24 above, 12 below.
  section: { marginBottom: t.layout.list - t.layout.block, marginTop: t.layout.section - t.layout.block },
  card: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
  },
  sep: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 64,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 12,
  },
  tile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  tileCritical: { backgroundColor: t.colors.critTint },
  tileDone: { backgroundColor: t.colors.doneTint },
  tileInfo: { backgroundColor: t.colors.infoTint },
  tx: { flex: 1, minWidth: 0 },
  label: { color: t.colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 20 },
  hint: { color: t.colors.ink3, fontSize: 12, lineHeight: 17, marginTop: 2 },
  val: { color: t.colors.ink3, fontSize: 13, lineHeight: 18 },
  subRow: { minHeight: 52, paddingLeft: 64, paddingVertical: 8 },
  subLabel: { color: t.colors.ink2, fontSize: 14, lineHeight: 20 },
  radio: {
    ...t.lift,
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 10,
  },
  radioOn: { backgroundColor: t.colors.current, borderColor: t.colors.currentEdge },
  radioDot: {
    borderColor: t.colors.ink4,
    borderRadius: 11,
    borderWidth: 2,
    height: 22,
    width: 22,
  },
  radioDotOn: { borderColor: t.colors.brand, borderWidth: 6 },
  radioLabel: { color: t.colors.ink2, fontSize: 14, fontWeight: "600", lineHeight: 20 },
  radioLabelOn: { color: t.colors.ink },
  rstp: {
    alignItems: "center",
    backgroundColor: t.colors.stepper,
    borderRadius: 16,
    flexDirection: "row",
    gap: 10,
    padding: 6,
  },
  rstpBtn: {
    alignItems: "center",
    backgroundColor: t.colors.stepperBtn,
    borderRadius: t.radii.button,
    height: 46,
    justifyContent: "center",
    width: 48,
  },
  rstpValue: {
    color: t.colors.ink,
    flex: 1,
    fontSize: 20,
    fontVariant: ["tabular-nums" as const],
    fontWeight: "700",
    lineHeight: 26,
    textAlign: "center",
  },
  seg: {
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.segment,
    flexDirection: "row",
    gap: 2,
    padding: 4,
  },
  segItem: {
    alignItems: "center",
    borderRadius: t.radii.segment - 3,
    flex: 1,
    justifyContent: "center",
    minHeight: 40,
  },
  segOn: { backgroundColor: t.scheme === "dark" ? t.colors.brandTint2 : t.colors.card },
  segText: { color: t.colors.ink3, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  segTextOn: { color: t.colors.brandInk },
  hero: {
    ...t.lift,
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: t.layout.tileInset,
  },
  heroTile: {
    alignItems: "center",
    backgroundColor: t.colors.doneTint,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  heroTileWait: { backgroundColor: t.colors.brandTint },
  heroTitle: { color: t.colors.ink, fontSize: 17, fontWeight: "700", lineHeight: 24 },
  dim: { opacity: 0.45 },
  note: {
    backgroundColor: t.colors.brandTint,
    borderRadius: 14,
    paddingHorizontal: t.layout.tile,
    paddingVertical: 12,
  },
  noteText: { color: t.colors.ink2, fontSize: 13, lineHeight: 18 },
  page: { backgroundColor: t.colors.mast, flex: 1, },
  navAction: { alignSelf: "flex-start", minHeight: 44 },
  scroll: { backgroundColor: t.colors.bg, flex: 1 },
  pageContent: { gap: t.layout.block, paddingBottom: 32, paddingHorizontal: t.layout.gutter, paddingTop: 4 },
  footer: {
    backgroundColor: t.colors.card,
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    paddingBottom: 16,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 11,
  },
}));

export const m2Gap = spacing.md;
export const m2Gutter = PAGE_PADDING;
