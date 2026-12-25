import type { StyleProp, ViewStyle } from "react-native";
import { Notice } from "./Notice";

/** One quiet line above saved content: what is shown, and what has to wait. */
export function OfflineNote({
  text,
  style,
}: {
  text: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Notice icon="cloudAlert" text={text} style={[{ marginBottom: 12 }, style]} />
  );
}
