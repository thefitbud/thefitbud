import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  View,
  type PressableProps,
} from "react-native";
import type { Theme } from "@fitbud/ui-mobile";
import { Glyph } from "./Glyph";
import { Text } from "./Text";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/**
 * v3 button variants (DESIGN-SYSTEM-v3 §5, kit `.btn.*`):
 * - `primary`: brand fill, on-brand label (the text colour inverted; no shadow).
 * - `secondary`: fill, ink label.
 * - `tint`: brand tint, brand-ink label.
 * - `outline`: card with a line2 edge, ink label.
 * - `danger`: crit fill, on-brand label. `dangerQuiet`: crit tint, crit label.
 *   `dangerText`: no fill, crit label.
 * - `text`: no fill, brand label.
 * - `whatsapp`: outline with the WhatsApp green edge (a wa.me redirect, never a send).
 * Legacy names stay for existing call sites: `tinted` → tint, `tertiary` and
 * `ghost` → text, `destructive` → danger.
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tint"
  | "outline"
  | "danger"
  | "dangerQuiet"
  | "dangerText"
  | "text"
  | "whatsapp"
  /** @deprecated Use tint. */
  | "tinted"
  /** @deprecated Use text. */
  | "tertiary"
  /** @deprecated Use text. */
  | "ghost"
  /** @deprecated Use danger. */
  | "destructive";

type Resolved = Exclude<ButtonVariant, "tinted" | "tertiary" | "ghost" | "destructive">;

const ALIASES: Partial<Record<ButtonVariant, Resolved>> = {
  tinted: "tint",
  tertiary: "text",
  ghost: "text",
  destructive: "danger",
};

type Props = PressableProps & {
  label: string;
  loading?: boolean;
  /** What is happening, beside the spinner ("Deleting…"). Without it, only the spinner. */
  loadingLabel?: string;
  variant?: ButtonVariant;
  /** `sm` is the kit's 38 pt button; it keeps a 44 pt tap target. */
  size?: "md" | "sm";
  /** Optional leading icon (e.g. WhatsApp glyph). */
  icon?: ReactNode;
  /** Label on the left, arrow on the right: the action that opens the next step. */
  arrow?: boolean;
};

/** Label colour token per variant. */
function labelColor(theme: Theme, variant: Resolved): string {
  const c = theme.colors;
  switch (variant) {
    case "primary":
      return c.onSolid;
    case "danger":
      return c.onBrand;
    case "secondary":
    case "tint":
    case "outline":
      return c.brandInk;
    case "dangerQuiet":
    case "dangerText":
      return c.crit;
    case "text":
      return c.brand;
    default:
      return c.ink;
  }
}

export function Button({
  label,
  loading = false,
  loadingLabel,
  variant = "primary",
  size = "md",
  disabled,
  icon,
  arrow = false,
  style,
  ...rest
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const isDisabled = Boolean(disabled || loading);
  const resolved: Resolved = ALIASES[variant] ?? (variant as Resolved);
  // Loading keeps full strength; only a real disable fades.
  const greyed = Boolean(disabled) && !loading;
  const color = labelColor(theme, resolved);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={(state) => [
        styles.base,
        size === "sm" && styles.small,
        styles[resolved],
        greyed && styles.disabled,
        state.pressed && !isDisabled && styles.pressed,
        typeof style === "function" ? style(state) : style,
      ]}
      {...rest}
    >
      {loading && loadingLabel ? (
        <View style={styles.row}>
          <ActivityIndicator color={color} />
          <Text style={[styles.label, size === "sm" && styles.labelSmall, { color }]}>
            {loadingLabel}
          </Text>
        </View>
      ) : loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={[styles.row, arrow ? styles.rowArrow : null]}>
          {icon}
          <Text style={[styles.label, size === "sm" && styles.labelSmall, { color }]}>
            {label}
          </Text>
          {arrow ? <Glyph name="arrow" color={color} size={20} /> : null}
        </View>
      )}
    </Pressable>
  );
}

/** @deprecated Prefer Button — kept for existing call sites during Batch 0. */
export { Button as PrimaryButton };

const useStyles = createThemedStyles((t) => ({
  base: {
    minHeight: 46,
    borderRadius: t.radii.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: t.spacing.sm,
  },
  small: {
    minHeight: t.touchTarget,
    minWidth: t.touchTarget,
    borderRadius: t.radii.buttonSm,
    paddingHorizontal: 14,
  },
  rowArrow: { alignSelf: "stretch", justifyContent: "space-between" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: t.spacing.sm,
  },
  primary: {
    backgroundColor: t.colors.solid,
  },
  secondary: {
    backgroundColor: t.colors.brandTint,
  },
  tint: {
    backgroundColor: t.colors.brandTint,
  },
  outline: {
    backgroundColor: t.colors.card,
    borderWidth: 1,
    borderColor: t.colors.line2,
  },
  danger: {
    backgroundColor: t.colors.crit,
  },
  dangerQuiet: {
    backgroundColor: t.colors.critTint,
  },
  dangerText: {
    backgroundColor: "transparent",
  },
  text: {
    backgroundColor: "transparent",
  },
  whatsapp: {
    backgroundColor: t.colors.card,
    borderWidth: 1.5,
    // WhatsApp's own brand green: a third-party mark, the same in both themes.
    // eslint-disable-next-line fitbud-theme/no-hard-coded-colour
    borderColor: "#25D366",
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.88,
  },
  label: {
    ...t.text.body.style,
    fontWeight: "600",
  },
  labelSmall: {
    fontSize: 13,
  },
}));
