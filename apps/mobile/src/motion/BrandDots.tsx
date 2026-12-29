import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { fontFamilySemiBold } from "@fitbud/ui-mobile";
import { brandMarkColors } from "../components/BrandMark";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { EASE_IN_OUT, move } from "./timing";

/** The mark (packages/brand/logo/mark.svg) at the size the opening shows it. */
const WIDTH = 123;
const UNIT = WIDTH / 100;
const HEIGHT = 24 * UNIT;
/** A filled dot with its edge: r 9 and half of the 3.6 line around it. */
const DOT = 21.6 * UNIT;
const DOTS = [14, 38, 62] as const;
const RING_X = 86;
const RING_LENGTH = 2 * Math.PI * 9;

const Ring = Animated.createAnimatedComponent(Circle);

type Parts = { dots: Animated.Value[]; ring: Animated.Value; ringShown: Animated.Value };

function useParts(start: number): Parts {
  return useRef({
    dots: DOTS.map(() => new Animated.Value(start)),
    ring: new Animated.Value(start),
    ringShown: new Animated.Value(start),
  }).current;
}

/** The four parts of the mark, free to move. `grow` also scales the dots up from 0.55. */
function Mark({ parts, grow = false, rest = 0 }: { parts: Parts; grow?: boolean; rest?: number }) {
  const { dot, ring } = brandMarkColors(useTheme());
  return (
    <View style={styles.mark}>
      {DOTS.map((x, index) => {
        const shown = parts.dots[index]!;
        return (
          <Animated.View
            key={x}
            style={[
              styles.dot,
              {
                backgroundColor: dot,
                left: x * UNIT - DOT / 2,
                opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [rest, 1] }),
                transform: grow
                  ? [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]
                  : [],
              },
            ]}
          />
        );
      })}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: parts.ringShown }]}>
        <Svg width={WIDTH} height={HEIGHT} viewBox="0 0 100 24">
          <Ring
            cx={RING_X}
            cy={12}
            r={9}
            fill="none"
            stroke={ring}
            strokeWidth={3.6}
            strokeDasharray={[RING_LENGTH, RING_LENGTH]}
            strokeDashoffset={parts.ring.interpolate({
              inputRange: [0, 1],
              outputRange: [RING_LENGTH, 0],
            })}
            // Starts at the top, like a hand would draw it.
            transform={`rotate(-90 ${RING_X} 12)`}
          />
        </Svg>
      </Animated.View>
      {rest > 0 ? (
        <Svg
          width={WIDTH}
          height={HEIGHT}
          viewBox="0 0 100 24"
          style={[StyleSheet.absoluteFill, { opacity: rest }]}
        >
          <Circle cx={RING_X} cy={12} r={9} fill="none" stroke={ring} strokeWidth={3.6} />
        </Svg>
      ) : null}
    </View>
  );
}

/** One round of the waiting page. */
export const WAIT_LOOP_MS = 1600;

/**
 * The full-page wait, for when the page to come isn't known yet: the FitBud
 * dots light up in turn, then the ring draws. With reduced motion it is the
 * still mark.
 */
export function BrandLoader({ label = "Loading" }: { label?: string }) {
  return (
    <ThemeScope scheme="system">
      <LoaderBody label={label} />
    </ThemeScope>
  );
}

function LoaderBody({ label }: { label: string }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const parts = useParts(0);
  useEffect(() => {
    const all = [...parts.dots, parts.ring, parts.ringShown];
    if (reduced) {
      all.forEach((value) => value.setValue(1));
      return;
    }
    let alive = true;
    let run: Animated.CompositeAnimation | null = null;
    const round = () => {
      if (!alive) return;
      all.forEach((value) => value.setValue(0));
      const line = { easing: EASE_IN_OUT, native: false };
      const leave = { delay: 1250, easing: EASE_IN_OUT };
      run = Animated.sequence([
        Animated.parallel([
          ...parts.dots.map((dot, index) =>
            Animated.sequence([
              move(dot, 1, 220, { delay: 50 + index * 200, easing: EASE_IN_OUT }),
              move(dot, 0, 300, { ...leave, delay: 1250 - (270 + index * 200) }),
            ]),
          ),
          move(parts.ring, 1, 450, { ...line, delay: 650 }),
          Animated.sequence([
            move(parts.ringShown, 1, 1, { delay: 650 }),
            move(parts.ringShown, 0, 300, { ...leave, delay: 599 }),
          ]),
        ]),
        Animated.delay(50),
      ]);
      run.start(({ finished }) => {
        if (finished) round();
      });
    };
    round();
    return () => {
      alive = false;
      run?.stop();
    };
  }, [parts, reduced]);
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.page, { backgroundColor: theme.colors.bg }]}
      testID="brand-loader"
    >
      <Mark parts={parts} rest={0.22} />
    </View>
  );
}

