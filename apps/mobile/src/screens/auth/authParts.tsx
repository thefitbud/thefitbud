import { useRef, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeArea } from "../../components/SafeArea";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { HeaderBack } from "../../components/HeaderBack";
import { Mast } from "../../components/Mast";
import { PAGE_PADDING } from "../../components/pagePadding";
import { Eye, EyeOff } from "lucide-react-native";
import { defaultTextStyle } from "@fitbud/ui-mobile";
import { BrandMark } from "../../components/BrandMark";
import { Button } from "../../components/Button";
import { inputSelectionProps } from "../../components/Field";
import { Text } from "../../components/Text";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../../providers/ThemeProvider";
import { Glyph } from "../../components/Glyph";

/**
 * Shared v3 pieces for the sign-in, onboarding and system screens (TR-01*,
 * TR-02*, TR-21, TR-24, TM-08*). They read every colour from the theme, so the
 * screens built from them follow the system light or dark setting (D-W12-12).
 * Screen-level only: the frozen primitives (D-W12-29) are reused, not changed.
 */

type PageProps = {
  /** Back chevron (kit `.nav` back); omitted on a first screen. */
  onBack?: () => void;
  backLabel?: string;
  /** FitBud mark and word above the title (TR-01a). */
  brand?: boolean;
  title?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** After the content, at the bottom of the page (legal links). */
  footer?: ReactNode;
  /** Always on screen under the page: the one action of a long form. */
  bar?: ReactNode;
  testID?: string;
};

/**
 * Where a code went. A code asked for with a mobile number is emailed to the
 * address on that account (D-MFX1-40), which this page does not know.
 */
export function codeSentLine(identifier: string): string {
  return identifier.includes("@")
    ? `Sent to ${identifier.trim()}.`
    : "Sent to the email address on your account.";
}

/** A v3 page that follows the system theme: optional back, large title, lead. */
export function AuthPage({
  onBack,
  backLabel = "Back",
  brand = false,
  title,
  subtitle,
  children,
  footer,
  bar,
  testID,
}: PageProps) {
  // Android's Back does what the page's own Back does (D-MFX1-50).
  useHardwareBack(() => onBack?.(), Boolean(onBack));
  return (
    <ThemeScope scheme="system">
      <AuthPageBody
        onBack={onBack}
        backLabel={backLabel}
        brand={brand}
        title={title}
        subtitle={subtitle}
        footer={footer}
        bar={bar}
        testID={testID}
      >
        {children}
      </AuthPageBody>
    </ThemeScope>
  );
}

function AuthPageBody({
  onBack,
  backLabel,
  brand,
  title,
  subtitle,
  children,
  footer,
  bar,
  testID,
}: PageProps) {
  const styles = usePageStyles();
  return (
    <SafeArea style={[styles.safe, onBack ? styles.safeMast : null]} testID={testID}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, onBack ? styles.contentMast : null]}
          keyboardShouldPersistTaps="handled"
        >
          <View role="main" style={styles.main}>
            {onBack ? (
              <Mast
                title={title ?? ""}
                subtitle={typeof subtitle === "string" ? subtitle : undefined}
                leading={
                  <HeaderBack
                    label="Back"
                    accessibilityLabel={backLabel}
                    testID="auth-back"
                    onPress={onBack}
                  />
                }
                style={styles.mast}
              >
                {subtitle && typeof subtitle !== "string" ? subtitle : null}
              </Mast>
            ) : (
              <>
                {brand ? (
                  <View style={styles.brandRow}>
                    <BrandMark wordmark size={40} />
                  </View>
                ) : null}
                {title ? (
                  <Text variant="largeTitle" style={styles.title} accessibilityRole="header">
                    {title}
                  </Text>
                ) : null}
                {typeof subtitle === "string" ? (
                  <Text variant="body" tone="ink2" style={styles.subtitle}>
                    {subtitle}
                  </Text>
                ) : (
                  subtitle
                )}
              </>
            )}
            {children}
          </View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </ScrollView>
        {bar ? <View style={styles.bar}>{bar}</View> : null}
      </KeyboardAvoidingView>
    </SafeArea>
  );
}

const usePageStyles = createThemedStyles((t) => ({
  safe: { flex: 1, backgroundColor: t.colors.bg },
  safeMast: { backgroundColor: t.colors.mast },
  scroll: { backgroundColor: t.colors.bg, flex: 1 },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.xl,
  },
  main: { flexGrow: 1 },
  contentMast: { paddingTop: 0 },
  mast: { marginBottom: 18, marginHorizontal: -PAGE_PADDING },
  brandRow: {
    marginBottom: 36,
    marginTop: t.spacing.md,
  },
  title: { marginBottom: t.spacing.sm },
  subtitle: { lineHeight: 22, marginBottom: t.spacing.lg },
  footer: { marginTop: t.spacing.xl },
  bar: {
    backgroundColor: t.colors.mast,
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    paddingBottom: t.spacing.sm,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 10,
  },
}));

