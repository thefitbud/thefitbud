import { Platform, type SwitchProps } from "react-native";
import type { ColorTokens } from "@fitbud/ui-mobile";

/**
 * A switch that is on looks like any other chosen control: navy, or white in
 * dark. Never green, which is kept for finished work.
 *
 * The iPhone draws the knob inside its track, so in dark a navy knob sits on
 * white. Android's knob hangs over the track, where navy would vanish into the
 * dark card, so there the knob is the white part and the track is grey.
 */
export function switchColors(
  colors: ColorTokens,
  on: boolean,
): Pick<SwitchProps, "trackColor" | "thumbColor" | "ios_backgroundColor"> {
  const knobOverhangs = Platform.OS !== "ios";
  const darkKnob = colors.onSolid !== colors.white;
  const whiteKnob = knobOverhangs && darkKnob;
  const knobOn = whiteKnob ? colors.solid : colors.onSolid;
  const knobOff = whiteKnob ? colors.ink3 : colors.white;
  return {
    trackColor: { true: whiteKnob ? colors.ink4 : colors.solid, false: colors.line2 },
    thumbColor: on ? knobOn : knobOff,
    ios_backgroundColor: colors.line2,
    // react-native-web colours the thumb of an "on" switch through its own prop.
    ...(Platform.OS === "web" ? { activeThumbColor: knobOn } : {}),
  };
}
