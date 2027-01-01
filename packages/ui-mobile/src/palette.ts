/**
 * Mobile palette, type scale and radii (decision MPX-1, owner, 24 Dec 2026).
 *
 * The owner's implementation prototype is the visual reference for the mobile
 * app. Its values live here, not in `@fitbud/tokens`, because trainer web
 * reads that package and is designed separately. Keys are the v3 token names,
 * so every themed component picks the new look up; `MOBILE_ONLY` adds the few
 * the prototype needs on top.
 *
 * Light and dark values are both the prototype's own (its dark theme came with
 * the 24 Dec 2026 style reference). `solid` is separate from `brand` because in
 * dark a filled button is a deep violet with white text, while links and icons
 * are a pale violet.
 * `palette.test.ts` measures every text and background pair in both themes.
 */
import {
  v3DarkColors,
  v3LightColors,
  v3Radii,
  type ColorTokens as SharedColorTokens,
} from "@fitbud/tokens";

type MobileOnly = {
  /** Filled violet control and its text (`.primary`, selected chip, current number). */
  solid: string;
  onSolid: string;
  /** White header block at the top of a tab (`.mast`). */
  mast: string;
  /** Round-square icon button inside the header block. */
  mastBtn: string;
  /** Selected day in the week strip, its text, and its "logged" mark. */
  day: string;
  onDay: string;
  dayMark: string;
  /** Progress fill and tick colours (`.track i`, `.ticks i`). */
  track: string;
  tickDone: string;
  /** Selected-but-not-pressed item, such as the current exercise. */
  current: string;
  currentEdge: string;
  /** Text field fill and edge. */
  input: string;
  inputEdge: string;
  /** Grouped panel inside a white sheet. */
  inset: string;
  /** Number stepper: well, button and button text. */
  stepper: string;
  stepperBtn: string;
  onStepper: string;
  /** Secondary text on the dark hero card, and its artwork. */
  heroSub: string;
  artA: string;
  artB: string;
  artSun: string;
};

export type ColorTokens = SharedColorTokens & Readonly<MobileOnly>;
export type ColorToken = keyof ColorTokens;

export const mobileLightColors: ColorTokens = {
  ...v3LightColors,
  ink: "#1A1248",
  ink2: "#5D5B75",
  ink3: "#686681",
  ink4: "#A5A3B9",
  line: "#EAE9F3",
  line2: "#DBDAEA",
  bg: "#FFFFFF",
  card: "#FFFFFF",
  fill: "#F3F2FC",
  fill2: "#EAE9F5",
  brand: "#4527C6",
  brandInk: "#4527C6",
  brandTint: "#EDEAFF",
  brandTint2: "#DDD7FF",
  coach: "#4527C6",
  coachInk: "#4527C6",
  coachTint: "#EDEAFF",
  ghost: "#4527C6",
  coral: "#FF587D",
  coralStrong: "#EF4A70",
  coralInk: "#973851",
  coralTint: "#FFEDF1",
  done: "#08755E",
  doneTint: "#DEF6ED",
  doneRow: "#F0FAF6",
  doneInk: "#08755E",
  warn: "#973851",
  warnTint: "#FFEDF1",
  warnInk: "#973851",
  crit: "#AC3158",
  critTint: "#FFEDF1",
  critInk: "#973851",
  info: "#4125AC",
  infoTint: "#EEEAFF",
  infoInk: "#4125AC",
  protein: "#6755D5",
  carbs: "#0E907A",
  fat: "#C96A34",
  navy: "#23194A",
  bgPlain: "#FFFFFF",
  fade0: "rgba(255,255,255,0)",
  fade1: "rgba(255,255,255,.9)",
  scrim: "rgba(20,16,51,.4)",
  rowCur: "#F0EDFF",
  rowSkip: "#FAFAFF",
  snDone: "#DEF6ED",
  kbd: "#EAE9F5",
  kbdFn: "#DDDBEC",
  skel1: "#EAE9F5",
  skel2: "#F3F2FC",
  edge: "#DBDAEA",
  heroA: "#382980",
  heroB: "#251D57",
  heroBtnFg: "#251D57",
  toastOk: "#81EFD2",
  phA: "#EAE9F5",
  phB: "#A5A3B9",
  av1Bg: "#EDEAFF",
  av1Fg: "#4527C6",
  solid: "#4527C6",
  onSolid: "#FFFFFF",
  mast: "#FFFFFF",
  mastBtn: "#F3F2FC",
  day: "#322568",
  onDay: "#FFFFFF",
  dayMark: "#81EFD2",
  track: "#6954D9",
  tickDone: "#0B8B72",
  current: "#F0EDFF",
  currentEdge: "#8A75F9",
  input: "#FAFAFF",
  inputEdge: "#DBDAEA",
  inset: "#F8F8FD",
  stepper: "#F4F3FB",
  stepperBtn: "#E7E2FF",
  onStepper: "#382196",
  heroSub: "#DBD5FF",
  artA: "#7660EB",
  artB: "#43328B",
  artSun: "#FFB0C3",
};