/** Kit `.field-err`: alert icon and crit text under a field. */
export function InlineError({ message, testID }: { message: string; testID?: string }) {
  const theme = useTheme();
  const styles = useInlineStyles();
  return (
    <View
      style={styles.row}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <Glyph name="alert" color={theme.colors.crit} size={16} />
      <Text tone="crit" style={styles.text}>
        {message}
      </Text>
    </View>
  );
}

/** Kit `.banner.crit` with a clock (TR-01f): a wait, not a wrong entry. */
export function WaitBanner({ message }: { message: string }) {
  const theme = useTheme();
  const styles = useInlineStyles();
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Glyph name="clock" color={theme.colors.critInk} size={20} />
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

const useInlineStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginHorizontal: 2,
    marginTop: -t.spacing.sm,
    marginBottom: t.spacing.md,
  },
  text: { flex: 1, fontSize: 13, lineHeight: 18 },
  banner: {
    alignItems: "center",
    backgroundColor: t.colors.critTint,
    borderRadius: t.radii.tile,
    flexDirection: "row",
    gap: 11,
    marginBottom: t.spacing.lg,
    padding: 14,
  },
  bannerText: { color: t.colors.critInk, flex: 1, fontSize: 14, lineHeight: 20 },
}));

type AuthInputProps = TextInputProps & {
  label: string;
  /** Fixed text before the value ("+91"). */
  prefix?: string;
  trailing?: ReactNode;
  hint?: string;
  /** What is wrong with this entry; takes the hint's place. */
  error?: string | undefined;
  /** Crit edge with the message shown elsewhere. */
  invalid?: boolean;
  /** Shown, not editable: it came with the invite. */
  locked?: boolean;
};

/** Kit `.field` with something inside the box: a prefix, a lock or the eye. */
export function AuthInput({
  label,
  prefix,
  trailing,
  hint,
  error,
  invalid = false,
  locked = false,
  onFocus,
  onBlur,
  ...rest
}: AuthInputProps) {
  const theme = useTheme();
  const styles = useFieldStyles();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.box,
          focused ? styles.boxFocused : null,
          invalid || error ? styles.boxInvalid : null,
          locked ? styles.boxLocked : null,
        ]}
      >
        {prefix ? (
          <Text tone="ink3" style={styles.prefix}>
            {prefix}
          </Text>
        ) : null}
        {locked ? (
          <Text style={styles.lockedText} numberOfLines={1}>
            {rest.value}
          </Text>
        ) : (
          <TextInput
            placeholderTextColor={theme.colors.ink3}
            {...inputSelectionProps(theme.colors)}
            keyboardAppearance={theme.scheme}
            style={styles.input}
            accessibilityLabel={label}
            {...(error ? { accessibilityHint: error } : {})}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            {...rest}
          />
        )}
        {trailing ??
          (locked ? (
            <View style={styles.lock}>
              <Glyph name="lock" color={theme.colors.ink3} size={18} />
            </View>
          ) : null)}
      </View>
      {error ? (
        <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Glyph name="alert" color={theme.colors.crit} size={16} />
          <Text tone="crit" style={styles.errorText}>
            {error}
          </Text>
        </View>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

type PasswordProps = Omit<
  AuthInputProps,
  "secureTextEntry" | "prefix" | "trailing" | "locked"
>;

/** A password field with the kit's eye toggle inside the input (TR-01a, TR-01d). */
export function PasswordInput(props: PasswordProps) {
  const theme = useTheme();
  const styles = useFieldStyles();
  const [shown, setShown] = useState(false);
  const Icon = shown ? Eye : EyeOff;
  return (
    <AuthInput
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? "Hide password" : "Show password"}
          onPress={() => setShown((value) => !value)}
          style={styles.eye}
        >
          <Icon color={theme.colors.ink3} size={20} strokeWidth={1.8} />
        </Pressable>
      }
    />
  );
}

