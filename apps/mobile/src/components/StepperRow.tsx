import { useState, type ReactNode } from "react";
import { Pressable, TextInput, View } from "react-native";
import { fontFamilyBold } from "@fitbud/ui-mobile";
import { inputSelectionProps } from "./Field";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** A setting on one line: label, then minus, the value, plus. */
export function StepperRow({
  label,
  detail,
  onLess,
  onMore,
  lessLabel,
  moreLabel,
  divider = false,
  children,
}: {
  label: string;
  detail?: string | null;
  /** Leave out at the end of the range: the button greys. */
  onLess?: (() => void) | undefined;
  onMore?: (() => void) | undefined;
  lessLabel?: string;
  moreLabel?: string;
  divider?: boolean;
  /** The value: a string, or an input. */
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.row, divider ? styles.rule : null]}>
      <View style={styles.copy}>
        <Text variant="bodyStrong">{label}</Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
      </View>
      <View style={styles.control}>
        <Step icon="minus" label={lessLabel ?? `Less, ${label}`} onPress={onLess} />
        {typeof children === "string" ? (
          <View style={styles.box} accessibilityLabel={`${label}, ${children}`}>
            <Text style={styles.value}>{children}</Text>
          </View>
        ) : (
          children
        )}
        <Step icon="plus" label={moreLabel ?? `More, ${label}`} onPress={onMore} />
      </View>
    </View>
  );
}

function Step({
  icon,
  label,
  onPress,
}: {
  icon: "minus" | "plus";
  label: string;
  onPress: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const disabled = !onPress;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed || disabled ? styles.faded : null]}
    >
      <Glyph name={icon} size={18} color={colors.brandInk} />
    </Pressable>
  );
}

function clean(text: string, decimals: boolean): string {
  const kept = text.replace(",", ".").replace(decimals ? /[^\d.]/g : /\D/g, "");
  const [whole = "", ...rest] = kept.split(".");
  return rest.length > 0 ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

/** The value box on its own: a number that can be typed. Empty means not set, unless `required`. */
export function NumberBox({
  label,
  value,
  onChange,
  min,
  max,
  decimals = false,
  required = false,
}: {
  label: string;
  value: number | null;
  onChange: (next: number | null) => void;
  min: number;
  max: number;
  decimals?: boolean;
  /** Emptying the box keeps the value until another is typed. */
  required?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  // What is being typed ("12.") and the value it stands for. A button or a
  // limit that changes the value puts the real one back in the box.
  const [draft, setDraft] = useState<{ text: string; value: number | null } | null>(null);
  const [focused, setFocused] = useState(false);
  const shown = draft && draft.value === value ? draft.text : value == null ? "" : String(value);
  return (
    <TextInput
      accessibilityLabel={label}
      value={shown}
      placeholder="–"
      placeholderTextColor={theme.colors.ink3}
      keyboardType={decimals ? "decimal-pad" : "number-pad"}
      keyboardAppearance={theme.scheme}
      selectTextOnFocus
      maxLength={6}
      {...inputSelectionProps(theme.colors)}
      onFocus={() => setFocused(true)}
      onChangeText={(text) => {
        const next = clean(text, decimals);
        const typed = next === "" || next === "." ? null : Number(next);
        const kept = typed == null ? (required ? value : null) : Math.min(max, Math.max(min, typed));
        setDraft(typed != null && typed > max ? null : { text: next, value: kept });
        if (kept !== value) onChange(kept);
      }}
      onBlur={() => {
        setDraft(null);
        setFocused(false);
      }}
      style={[styles.box, styles.value, styles.input, focused ? styles.focused : null]}
    />
  );
}

/** A number with minus and plus. Plus on an empty value starts at `start`. */
export function NumberRow({
  label,
  detail,
  value,
  onChange,
  step = 1,
  min = 1,
  max,
  start = min,
  decimals = false,
  required,
  divider,
}: {
  label: string;
  detail?: string | null;
  value: number | null;
  onChange: (next: number | null) => void;
  step?: number;
  min?: number;
  max: number;
  start?: number;
  decimals?: boolean;
  required?: boolean;
  divider?: boolean;
}) {
  return (
    <StepperRow
      label={label}
      detail={detail}
      divider={divider}
      onLess={
        value != null && value > min ? () => onChange(Math.max(min, value - step)) : undefined
      }
      onMore={
        value == null
          ? () => onChange(start)
          : value < max
            ? () => onChange(Math.min(max, value + step))
            : undefined
      }
    >
      <NumberBox
        label={label}
        value={value}
        onChange={onChange}
        min={min}
        max={max}
        decimals={decimals}
        required={required ?? false}
      />
    </StepperRow>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    columnGap: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    minHeight: 62,
    paddingVertical: 8,
    rowGap: 6,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  copy: { flexGrow: 1, flexShrink: 1, gap: 2, minWidth: 90 },
  control: { alignItems: "center", flexDirection: "row", gap: 6 },
  step: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: t.touchTarget,
    justifyContent: "center",
    width: t.touchTarget,
  },
  faded: { opacity: 0.45 },
  box: {
    alignItems: "center",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.tile,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: t.touchTarget,
    minWidth: 66,
    paddingHorizontal: 10,
  },
  value: {
    color: t.colors.ink,
    fontSize: 15,
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
    textAlign: "center",
  },
  input: { fontFamily: fontFamilyBold, paddingHorizontal: 6, paddingVertical: 0, width: 66 },
  focused: { borderColor: t.colors.currentEdge, borderWidth: 2, paddingHorizontal: 5 },
}));
