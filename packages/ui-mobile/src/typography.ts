import { Platform, type TextStyle } from "react-native";
import { v3FontFamily } from "@fitbud/tokens";
import { mobileTypeScale, type ColorToken } from "./palette.js";

/**
 * Font family names registered by the app's `FontsProvider` through expo-font
 * (`@expo-google-fonts/inter` and `@expo-google-fonts/noto-sans-devanagari`).
 * Use these on native and Expo web; the CSS stack is only for plain web CSS.
 */
export const registeredFonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semiBold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  devanagari: "NotoSansDevanagari_400Regular",
} as const;

export const fontFamily = registeredFonts.regular;
export const fontFamilyMedium = registeredFonts.medium;
export const fontFamilySemiBold = registeredFonts.semiBold;
export const fontFamilyBold = registeredFonts.bold;

/**
 * Hindi-ready body stack (Noto Sans Devanagari). On native, glyphs Inter does
 * not have fall back to the system Devanagari face; this family is for copy
 * that is wholly Devanagari.
 */
export const fontFamilyDevanagari = Platform.select({
  web: `${registeredFonts.devanagari}, ${v3FontFamily}`,
  default: registeredFonts.devanagari,
});

/** The registered Inter face for a weight (expo-font registers one face per weight). */
export function interFamilyForWeight(weight: TextStyle["fontWeight"]): string {
  const numeric =
    typeof weight === "number"
      ? weight
      : weight === "bold"
        ? 700
        : weight === "normal" || weight === undefined
          ? 400
          : Number.parseInt(String(weight), 10);
  if (!Number.isFinite(numeric) || numeric <= 400) return registeredFonts.regular;
  if (numeric <= 500) return registeredFonts.medium;
  if (numeric <= 600) return registeredFonts.semiBold;
  return registeredFonts.bold;
}

export type TextVariant = keyof typeof mobileTypeScale;

export type VariantStyle = {
  /** Size, line height, weight, tracking; no colour and no family (Text maps weight → Inter face). */
  style: TextStyle;
  /** Default colour token for the variant (ink unless the scale says otherwise). */
  color: ColorToken;
};

/** The prototype's text variants (`mobileTypeScale`); number variants use tabular digits. */
export const textVariants: Readonly<Record<TextVariant, VariantStyle>> = Object.fromEntries(
  Object.entries(mobileTypeScale).map(([name, spec]) => {
    const { color, ...style } = { color: "ink" as ColorToken, ...spec };
    const text: TextStyle = name.startsWith("number")
      ? { ...style, fontVariant: ["tabular-nums"] }
      : style;
    return [name, { style: text, color }];
  }),
) as Record<TextVariant, VariantStyle>;

/**
 * @deprecated v2 sizes, kept so unmigrated screens keep their layout. New code
 * uses `textVariants` through the app's themed `Text variant=…`.
 */
export const typeScale = {
  caption: 12,
  body: 14,
  bodyLarge: 14,
  title: 17,
  headline: 20,
  display: 27,
} as const;

/** @deprecated v2 text styles (now in Inter), kept for unmigrated screens. */
export const textStyles = {
  display: {
    fontFamily: fontFamilyBold,
    fontSize: typeScale.display,
    fontWeight: "700" as const,
  },
  headline: {
    fontFamily: fontFamilyBold,
    fontSize: typeScale.headline,
    fontWeight: "700" as const,
  },
  title: {
    fontFamily: fontFamilySemiBold,
    fontSize: typeScale.title,
    fontWeight: "600" as const,
  },
  body: {
    fontFamily,
    fontSize: typeScale.body,
    fontWeight: "400" as const,
  },
  bodyMedium: {
    fontFamily: fontFamilyMedium,
    fontSize: typeScale.body,
    fontWeight: "500" as const,
  },
  label: {
    fontFamily: fontFamilyMedium,
    fontSize: 14,
    fontWeight: "500" as const,
  },
  caption: {
    fontFamily: fontFamilyMedium,
    fontSize: typeScale.caption,
    fontWeight: "500" as const,
  },
} as const;