/** The whole opening, when the app is not ready sooner. */
export const OPENING_MS = 1850;
/** The drawing has finished: a ready app takes over from here. */
export const OPENING_DRAWN_MS = 1400;
const OPENING_STILL_MS = 400;
const OPENING_FADE_MS = 300;

type OpeningProps = {
  ready: boolean;
  /** It starts to fade: the page under it can be used from here on. */
  onLeave: () => void;
  onDone: () => void;
};

/**
 * Opening the app: the dots appear, the ring draws, the tagline fades in, then
 * the page under it takes over. It lies over the app, which loads meanwhile.
 */
export function Opening(props: OpeningProps) {
  return (
    <ThemeScope scheme="system">
      <OpeningBody {...props} />
    </ThemeScope>
  );
}

function OpeningBody({ ready, onLeave, onDone }: OpeningProps) {
  const styled = useStyles();
  const reduced = useReducedMotion();
  const parts = useParts(0);
  const tagline = useRef(new Animated.Value(0)).current;
  const page = useRef(new Animated.Value(1)).current;
  const startedAt = useRef(Date.now()).current;
  const [leaving, setLeaving] = useState(false);
  const calls = useRef({ onLeave, onDone });
  calls.current = { onLeave, onDone };

  useEffect(() => {
    const run = Animated.parallel([
      ...parts.dots.map((dot, index) => move(dot, 1, 300, { delay: 200 + index * 140 })),
      move(parts.ringShown, 1, 1, { delay: 660 }),
      move(parts.ring, 1, 550, { delay: 660, easing: EASE_IN_OUT, native: false }),
      move(tagline, 1, 350, { delay: 1050 }),
    ]);
    run.start();
    return () => run.stop();
  }, [parts, tagline]);

  useEffect(() => {
    if (!reduced) return;
    // The finished logo at once, then only the fade to the page.
    for (const value of [...parts.dots, parts.ring, parts.ringShown, tagline]) {
      value.stopAnimation();
      value.setValue(1);
    }
  }, [parts, reduced, tagline]);

  useEffect(() => {
    // With reduced motion the logo stands still: a ready app has nothing to wait for.
    const until = !ready ? OPENING_MS : reduced ? OPENING_STILL_MS : OPENING_DRAWN_MS;
    const timer = setTimeout(
      () => {
        setLeaving(true);
        calls.current.onLeave();
        // `ready` can arrive during the fade and start it again; only the last one ends it.
        move(page, 0, OPENING_FADE_MS).start(({ finished }) => {
          if (finished) calls.current.onDone();
        });
      },
      Math.max(0, until - (Date.now() - startedAt)),
    );
    return () => clearTimeout(timer);
  }, [page, ready, reduced, startedAt]);

  return (
    <Animated.View
      accessible={!leaving}
      accessibilityLabel="FitBud"
      style={[
        StyleSheet.absoluteFill,
        styles.page,
        styled.opening,
        { opacity: page, pointerEvents: leaving ? "none" : "auto" },
      ]}
      testID="opening"
    >
      <Mark parts={parts} grow />
      <Animated.View
        style={[
          styles.taglineRow,
          {
            opacity: tagline,
            transform: [
              { translateY: tagline.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
            ],
          },
        ]}
      >
        <Text style={styled.tagline} allowFontScaling={false}>
          Progress, guided.
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: "center", flex: 1, justifyContent: "center" },
  mark: { height: HEIGHT, width: WIDTH },
  dot: {
    borderRadius: DOT / 2,
    height: DOT,
    position: "absolute",
    top: (HEIGHT - DOT) / 2,
    width: DOT,
  },
  // Under the mark without moving it, so the waiting page's mark sits in the same place.
  taglineRow: { height: 0, overflow: "visible", top: 7 },
});

const useStyles = createThemedStyles((t) => ({
  opening: { backgroundColor: t.colors.bg },
  tagline: {
    color: t.colors.ink,
    fontFamily: fontFamilySemiBold,
    fontSize: 15.4,
    lineHeight: 22,
    textAlign: "center",
  },
}));
