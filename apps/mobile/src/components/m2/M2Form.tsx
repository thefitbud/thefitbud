import type { ReactNode } from "react";
import {
  Pressable,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { Minus, Plus } from "lucide-react-native";
import {
  defaultTextStyle,
  fontFamilyMedium,
  fontFamilySemiBold,
  spacing,
} from "@fitbud/ui-mobile";
import { Text } from "../Text";
import { inputSelectionProps } from "../Field";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

export function M2Field({
  label,
  children,
  help,
}: {
  label: string;
  children: ReactNode;
  help?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {help ? <Text style={styles.fieldHelp}>{help}</Text> : null}
    </View>
  );
}

type InputProps = {
  value: string;
  onChangeText?: (text: string) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  readOnly?: boolean;
  focused?: boolean;
  inputProps?: TextInputProps;
};

export function M2InputRow({
  value,
  onChangeText,
  prefix,
  suffix,
  readOnly,
  focused,
  inputProps,
}: InputProps) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View
      style={[
        styles.inputRow,
        readOnly && styles.inputRowRo,
        focused && styles.inputRowFocus,
      ]}
    >
      {prefix}
      {readOnly ? (
        <Text style={styles.inputText}>{value}</Text>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor={theme.colors.ink3}
          {...inputSelectionProps(theme.colors)}
          keyboardAppearance={theme.scheme}
          style={styles.inputText}
          {...inputProps}
        />
      )}
      {suffix}
    </View>
  );
}

type RadioProps = {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
};

