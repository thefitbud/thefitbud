import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../providers/ThemeProvider";

/** The prototype's icon set: 24-unit line icons, drawn in one stroke. */
const PATHS = {
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  lift: "M6 5v14M3 9v6M18 5v14M21 9v6M6 12h12",
  meal: "M3 11h18c-1 9-17 9-18 0ZM9 7l1-3M14 7l1-3M8 21h8",
  chart: "M4 20v-7m6 7V4m6 16V9m5 11v-5",
  more: "M4 12h.3m7.5 0h.3m7.5 0h.3",
  cloudCheck: "M7 18H6a5 5 0 1 1 1-10 6 6 0 0 1 11 1 4.5 4.5 0 0 1 0 9H7m2-5 2 2 4-4",
  cloudAlert: "M7 18H6a5 5 0 1 1 1-10 6 6 0 0 1 11 1 4.5 4.5 0 0 1 0 9H7m5-8v3m0 2.5v.1",
  cloud: "M7 18H6a5 5 0 1 1 1-10 6 6 0 0 1 11 1 4.5 4.5 0 0 1 0 9h-1M12 20V11m-4 4 4-4 4 4",
  bell: "M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3ZM10 21h4",
  calendar: "M3 6h18v15H3zM7 3v6m10-6v6M3 12h18m-12 4 2 2 4-4",
  next: "m9 6 6 6-6 6",
  back: "m15 6-6 6 6 6",
  down: "m6 9 6 6 6-6",
  run: "M2 13h5l3-9 4 16 3-7h5",
  // The prototype's own path closes on itself and shows one curve: this is the moon it means.
  rest: "M20.5 13.5A8.7 8.7 0 1 1 10.5 3.5a7 7 0 0 0 10 10Z",
  check: "m5 12 4 4L19 6",
  close: "M6 6l12 12M6 18 18 6",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2c0-7 16-7 16 0v2",
  people:
    "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2c0-7 14-7 14 0v2M17 4q7 3 0 7m1 4q5 1 4 6",
  book: "M5 3h15v18H5q-3-2 0-5h15M4 4v13m5-9h6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  camera: "M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  edit: "M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  swap: "M4 8h15l-4-4m5 12H5l4 4",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.1",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  note: "M5 3h14v18H5ZM9 8h6m-6 4h6m-6 4h3",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  up: "m6 15 6-6 6 6",
  message: "M4 4h16v12H10l-5 4v-4H4ZM8 8.5h8M8 12h5",
  play: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 8.5v7l5.5-3.5Z",
  skip: "M5 5v14l10-7ZM19 5v14",
  pause: "M8 5v14M16 5v14",
  timer: "M20 13.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 9v4.5l2.5 2M9.5 2.5h5",
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6",
  trophy: "M7 4h10v6a5 5 0 0 1-10 0ZM7 6H3q0 5 4 5M17 6h4q0 5-4 5M12 15v5M8 20h8",
  alert: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7.5v5.5m0 3v.1",
  lock: "M5 11h14v10H5ZM8 11V7a4 4 0 0 1 8 0v4",
  photo: "M3 4h18v16H3ZM10 9.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM4 18l5-5 3 3 4-4 5 5",
  share: "M12 15V3M8 7l4-4 4 4M5 12v9h14v-9",
  phone: "M7 2h10v20H7ZM11 18.5h2",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z",
  mail: "M3 5h18v14H3ZM4 6l8 7 8-7",
  exit: "M10 4H4v16h6M9 12h11m-4-4 4 4-4 4",
  moon: "M20.5 13.5A8.7 8.7 0 1 1 10.5 3.5a7 7 0 0 0 10 10Z",
  store: "M4 10v10h16V10M3 10l2-6h14l2 6c0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0ZM10 20v-5h4v5",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4.2 4.2 0 0 0-6-6L11.5 6.9M14 10a4 4 0 0 0-6-.4l-3 3a4.2 4.2 0 0 0 6 6l1.5-1.5",
  sliders: "M4 7h9m5 0h2M4 17h2m5 0h9M18 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
} as const;

export type GlyphName = keyof typeof PATHS;

/** Decorative: the control or text next to it carries the words. */
export function Glyph({
  name,
  color,
  size = 21,
  strokeWidth,
}: {
  name: GlyphName;
  color: string;
  size?: number;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth ?? (name === "more" ? 4 : 1.8)}
      />
    </Svg>
  );
}

/**
 * The arrow at the end of a row that opens something. One size and one colour
 * everywhere; the nudge puts its tip on the tile's text edge, not the edge of
 * the icon's own box.
 */
export function RowArrow({ disabled = false }: { disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={rowArrow}>
      <Glyph name="next" size={18} color={disabled ? colors.ink4 : colors.ink3} />
    </View>
  );
}

const rowArrow = { marginRight: -5 } as const;
