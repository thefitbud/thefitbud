import Svg, { Path } from "react-native-svg";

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
  rest: "M21 13A9 9 0 0 1 11 3a9 9 0 0 0 10 10Z",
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