export function RadioCard({
  title,
  subtitle,
  selected,
  onPress,
  disabled,
}: RadioProps) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.radc, selected && styles.radcOn]}
    >
      <View style={[styles.radioDot, selected && styles.radioDotOn]} />
      <View style={styles.radcText}>
        <Text style={[styles.radcTitle, selected && styles.radcTitleOn]}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.radcSub}>{subtitle}</Text> : null}
      </View>
    </Pressable>
  );
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function DayPills({
  selected,
  onToggle,
  disabled,
}: {
  selected: string[];
  onToggle: (day: string) => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.dayRow}>
      {DAY_LABELS.map((day) => {
        const on = selected.includes(day);
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onToggle(day)}
            style={[styles.dayPill, on && styles.dayPillOn]}
          >
            <Text style={[styles.dayPillText, on && styles.dayPillTextOn]}>
              {day}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function NumberStepper({
  value,
  unit,
  step = 0.5,
  min = 4,
  max = 12,
  onChange,
  disabled,
}: {
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.stepperCard}>
      <Text style={styles.stepperValue}>
        {value}{" "}
        {unit ? <Text style={styles.stepperUnit}>{unit}</Text> : null}
      </Text>
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Decrease"
          disabled={disabled || value <= min}
          onPress={() => onChange(Math.max(min, value - step))}
          style={styles.stepperBtn}
        >
          <Minus size={18} color={theme.colors.onStepper} strokeWidth={2.2} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Increase"
          disabled={disabled || value >= max}
          onPress={() => onChange(Math.min(max, value + step))}
          style={styles.stepperBtn}
        >
          <Plus size={18} color={theme.colors.onStepper} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  );
}

export function YesNoToggle({
  value,
  onChange,
  disabled,
}: {
  value: boolean | undefined;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.ynRow}>
      {(["Yes", "No"] as const).map((label) => {
        const selected = value === (label === "Yes");
        return (
          <Pressable
            key={label}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(label === "Yes")}
            style={[styles.ynBtn, selected && styles.ynBtnOn]}
          >
            <Text style={[styles.ynText, selected && styles.ynTextOn]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function QuestionHeading({
  children,
  hint,
}: {
  children: string;
  hint?: string;
}) {
  const styles = useStyles();
  return (
    <Text style={styles.qh}>
      {children}
      {hint ? <Text style={styles.qhHint}> {hint}</Text> : null}
    </Text>
  );
}

export function NoteCallout({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.note}>
      {icon}
      <Text style={styles.noteText}>{children}</Text>
    </View>
  );
}

export function Card2({
  children,
  style,
}: {
  children: ReactNode;
  style?: object;
}) {
  const styles = useStyles();
  return <View style={[styles.c2, style]}>{children}</View>;
}

const useStyles = createThemedStyles((t) => ({
  field: {
    marginTop: spacing.md,
  },
  fieldLabel: {
    color: t.colors.ink,
    fontFamily: fontFamilyMedium,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 5,
    marginHorizontal: 2,
  },
  fieldHelp: {
    color: t.colors.ink3,
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 2,
    marginTop: 6,
  },
  inputRow: {
    alignItems: "center",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  inputRowRo: {
    backgroundColor: t.colors.fill,
    color: t.colors.ink3,
  },
  inputRowFocus: {
    borderColor: t.colors.currentEdge,
    borderWidth: 2,
  },
  inputText: {
    ...defaultTextStyle,
    color: t.colors.ink,
    flex: 1,
    fontSize: 16,
    paddingVertical: spacing.sm,
  },
  radc: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderRadius: t.radii.meal,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.sm,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  radcOn: {
    backgroundColor: t.colors.current,
    borderColor: t.colors.currentEdge,
    borderWidth: 1,
  },
  radioDot: {
    borderColor: t.colors.line2,
    borderRadius: 11,
    borderWidth: 2,
    height: 22,
    width: 22,
  },
  radioDotOn: {
    borderColor: t.colors.brand,
    borderWidth: 6,
  },
  radcText: {
    flex: 1,
  },
  radcTitle: {
    color: t.colors.ink,
    fontSize: 14,
    fontWeight: "700",
  },
  radcTitleOn: {
    color: t.colors.ink,
  },
  radcSub: {
    color: t.colors.ink3,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 1,
  },
  dayRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  dayPill: {
    alignItems: "center",
    borderColor: t.colors.line2,
    borderRadius: t.radii.button,
    borderWidth: 1,
    height: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  dayPillOn: {
    backgroundColor: t.colors.brandTint,
    borderColor: t.colors.brand,
    borderWidth: 1,
  },
  dayPillText: {
    color: t.colors.ink2,
    fontSize: 13,
    fontWeight: "600",
  },
  dayPillTextOn: {
    color: t.colors.brandInk,
  },
  stepperCard: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  stepperValue: {
    color: t.colors.ink,
    fontSize: 21,
    fontWeight: "700",
  },
  stepperUnit: {
    color: t.colors.ink3,
    fontSize: 13,
    fontWeight: "500",
  },
  stepper: {
    backgroundColor: t.colors.stepper,
    borderRadius: 14,
    flexDirection: "row",
    gap: 6,
    padding: 4,
  },
  stepperBtn: {
    alignItems: "center",
    backgroundColor: t.colors.stepperBtn,
    borderRadius: 10,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  ynRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  ynBtn: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderRadius: t.radii.button,
    borderWidth: 1,
    flex: 1,
    height: 46,
    justifyContent: "center",
  },
  ynBtnOn: {
    backgroundColor: t.colors.brandTint,
    borderColor: t.colors.brand,
  },
  ynText: {
    color: t.colors.ink2,
    fontSize: 14,
    fontWeight: "600",
  },
  ynTextOn: {
    color: t.colors.brandInk,
  },
  qh: {
    color: t.colors.ink,
    fontFamily: fontFamilySemiBold,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.45,
    lineHeight: 22,
    marginBottom: spacing.sm,
    marginTop: spacing.lg,
  },
  qhHint: {
    color: t.colors.ink3,
    fontSize: 12,
    fontWeight: "400",
    letterSpacing: 0,
  },
  note: {
    backgroundColor: t.colors.brandTint,
    borderColor: t.colors.brandTint,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  noteText: {
    color: t.colors.ink,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  c2: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.card,
    borderWidth: 1,
    padding: spacing.lg,
  },
}));