export const mobileDarkColors: ColorTokens = {
  ...v3DarkColors,
  ink: "#F3F2FF",
  ink2: "#B8B9D0",
  ink3: "#B8B9D0",
  ink4: "#6F7089",
  line: "#37374F",
  line2: "#37374F",
  bg: "#111120",
  card: "#1C1D30",
  fill: "#26273E",
  fill2: "#26273E",
  brand: "#B9A7FF",
  brandInk: "#B9A7FF",
  brandTint: "#342E57",
  brandTint2: "#44386D",
  onBrand: "#150F36",
  coach: "#B9A7FF",
  coachInk: "#B9A7FF",
  coachTint: "#342E57",
  onCoach: "#150F36",
  ghost: "#B9A7FF",
  coralInk: "#FF96AE",
  coralTint: "#492539",
  done: "#73E6C5",
  doneTint: "#163B39",
  doneRow: "#17302F",
  doneInk: "#73E6C5",
  warn: "#FF96AE",
  warnTint: "#492539",
  warnInk: "#FF96AE",
  crit: "#FF96AE",
  critTint: "#492539",
  critInk: "#FF96AE",
  info: "#B9A7FF",
  infoTint: "#342E57",
  infoInk: "#B9A7FF",
  protein: "#8A79EE",
  carbs: "#0E907A",
  fat: "#DD7A43",
  navy: "#302954",
  bgPlain: "#111120",
  fade0: "rgba(17,17,32,0)",
  fade1: "rgba(17,17,32,.9)",
  glass: "rgba(28,29,48,.96)",
  scrim: "rgba(5,5,12,.66)",
  rowCur: "#342E57",
  rowSkip: "#1C1D30",
  snDone: "#163B39",
  kbd: "#1C1D30",
  kbdFn: "#26273E",
  skel1: "#26273E",
  skel2: "#37374F",
  edge: "#37374F",
  heroA: "#322568",
  heroB: "#251D57",
  heroFg: "#FFFFFF",
  heroBtn: "#E1DCFF",
  heroBtnFg: "#332078",
  toastOk: "#81EFD2",
  phA: "#26273E",
  phB: "#6F7089",
  av1Bg: "#342E57",
  av1Fg: "#B9A7FF",
  solid: "#6245D9",
  onSolid: "#FFFFFF",
  mast: "#111120",
  mastBtn: "#26273E",
  day: "#322568",
  onDay: "#FFFFFF",
  dayMark: "#81EFD2",
  track: "#7D68EE",
  tickDone: "#0F9A7F",
  current: "#342E57",
  currentEdge: "#9079EF",
  input: "#26273E",
  inputEdge: "#4A4A66",
  inset: "#26273E",
  stepper: "#26273E",
  stepperBtn: "#342E57",
  onStepper: "#B9A7FF",
  heroSub: "#DBD5FF",
  artA: "#7660EB",
  artB: "#43328B",
  artSun: "#FFB0C3",
};

/**
 * The one spacing rule, for both roles (D-MFX1-61). Everything on a page starts
 * on `gutter`; everything in a tile starts `tile` in from the tile's outer edge;
 * things that belong together sit closer than things that do not.
 */
export const mobileLayout = {
  /** Screen edge to titles, headings, tiles and buttons. */
  gutter: 16,
  /** A tile's outer edge to what is in it. */
  tile: 16,
  /** The same inset on a tile that draws its own 1 pt edge. */
  tileInset: 15,
  /** Side by side. */
  pair: 8,
  /** Between separate tiles of one list, and from a heading to its first tile. */
  list: 12,
  /** Between two blocks on a page. */
  block: 16,
  /** Above a new section's heading. */
  section: 24,
} as const;

/** Prototype shapes. */
export const mobileRadii = {
  ...v3Radii,
  card: 19,
  group: 19,
  meal: 16,
  button: 12,
  buttonSm: 11,
  input: 11,
  segment: 13,
  tag: 9,
  sheet: 23,
  dialog: 23,
  toast: 14,
  tab: 16,
  chip: 12,
  pill: 12,
  tile: 13,
  day: 14,
} as const;

/** Prototype type: 14 pt body, tight bold headings, violet eyebrows. */
export const mobileTypeScale = {
  largeTitle: { fontSize: 27, lineHeight: 33, fontWeight: "700", letterSpacing: -0.9 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: "700", letterSpacing: -0.6 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "700", letterSpacing: -0.45 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: "400", letterSpacing: 0 },
  bodyStrong: { fontSize: 14, lineHeight: 20, fontWeight: "700", letterSpacing: -0.05 },
  subhead: { fontSize: 13, lineHeight: 18, fontWeight: "400", letterSpacing: 0, color: "ink3" },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "400", letterSpacing: 0, color: "ink3" },
  label: { fontSize: 11, lineHeight: 15, fontWeight: "700", letterSpacing: 1.1, textTransform: "uppercase", color: "brandInk" },
  tab: { fontSize: 11, lineHeight: 14, fontWeight: "600", letterSpacing: 0 },
  numberXl: { fontSize: 32, lineHeight: 38, fontWeight: "700", letterSpacing: -1 },
  numberHero: { fontSize: 27, lineHeight: 32, fontWeight: "700", letterSpacing: -1 },
  numberLg: { fontSize: 21, lineHeight: 26, fontWeight: "700", letterSpacing: -0.5 },
  numberMd: { fontSize: 16, lineHeight: 21, fontWeight: "700", letterSpacing: -0.2 },
  numberSm: { fontSize: 14, lineHeight: 19, fontWeight: "600", letterSpacing: 0 },
} as const satisfies Record<
  string,
  {
    fontSize: number;
    lineHeight: number;
    fontWeight: "400" | "500" | "600" | "700";
    letterSpacing: number;
    textTransform?: "uppercase";
    color?: ColorToken;
  }
>;
