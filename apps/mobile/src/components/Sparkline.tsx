import { useState } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { useTheme } from "../providers/ThemeProvider";

/**
 * A line's shape at a glance, oldest to newest, with the latest point marked.
 * Decorative: the value and its date are always written beside it.
 */
export function Sparkline({
  values,
  height = 26,
  style,
}: {
  values: readonly number[];
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const [measured, setMeasured] = useState(0);
  if (values.length < 2) return null;
  const width = measured > 0 ? measured : 74;
  const inset = 4;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((value, index) => ({
    x: inset + (index / (values.length - 1)) * (width - 2 * inset),
    y: height - inset - ((value - min) / span) * (height - 2 * inset),
  }));
  const last = points[points.length - 1]!;
  return (
    <View
      style={[{ height }, style]}
      onLayout={(event) => setMeasured(Math.floor(event.nativeEvent.layout.width))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height}>
        <Polyline
          points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
          fill="none"
          stroke={colors.track}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={last.x} cy={last.y} r={3} fill={colors.coral} />
      </Svg>
    </View>
  );
}
