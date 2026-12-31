/**
 * Mobile palette, type scale and radii.
 *
 * Colours follow docs/design/MOBILE-STYLE.md (owner, 31 Dec 2026): navy-black,
 * white and grey, as on trainer web, with coral for what is live today, red
 * for what is wrong and green for what is done. Type and radii come from the
 * phone prototype (decision MPX-1).
 *
 * The values live here, not in `@fitbud/tokens`, because trainer web reads
 * that package and is designed separately. Keys are the v3 token names, so
 * every themed component picks the look up; `MobileOnly` adds the few this app
 * needs on top.
 *
 * Navy would vanish on a dark screen, so in dark everything that is navy in
 * light turns white with navy on it.
 * `palette.test.ts` measures every text and background pair in both themes and
 * keeps purple out.
 */
import {
  v3DarkColors,
  v3LightColors,
  v3Radii,
  type ColorTokens as SharedColorTokens,
} from "@fitbud/tokens";

type MobileOnly = {
  /** Filled control and its text: main button, chosen chip, selected tab. */
  solid: string;
  onSolid: string;
  /** Header block at the top of a tab (`.mast`). */
  mast: string;
  /** Round-square icon button inside the header block. */
  mastBtn: string;
  /** Selected day in the week strip and its text. */
  day: string;
  onDay: string;
  /** Marks on the selected day: done, still open today, missed. */
  dayMark: string;
  dayLive: string;
  dayMissed: string;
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

const NAVY = "#17122E";
const WHITE = "#FFFFFF";
/** White with a little grey, so a filled control on a dark screen doesn't glare. */
const PAPER = "#F4F4F6";

/** Initials never look like a status: one grey for every client. */
const avatars = (bg: string, fg: string) => ({
  av1Bg: bg,
  av1Fg: fg,
  av2Bg: bg,
  av2Fg: fg,
  av3Bg: bg,
  av3Fg: fg,
  av4Bg: bg,
  av4Fg: fg,
  av5Bg: bg,
  av5Fg: fg,
  av6Bg: bg,
  av6Fg: fg,
});

export const mobileLightColors: ColorTokens = {
  ...v3LightColors,
  ...avatars("#E9E8ED", NAVY),
  ink: "#1E1B38",
  ink2: "#4B4A62",
  ink3: "#5F5F76",
  ink4: "#A3A2B0",
  line: "#E6E5EA",
  line2: "#D5D3DC",
  bg: "#F1F1F4",
  card: WHITE,
  fill: "#F1F1F4",
  fill2: "#E6E5EA",
  brand: NAVY,
  brandInk: NAVY,
  brandTint: "#E9E8ED",
  brandTint2: "#D9D8E0",
  onBrand: WHITE,
  coach: NAVY,
  coachInk: NAVY,
  coachTint: "#E9E8ED",
  onCoach: WHITE,
  ghost: "#5F5F76",
  coral: "#FF587D",
  coralStrong: "#EF3E68",
  coralInk: "#B01F30",
  coralTint: "#FDEBEE",
  done: "#08755E",
  doneTint: "#DEF6ED",
  doneRow: "#F0FAF6",
  doneInk: "#08755E",
  warn: "#B01F30",
  warnTint: "#FCEAEC",
  warnInk: "#B01F30",
  crit: "#C62839",
  critTint: "#FCEAEC",
  critInk: "#B01F30",
  info: NAVY,
  infoTint: "#E9E8ED",
  infoInk: NAVY,
  protein: NAVY,
  carbs: NAVY,
  fat: NAVY,
  navy: NAVY,
  fixedNavy: NAVY,
  iconTile: NAVY,
  bgPlain: WHITE,
  fade0: "rgba(241,241,244,0)",
  fade1: "rgba(241,241,244,.9)",
  scrim: "rgba(17,15,28,.45)",
  sh: "23,18,46",
  rowCur: "#F1F1F4",
  rowSkip: "#F8F8FA",
  snDone: "#DEF6ED",
  kbd: "#E9E8ED",
  kbdFn: "#D9D8E0",
  skel1: "#E6E5EA",
  skel2: "#F1F1F4",
  edge: "#EAE9EE",
  heroA: "#2B2740",
  heroB: NAVY,
  // A new best: a grey tag with a navy trophy, and the navy panel when it is set.
  pr: NAVY,
  prTint: "#E9E8ED",
  prTint2: NAVY,
  prInk: WHITE,
  prInk2: "#C9C8D4",
  heroBtn: WHITE,
  heroBtnFg: NAVY,
  toastOk: "#81EFD2",
  phA: "#E6E5EA",
  phB: "#A3A2B0",
  phA2: "#F1F1F4",
  phB2: "#C4C3CD",
  solid: NAVY,
  onSolid: WHITE,
  mast: WHITE,
  mastBtn: "#F1F1F4",
  day: NAVY,
  onDay: WHITE,
  dayMark: "#81EFD2",
  dayLive: "#FF587D",
  dayMissed: "#FF9AA5",
  track: NAVY,
  tickDone: "#0B8B72",
  current: "#F1F1F4",
  currentEdge: NAVY,
  input: "#FAFAFB",
  inputEdge: "#D5D3DC",
  inset: "#F6F6F8",
  stepper: "#F1F1F4",
  stepperBtn: "#E1E0E7",
  onStepper: NAVY,
  heroSub: "#C9C8D4",
  artA: "#3B384D",
  artB: "#262338",
  artSun: "#FFB0C3",
};

export const mobileDarkColors: ColorTokens = {
  ...v3DarkColors,
  ...avatars("#33333A", PAPER),
  ink: PAPER,
  ink2: "#C2C2CB",
  ink3: "#A8A8B3",
  ink4: "#6E6E78",
  line: "#2E2E33",
  line2: "#3F3F47",
  bg: "#111113",
  card: "#1B1B1E",
  fill: "#27272B",
  fill2: "#33333A",
  brand: PAPER,
  brandInk: PAPER,
  brandTint: "#33333A",
  brandTint2: "#45454D",
  onBrand: NAVY,
  coach: PAPER,
  coachInk: PAPER,
  coachTint: "#33333A",
  onCoach: NAVY,
  ghost: "#A8A8B3",
  coralInk: "#FF9A9F",
  coralTint: "#43232A",
  done: "#73E6C5",
  doneTint: "#163B39",
  doneRow: "#172B2A",
  doneInk: "#73E6C5",
  warn: "#FF9A9F",
  warnTint: "#472126",
  warnInk: "#FF9A9F",
  crit: "#FF8F95",
  critTint: "#472126",
  critInk: "#FF9A9F",
  info: PAPER,
  infoTint: "#33333A",
  infoInk: PAPER,
  protein: "#E4E4E9",
  carbs: "#E4E4E9",
  fat: "#E4E4E9",
  navy: "#33333A",
  fixedNavy: NAVY,
  iconTile: "#33333A",
  bgPlain: "#111113",
  fade0: "rgba(17,17,19,0)",
  fade1: "rgba(17,17,19,.9)",
  glass: "rgba(27,27,30,.96)",
  scrim: "rgba(0,0,0,.66)",
  rowCur: "#27272B",
  rowSkip: "#1B1B1E",
  snDone: "#163B39",
  kbd: "#1B1B1E",
  kbdFn: "#33333A",
  skel1: "#27272B",
  skel2: "#33333A",
  edge: "#2E2E33",
  heroA: "#393940",
  heroB: "#29292E",
  pr: PAPER,
  prTint: "#33333A",
  prTint2: "#29292E",
  prInk: PAPER,
  prInk2: "#C6C6CF",
  heroFg: WHITE,
  heroBtn: PAPER,
  heroBtnFg: NAVY,
  toastOk: "#81EFD2",
  phA: "#33333A",
  phB: "#6E6E78",
  phA2: "#27272B",
  phB2: "#55555E",
  solid: PAPER,
  onSolid: NAVY,
  mast: "#1B1B1E",
  mastBtn: "#2A2A2F",
  day: PAPER,
  onDay: NAVY,
  dayMark: "#0B8B72",
  dayLive: "#EF3E68",
  dayMissed: "#C62839",
  track: "#E4E4E9",
  tickDone: "#0F9A7F",
  current: "#27272B",
  currentEdge: "#D3D3DA",
  input: "#232327",
  inputEdge: "#4A4A53",
  inset: "#232327",
  stepper: "#27272B",
  stepperBtn: "#3D3D45",
  onStepper: PAPER,
  heroSub: "#C6C6CF",
  artA: "#54545E",
  artB: "#3D3D45",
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

/** Prototype type: 14 pt body, tight bold headings, small capital eyebrows. */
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
