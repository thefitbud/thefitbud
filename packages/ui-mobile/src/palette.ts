/**
 * Mobile palette, type scale and radii (decision MPX-1, owner, 24 Dec 2026).
 *
 * The owner's implementation prototype is the visual reference for the mobile
 * app. Its values live here, not in `@fitbud/tokens`, because trainer web
 * reads that package and is designed separately. Keys are the v3 token names,
 * so every themed component picks the new look up; `MOBILE_ONLY` adds the few
 * the prototype needs on top.
 *
 * Light values are the prototype's own. The prototype is light only, so dark
 * is derived from it: the same violet family on deep violet-black surfaces.
 * `palette.test.ts` measures every text and background pair in both themes.
 */
import {
  v3DarkColors,
  v3LightColors,
  v3Radii,
  type ColorTokens as SharedColorTokens,
} from "@fitbud/tokens";

type MobileOnly = {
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
  bg: "#F6F6FB",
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
  protein: "#4527C6",
  carbs: "#6954D9",
  fat: "#8069E6",
  navy: "#23194A",
  bgPlain: "#FFFFFF",
  fade0: "rgba(246,246,251,0)",
  fade1: "rgba(246,246,251,.9)",
  scrim: "rgba(20,16,51,.4)",
  rowCur: "#F0EDFF",
  rowSkip: "#FAFAFF",
  snDone: "#DEF6ED",
  kbd: "#EAE9F5",
  kbdFn: "#DDDBEC",
  skel1: "#EAE9F5",
  skel2: "#F3F2FC",
  edge: "#EFEDF8",
  heroA: "#382980",
  heroB: "#251D57",
  heroBtnFg: "#251D57",
  toastOk: "#81EFD2",
  phA: "#EAE9F5",
  phB: "#A5A3B9",
  av1Bg: "#EDEAFF",
  av1Fg: "#4527C6",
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
  ink: "#F4F2FF",
  ink2: "#BDB8D4",
  ink3: "#A19CBB",
  ink4: "#6B6585",
  line: "#2C2743",
  line2: "#3D3659",
  bg: "#100D1B",
  card: "#1A1629",
  fill: "#262039",
  fill2: "#332C4C",
  brand: "#B0A2FF",
  brandInk: "#C3B8FF",
  brandTint: "#2C2450",
  brandTint2: "#3A3066",
  onBrand: "#150F36",
  coach: "#B0A2FF",
  coachInk: "#C3B8FF",
  coachTint: "#2C2450",
  onCoach: "#150F36",
  ghost: "#C3B8FF",
  coralInk: "#FFA6BB",
  coralTint: "#3B1D2B",
  done: "#5AD6B2",
  doneTint: "#133029",
  doneRow: "#142420",
  doneInk: "#7FE5C6",
  warn: "#FFA6BB",
  warnTint: "#3B1D2B",
  warnInk: "#FFB9C9",
  crit: "#FF8FAC",
  critTint: "#3B1D2B",
  critInk: "#FFB9C9",
  info: "#C3B8FF",
  infoTint: "#2C2450",
  infoInk: "#CFC6FF",
  protein: "#B0A2FF",
  carbs: "#9583F5",
  fat: "#8272E0",
  navy: "#3A3066",
  bgPlain: "#100D1B",
  fade0: "rgba(16,13,27,0)",
  fade1: "rgba(16,13,27,.9)",
  glass: "rgba(26,22,41,.96)",
  scrim: "rgba(6,4,14,.66)",
  rowCur: "#2C2450",
  rowSkip: "#1A1629",
  snDone: "#133029",
  kbd: "#1A1629",
  kbdFn: "#332C4C",
  skel1: "#262039",
  skel2: "#332C4C",
  edge: "#2C2743",
  heroA: "#3A3066",
  heroB: "#2A2154",
  heroFg: "#FFFFFF",
  heroBtn: "#F4F2FF",
  heroBtnFg: "#251D57",
  toastOk: "#81EFD2",
  phA: "#332C4C",
  phB: "#6B6585",
  av1Bg: "#2C2450",
  av1Fg: "#C3B8FF",
  mast: "#1A1629",
  mastBtn: "#262039",
  day: "#C3B8FF",
  onDay: "#150F36",
  dayMark: "#08755E",
  track: "#9583F5",
  tickDone: "#3FBF9B",
  current: "#2C2450",
  currentEdge: "#8A75F9",
  input: "#211C33",
  inputEdge: "#3D3659",
  inset: "#231E36",
  stepper: "#262039",
  stepperBtn: "#3A3066",
  onStepper: "#D6CEFF",
  heroSub: "#DBD5FF",
  artA: "#7660EB",
  artB: "#4A3893",
  artSun: "#FFB0C3",
};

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