const useFieldStyles = createThemedStyles((t) => ({
  wrap: { marginBottom: t.spacing.lg },
  label: {
    color: t.colors.ink,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 5,
    marginHorizontal: 2,
  },
  box: {
    alignItems: "center",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 46,
    paddingLeft: 12,
  },
  boxFocused: { borderColor: t.colors.currentEdge, borderWidth: 2, paddingLeft: 11 },
  boxInvalid: { borderColor: t.colors.crit, borderWidth: 2, paddingLeft: 11 },
  boxLocked: { backgroundColor: t.colors.fill },
  prefix: { fontSize: 16, marginRight: 8 },
  lockedText: { color: t.colors.ink2, flex: 1, fontSize: 16 },
  lock: { alignItems: "center", justifyContent: "center", width: 44 },
  hint: { color: t.colors.ink3, fontSize: 13, lineHeight: 18, marginHorizontal: 2, marginTop: 6 },
  error: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginHorizontal: 2,
    marginTop: 6,
  },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18 },
  input: {
    ...defaultTextStyle,
    color: t.colors.ink,
    flex: 1,
    fontSize: 16,
    paddingVertical: 11,
    // The box draws the focus edge; no second browser outline on web.
    outlineWidth: 0,
  },
  eye: { alignItems: "center", height: 44, justifyContent: "center", width: 46 },
}));

type CodeBoxesProps = {
  value: string;
  onChange: (value: string) => void;
  /** Called once six digits are in. */
  onComplete?: (code: string) => void;
  invalid?: boolean;
  autoFocus?: boolean;
};

/** Six code boxes over one hidden input (TR-01c, TR-01g, TR-02a). */
export function CodeBoxes({ value, onChange, onComplete, invalid = false, autoFocus = true }: CodeBoxesProps) {
  const theme = useTheme();
  const styles = useCodeStyles();
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const digits = value.split("");
  // A refused code fills every box, so there is no room to type. The next digit
  // starts a new code instead of being dropped.
  const refused = invalid && value.length === 6;
  return (
    <Pressable
      accessibilityRole="none"
      onPress={() => input.current?.focus()}
      style={styles.row}
    >
      {Array.from({ length: 6 }, (_, index) => {
        const active = focused && !refused && index === Math.min(value.length, 5);
        return (
          <View key={index} style={styles.slot}>
            <View
              testID={`code-box-${index + 1}`}
              style={[
                styles.box,
                active ? styles.boxActive : null,
                refused ? styles.boxInvalid : null,
              ]}
            >
              <Text variant="numberMd" maxFontSizeMultiplier={1.3} style={styles.digit}>
                {digits[index] ?? ""}
              </Text>
            </View>
          </View>
        );
      })}
      <TextInput
        ref={input}
        value={value}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => {
          const typed = refused && text.startsWith(value) ? text.slice(value.length) : text;
          const next = typed.replace(/\D/g, "").slice(0, 6);
          onChange(next);
          if (next.length === 6) onComplete?.(next);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={refused ? 12 : 6}
        keyboardAppearance={theme.scheme}
        accessibilityLabel="6-digit code"
        caretHidden
        style={styles.hidden}
      />
    </Pressable>
  );
}

const useCodeStyles = createThemedStyles((t) => ({
  row: { flexDirection: "row", gap: 8, marginBottom: t.spacing.md },
  // Holds the size: a box with a thicker edge would otherwise take more of the row.
  slot: { aspectRatio: 0.95, flex: 1 },
  box: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
  },
  boxActive: { borderColor: t.colors.currentEdge, borderWidth: 2 },
  boxInvalid: { borderColor: t.colors.crit, borderWidth: 2 },
  // iOS cuts off what is taller than its line, and the variant's own line is 21.
  digit: { color: t.colors.ink, fontSize: 24, lineHeight: 30 },
  // iOS takes no touches below 0.01, and at 0.011 the typed code still showed faintly.
  hidden: {
    color: "transparent",
    height: "100%",
    left: 0,
    opacity: 0.011,
    position: "absolute",
    top: 0,
    width: "100%",
  },
}));

function countdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "Resend in 0:42" and the link it is counting to (TR-01c). */
export function ResendRow({
  seconds,
  busy = false,
  note,
  onResend,
}: {
  /** Left until another code can be asked for. */
  seconds: number;
  busy?: boolean;
  /** Said in the countdown's place while something runs. */
  note?: string | undefined;
  onResend: () => void;
}) {
  const styles = useResendStyles();
  return (
    <View style={styles.row}>
      <Text tone="ink2" style={styles.text}>
        {note ?? (seconds > 0 ? `Resend in ${countdown(seconds)}` : "")}
      </Text>
      <TextLink label="Resend code" disabled={seconds > 0 || busy} onPress={onResend} />
    </View>
  );
}

const useResendStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: t.spacing.md,
  },
  text: { flex: 1, fontSize: 13 },
}));

/** "—— or ——" between two ways to sign in (TR-01a). */
export function OrDivider() {
  const styles = useOrStyles();
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.line} />
      <Text tone="ink3" style={styles.or}>
        or
      </Text>
      <View style={styles.line} />
    </View>
  );
}

