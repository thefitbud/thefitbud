import { Platform, type SwitchProps } from "react-native";
import type { ColorTokens } from "@fitbud/ui-mobile";

/**
 * A switch that is on looks like any other chosen control: navy, or white with
 * a navy thumb in dark. Never green, which is kept for finished work.
 */
export function switchColors(
  colors: ColorTokens,
  on: boolean,
): Pick<SwitchProps, "trackColor" | "thumbColor" | "ios_backgroundColor"> {
  return {
    trackColor: { true: colors.solid, false: colors.line2 },
    thumbColor: on ? colors.onSolid : colors.white,
    ios_backgroundColor: colors.line2,
    // react-native-web colours the thumb of an "on" switch through its own prop.
    ...(Platform.OS === "web" ? { activeThumbColor: colors.onSolid } : {}),
  };
}
