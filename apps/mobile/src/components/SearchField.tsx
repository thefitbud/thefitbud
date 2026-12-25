import type { RefObject } from "react";
import { TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { fontFamily } from "@fitbud/ui-mobile";
import { Glyph } from "./Glyph";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/** The rounded search box: magnifier, then the text. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel = placeholder,
  inputRef,
  onFocus,
  autoFocus,
  testID,
  style,
}: {
  value: string;
  onChangeText: (next: string) => void;
  placeholder: string;
  accessibilityLabel?: string;
  inputRef?: RefObject<TextInput | null>;
  onFocus?: () => void;
  autoFocus?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.box, style]}>
      <Glyph name="search" size={19} color={colors.ink3} />
      <TextInput
        ref={inputRef as RefObject<TextInput>}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        autoFocus={autoFocus}
        placeholder={placeholder}
        placeholderTextColor={colors.ink3}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={styles.input}
      />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  box: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderRadius: t.radii.button,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    minHeight: 48,
    paddingHorizontal: 13,
  },
  input: {
    color: t.colors.ink,
    flex: 1,
    fontFamily,
    fontSize: 15,
    minHeight: 46,
    paddingVertical: 0,
  },
}));