const useOrStyles = createThemedStyles((t) => ({
  row: { alignItems: "center", flexDirection: "row", gap: 16, marginVertical: 20 },
  line: { backgroundColor: t.colors.line, flex: 1, height: 1 },
  or: { fontSize: 13 },
}));

/** A text button in the brand colour (kit `.btn.text`), 44 pt tall. */
export function TextLink({
  label,
  onPress,
  align = "center",
  disabled = false,
  accessibilityLabel,
  muted = false,
}: {
  label: string;
  onPress: () => void;
  align?: "center" | "flex-start" | "flex-end";
  disabled?: boolean;
  accessibilityLabel?: string;
  muted?: boolean;
}) {
  const styles = useLinkStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.wrap, { alignSelf: align }]}
    >
      <Text tone={disabled || muted ? "ink3" : "brandInk"} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const useLinkStyles = createThemedStyles(() => ({
  wrap: { justifyContent: "center", minHeight: 44 },
  label: { fontSize: 13, fontWeight: "600" },
}));

type StateProps = {
  /** Icon in the tinted tile; receives the icon colour. */
  icon?: (color: string) => ReactNode;
  /** In place of the icon tile (a tick that draws itself). */
  tile?: ReactNode;
  /** FitBud mark and word at the top, on a page outside the app (TR-02b). */
  brand?: boolean;
  title: string;
  body: string;
  /** Main action (kit `.btn.primary`, or `.btn.tint` with `actionTint`). */
  action?: { label: string; onPress: () => void; icon?: (color: string) => ReactNode; loading?: boolean };
  actionTint?: boolean;
  /** Text action under the main one. */
  link?: { label: string; onPress: () => void };
  onBack?: () => void;
  /** Header title next to Back (TR-23). */
  navTitle?: string;
  testID?: string;
};

/**
 * Centred system state: a tinted icon tile, title, body and up to two
 * actions (TR-21 error, TR-23 unavailable, TR-24 signed out, TM-08b).
 * Follows the system theme.
 */
export function CenteredState(props: StateProps) {
  return (
    <ThemeScope scheme="system">
      <CenteredStateBody {...props} />
    </ThemeScope>
  );
}

function CenteredStateBody({
  icon,
  tile,
  brand = false,
  title,
  body,
  action,
  actionTint = false,
  link,
  onBack,
  navTitle,
  testID,
}: StateProps) {
  const theme = useTheme();
  const styles = useStateStyles();
  const actionColor = actionTint ? theme.colors.brandInk : theme.colors.onSolid;
  return (
    <SafeArea
      style={[styles.safe, onBack || navTitle ? styles.safeMast : null]}
      testID={testID}
    >
      {onBack || navTitle ? (
        <Mast
          title={navTitle ?? ""}
          leading={onBack ? <HeaderBack onPress={onBack} /> : undefined}
        />
      ) : null}
      {brand ? (
        <View style={styles.brand}>
          <BrandMark wordmark size={40} />
        </View>
      ) : null}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View role="main" style={styles.center}>
          {tile ? (
            <View style={styles.ownTile}>{tile}</View>
          ) : (
            <View style={styles.tile}>{icon?.(theme.colors.brandInk)}</View>
          )}
          <Text variant="title" style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text variant="body" tone="ink2" style={styles.body}>
            {body}
          </Text>
          {action ? (
            <View style={styles.actionWrap}>
              <Button
                label={action.label}
                variant={actionTint ? "tint" : "primary"}
                loading={action.loading}
                icon={action.icon?.(actionColor)}
                onPress={action.onPress}
              />
            </View>
          ) : null}
          {link ? <TextLink label={link.label} onPress={link.onPress} /> : null}
        </View>
      </ScrollView>
    </SafeArea>
  );
}

const useStateStyles = createThemedStyles((t) => ({
  safe: { flex: 1, backgroundColor: t.colors.bg },
  safeMast: { backgroundColor: t.colors.mast },
  scroll: { backgroundColor: t.colors.bg, flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 40, paddingBottom: 80 },
  center: { alignItems: "center" },
  brand: {
    backgroundColor: t.colors.bg,
    paddingHorizontal: PAGE_PADDING,
    paddingTop: t.spacing.lg,
  },
  ownTile: { marginBottom: 20 },
  tile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 22,
    height: 72,
    justifyContent: "center",
    marginBottom: 20,
    width: 72,
  },
  title: { fontSize: 20, marginBottom: t.spacing.sm, textAlign: "center" },
  body: { lineHeight: 23, marginBottom: 24, textAlign: "center" },
  actionWrap: { alignSelf: "stretch", marginBottom: t.spacing.sm },
}));
