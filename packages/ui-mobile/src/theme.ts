/**
 * Mobile theme: `themes.light` / `themes.dark` carry the mobile palette, radii
 * and text variants (`palette.ts`, `typography.ts`). The app picks one with
 * `ThemeProvider` / `useTheme()`; `<Screen v3>` opts a screen in to dark.
 *
 * The v2 exports below (`colors`, `semanticColors`, `radii`, `ringColors`) are
 * deprecated. They carry the same light palette so a component that still
 * reads them matches; do not add new uses.
 */
import { spacing as tokenSpacing, type ColorScheme } from "@fitbud/tokens";
import {
  mobileDarkColors,
  mobileLightColors,
  mobileLayout,
  mobileRadii,
  type ColorToken,
  type ColorTokens,
} from "./palette.js";
import { registeredFonts, textVariants, type TextVariant, type VariantStyle } from "./typography.js";

export type { ColorScheme, ColorToken, ColorTokens };

export type Theme = {
  scheme: ColorScheme;
  /** Colour tokens for this scheme (ink, ink2, bg, card, brand, onBrand, …). */
  colors: ColorTokens;
  radii: typeof mobileRadii;
  spacing: typeof tokenSpacing;
  /** Gutter, tile inset and the gaps between tiles and sections. */
  layout: typeof mobileLayout;
  text: Readonly<Record<TextVariant, VariantStyle>>;
  /** 44 pt minimum tap target (AGENTS.md). */
  touchTarget: number;
};

function buildTheme(scheme: ColorScheme): Theme {
  return {
    scheme,
    colors: scheme === "dark" ? mobileDarkColors : mobileLightColors,
    radii: mobileRadii,
    spacing: tokenSpacing,
    layout: mobileLayout,
    text: textVariants,
    touchTarget: 44,
  };
}

export const themes: Readonly<Record<ColorScheme, Theme>> = {
  light: buildTheme("light"),
  dark: buildTheme("dark"),
};

/**
 * Default body text style for React Native `Text` / `TextInput`, applied
 * globally by `FontsProvider` once Inter has loaded, so copy never falls back
 * to the platform UI font.
 */
export const defaultTextStyle = {
  fontFamily: registeredFonts.regular,
} as const;

const light = mobileLightColors;

/** @deprecated light only; use `useTheme().colors`. */
export const colors = {
  deepNavy: light.ink,
  indigo: light.brand,
  coral: light.coral,
  softCoral: light.artSun,
  paleLavender: light.brandTint,
  nearBlack: light.ink,
  darkGrey: light.ink2,
  midGrey: light.ink3,
  lightGrey: light.line,
  white: light.white,
  success: light.done,
  warning: light.warn,
  error: light.crit,
  info: light.info,
  background: light.bg,
  card: light.card,
} as const;

/** @deprecated light only; use `useTheme().colors` (crit/critTint, warn/warnTint, …). */
export const semanticColors = {
  critical: { fill: light.critTint, text: light.critInk },
  attention: { fill: light.warnTint, text: light.warnInk },
  positive: { fill: light.doneTint, text: light.doneInk },
  info: { fill: light.infoTint, text: light.infoInk },
  neutral: { fill: light.fill, text: light.ink2 },
  brandSelected: { fill: light.brandTint, text: light.brandInk },
  destructive: light.crit,
} as const;

/** @deprecated use `useTheme().radii`. */
export const radii = {
  card: mobileRadii.card,
  control: mobileRadii.button,
  pill: mobileRadii.full,
} as const;

export const spacing = tokenSpacing;

/** @deprecated 48 was the v2 value; v3 primitives use `useTheme().touchTarget` (44). */
export const touchTargetMin = 48;

/** @deprecated use `useTheme().colors` (brand, protein, carbs, fat, fill2). */
export const ringColors = {
  kcal: light.brand,
  protein: light.protein,
  carbs: light.carbs,
  fat: light.fat,
  track: light.fill2,
} as const;
