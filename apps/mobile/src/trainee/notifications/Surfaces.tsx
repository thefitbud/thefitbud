import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { fontFamilyBold, fontFamilySemiBold, themes } from "@fitbud/ui-mobile";
import { Text } from "../../components/Text";
import {
  MEAL_NOTIFICATION_ACTIONS,
  isMealSnoozed,
  snoozeMeal,
  snoozeNotice,
  type QuietHoursInput,
} from "../../notifications/actions";
import { scheduleMealSnoozeNotification } from "../../notifications/nativeActions";
import { mealPushCopy } from "../../notifications/copy";
import {
  currentValueLine,
  formatKg,
  loggedSetLine,
  reduceLiveActivity,
  setLogFromState,
  setProgressLine,
  type LiveActivityEvent,
  type LiveActivityState,
} from "../../notifications/liveActivity";
import type { WorkoutPreviewPlan } from "../../notifications/workoutPlan";

import appIcon from "../../../../../packages/brand/app/icon.png";

/**
 * These draw what the phone draws outside the app, which has its own light and
 * dark, so they use fixed colours in both themes.
 */
const { navy, coral, bg, ink, ink2, ink3 } = themes.light.colors;
const { heroB: androidCard, heroA: androidBtn, heroSub: androidSub } = themes.dark.colors;

function AppIcon({ size }: { size: number }) {
  return (
    <Image
      source={appIcon}
      accessibilityLabel="FitBud"
      style={{
        borderRadius: Math.round(size * 0.22),
        height: size,
        width: size,
      }}
    />
  );
}

/** Banner icon per frame 29: dark navy tile, three white dots and a pink ring. */
function BannerIcon({ size }: { size: number }) {
  const dot = Math.round(size * 0.13);
  return (
    <View
      accessibilityLabel="FitBud"
      style={{
        alignItems: "center",
        backgroundColor: navy,
        borderRadius: Math.round(size * 0.22),
        flexDirection: "row",
        gap: Math.round(size * 0.04),
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      {[0, 1, 2].map((n) => (
        <View
          key={n}
          style={{
            backgroundColor: "#FFFFFF",
            borderRadius: dot,
            height: dot,
            width: dot,
          }}
        />
      ))}
      <View
        style={{
          borderColor: coral,
          borderRadius: dot,
          borderWidth: 1.5,
          height: dot,
          width: dot,
        }}
      />
    </View>
  );
}

export function DevBuildNote() {
  return (
    <Text style={styles.devLine} accessibilityRole="text">
      The lock screen needs a dev build.
    </Text>
  );
}

export function MealInlineButtons({
  mealId,
  title,
  body,
  quiet,
  onOpen,
  onSnoozed,
}: {
  mealId: string;
  title: string;
  body: string;
  quiet?: QuietHoursInput | null;
  onOpen: () => void;
  onSnoozed: (message: string) => void;
}) {
  const [snoozed, setSnoozed] = useState(() => isMealSnoozed(mealId));

  async function snooze() {
    const now = new Date();
    const result = snoozeMeal(mealId, now, quiet);
    if (!result.ok) {
      setSnoozed(true);
      onSnoozed("Already snoozed.");
      return;
    }
    setSnoozed(true);
    await scheduleMealSnoozeNotification({
      title,
      body,
      mealAssignmentId: mealId,
      until: result.until,
    });
    onSnoozed(snoozeNotice(now, result.until));
  }

  return (
    <View style={styles.actionStack}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MEAL_NOTIFICATION_ACTIONS[0].buttonTitle}
        onPress={onOpen}
        style={styles.actionRow}
      >
        <Text style={styles.actionText}>
          {MEAL_NOTIFICATION_ACTIONS[0].buttonTitle}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MEAL_NOTIFICATION_ACTIONS[1].buttonTitle}
        accessibilityState={{ disabled: snoozed }}
        disabled={snoozed}
        onPress={() => {
          void snooze();
        }}
        style={[styles.actionRow, snoozed ? styles.actionDisabled : null]}
      >
        <Text style={styles.actionText}>
          {MEAL_NOTIFICATION_ACTIONS[1].buttonTitle}
        </Text>
      </Pressable>
    </View>
  );
}

export function MealNotificationCard({
  mealId,
  mealLabel,
  hideDetails,
  whenLabel = "now",
  quiet,
  onOpen,
  onSnoozed,
}: {
  mealId: string;
  mealLabel: string;
  hideDetails: boolean;
  whenLabel?: string;
  quiet?: QuietHoursInput | null;
  onOpen: () => void;
  onSnoozed: (message: string) => void;
}) {
  const copy = mealPushCopy(mealLabel, hideDetails);

  return (
    <View accessibilityLabel="Meal notification" style={styles.mealCard}>
      <View style={styles.mealTop}>
        <AppIcon size={38} />
        <Text style={styles.noteTitle}>{copy.title}</Text>
        <Text style={styles.when}>{whenLabel}</Text>
      </View>
      <MealInlineButtons
        mealId={mealId}
        title={copy.title}
        body={copy.body}
        quiet={quiet}
        onOpen={onOpen}
        onSnoozed={onSnoozed}
      />
    </View>
  );
}

function valueLine(state: LiveActivityState, bodyweight: boolean): string {
  if (bodyweight && state.kilograms === 0) return `${state.reps} reps`;
  return currentValueLine(state);
}

function progressLine(state: LiveActivityState, bodyweight: boolean): string {
  if (!state.loggedSet && state.setIndex === 1) {
    return `Set ${state.setIndex} of ${state.setCount}`;
  }
  if (bodyweight && state.lastKg === 0) {
    return `Set ${state.setIndex} of ${state.setCount} · Last: ${state.lastReps} reps`;
  }
  return setProgressLine(state);
}

function loggedLine(state: LiveActivityState, bodyweight: boolean): string | null {
  if (!state.loggedSet) return null;
  if (bodyweight && state.loggedSet.kilograms === 0) {
    return `Set ${state.loggedSet.setIndex} logged · ${state.loggedSet.reps} reps`;
  }
  return loggedSetLine(state);
}

function useWorkout(
  initial: LiveActivityState,
  exerciseName: string,
  onNotice?: (message: string) => void,
) {
  const [state, setState] = useState<LiveActivityState>(initial);

  function send(event: LiveActivityEvent) {
    setState((current) => {
      if (event.type === "log_set" && !current.finished) {
        const entry = setLogFromState(current, exerciseName);
        const detail =
          entry.kilograms === 0
            ? `${entry.reps} reps`
            : `${formatKg(entry.kilograms)} kg × ${entry.reps}`;
        onNotice?.(
          `Set ${entry.setIndex} logged · ${detail}. The lock screen needs a dev build.`,
        );
      }
      return reduceLiveActivity(current, event);
    });
  }

  function open() {
    onNotice?.("Opens the workout. Typing a value needs the app.");
  }

  return { state, send, open };
}

function Stepper({
  value,
  unit,
  lessLabel,
  moreLabel,
  onLess,
  onMore,
  dark,
}: {
  value: string;
  unit: string;
  lessLabel: string;
  moreLabel: string;
  onLess: () => void;
  onMore: () => void;
  dark?: boolean;
}) {
  return (
    <View style={[styles.stepper, dark ? styles.stepperDark : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lessLabel}
        onPress={onLess}
        style={[styles.stepBtn, dark ? styles.stepBtnDark : null]}
      >
        <Text style={[styles.stepBtnText, dark ? styles.onDark : null]}>−</Text>
      </Pressable>
      <Text style={[styles.stepNumber, dark ? styles.onDark : null]}>
        {value} {unit}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={moreLabel}
        onPress={onMore}
        style={[styles.stepBtn, dark ? styles.stepBtnDark : null]}
      >
        <Text style={[styles.stepBtnText, dark ? styles.onDark : null]}>+</Text>
      </Pressable>
    </View>
  );
}

function LockCard({
  state,
  workoutName,
  exerciseName,
  bodyweight,
  onLog,
  onOpen,
}: {
  state: LiveActivityState;
  workoutName: string;
  exerciseName: string;
  bodyweight: boolean;
  onLog: () => void;
  onOpen: () => void;
}) {
  const logged = loggedLine(state, bodyweight);
  return (
    <View style={styles.live} accessibilityLabel="Workout in progress">
      <View style={styles.liveHead}>
        <AppIcon size={22} />
        <Text style={styles.kicker}>FitBud · {workoutName}</Text>
        <Text style={styles.whenDark}>now</Text>
      </View>
      <Text style={styles.exercise}>{exerciseName}</Text>
      <Text style={styles.sub}>{progressLine(state, bodyweight)}</Text>
      {logged ? <Text style={styles.logged}>{logged}</Text> : null}
      <View style={styles.valueRow}>
        <Text style={styles.value}>{valueLine(state, bodyweight)}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open"
          onPress={onOpen}
          style={styles.openBtn}
        >
          <Text style={styles.openText}>Open</Text>
        </Pressable>
        {state.finished ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Log set ${state.setIndex}`}
            onPress={onLog}
            style={styles.check}
          >
            <Text style={styles.checkMark}>✓</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function WorkoutNotificationPreviews({
  plan,
  onNotice,
}: {
  plan: WorkoutPreviewPlan;
  onNotice?: (message: string) => void;
}) {
  const { state, send, open } = useWorkout(
    plan.state,
    plan.exerciseName,
    onNotice,
  );
  const logged = loggedLine(state, plan.bodyweight);
  const prior =
    logged ??
    (plan.bodyweight
      ? `Set 1 of ${state.setCount}`
      : `Set ${Math.max(1, state.setIndex - 1)} logged · ${formatKg(state.lastKg)} kg × ${state.lastReps}`);

  return (
    <View style={styles.stack}>
      <LockCard
        state={state}
        workoutName={plan.workoutName}
        exerciseName={plan.exerciseName}
        bodyweight={plan.bodyweight}
        onLog={() => send({ type: "log_set" })}
        onOpen={open}
      />
      <View style={styles.pill} accessibilityLabel="Compact Live Activity">
        <AppIcon size={22} />
        <Text style={styles.pillText}>
          Set {state.setIndex} of {state.setCount}
        </Text>
      </View>
      <View style={styles.live} accessibilityLabel="Expanded Live Activity">
        <View style={styles.liveHead}>
          <AppIcon size={22} />
          <Text style={styles.kicker}>FitBud · {plan.workoutName}</Text>
          <Text style={styles.whenDark}>now</Text>
        </View>
        <Text style={styles.exercise}>{plan.exerciseName}</Text>
        <Text style={styles.sub}>{progressLine(state, plan.bodyweight)}</Text>
        {logged ? <Text style={styles.logged}>{logged}</Text> : null}
        {state.finished ? null : (
          <>
            <View style={styles.stepRow}>
              <Stepper
                value={formatKg(state.kilograms)}
                unit="kg"
                lessLabel="Less weight"
                moreLabel="More weight"
                onLess={() => send({ type: "weight", direction: -1 })}
                onMore={() => send({ type: "weight", direction: 1 })}
              />
              <Stepper
                value={String(state.reps)}
                unit="reps"
                lessLabel="Fewer reps"
                moreLabel="More reps"
                onLess={() => send({ type: "reps", direction: -1 })}
                onMore={() => send({ type: "reps", direction: 1 })}
              />
            </View>
            <View style={styles.pair}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open"
                onPress={open}
                style={[styles.pairBtn, styles.pairSecondary]}
              >
                <Text style={styles.openText}>Open</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Log set ${state.setIndex}`}
                onPress={() => send({ type: "log_set" })}
                style={[styles.pairBtn, styles.pairPrimary]}
              >
                <Text style={styles.pairPrimaryText}>✓  Log set {state.setIndex}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
      <View style={styles.android} accessibilityLabel="Android workout notification">
        <View style={styles.liveHead}>
          <AppIcon size={24} />
          <Text style={styles.androidKicker}>FitBud · Workout · now</Text>
        </View>
        <Text style={styles.androidTitle}>
          {plan.exerciseName} · Set {state.setIndex} of {state.setCount}
        </Text>
        {state.loggedSet || state.setIndex > 1 ? (
          <Text style={styles.androidSub}>
            {plan.bodyweight && state.lastKg === 0
              ? `Last: ${state.lastReps} reps`
              : `Last: ${formatKg(state.lastKg)} kg × ${state.lastReps}`}
          </Text>
        ) : null}
        {state.finished ? null : (
          <>
            <View style={styles.stepRow}>
              <Stepper
                dark
                value={formatKg(state.kilograms)}
                unit="kg"
                lessLabel="Less weight"
                moreLabel="More weight"
                onLess={() => send({ type: "weight", direction: -1 })}
                onMore={() => send({ type: "weight", direction: 1 })}
              />
              <Stepper
                dark
                value={String(state.reps)}
                unit="reps"
                lessLabel="Fewer reps"
                moreLabel="More reps"
                onLess={() => send({ type: "reps", direction: -1 })}
                onMore={() => send({ type: "reps", direction: 1 })}
              />
            </View>
            <View style={styles.pair}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Log set ${state.setIndex}`}
                onPress={() => send({ type: "log_set" })}
                style={[styles.pairBtn, styles.pairPrimary]}
              >
                <Text style={styles.pairPrimaryText}>✓ Log set {state.setIndex}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open"
                onPress={open}
                style={[styles.pairBtn, styles.androidOpen]}
              >
                <Text style={styles.onDark}>Open</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
      <View style={styles.androidDim}>
        <View style={styles.liveHead}>
          <AppIcon size={24} />
          <Text style={styles.androidKicker}>FitBud · 2 min ago</Text>
        </View>
        <Text style={styles.androidTitle}>{prior}</Text>
      </View>
    </View>
  );
}

export function LockMessageCard({
  title,
  body,
  whenLabel,
}: {
  title: string;
  body: string;
  whenLabel: string;
}) {
  return (
    <View style={styles.noteCard}>
      <AppIcon size={38} />
      <View style={styles.noteBody}>
        <View style={styles.noteTop}>
          <Text style={styles.appName}>FitBud</Text>
          <Text style={styles.when}>{whenLabel}</Text>
        </View>
        <Text style={styles.noteTitle}>{title}</Text>
        {body ? <Text style={styles.noteCopy}>{body}</Text> : null}
      </View>
    </View>
  );
}

export function InAppBanner({
  title,
  body,
  openLabel,
  onOpen,
  floating = false,
  top,
}: {
  title: string;
  /** Second line (frames 29, 29b, 113): the meal's foods, the note, a prompt. */
  body?: string;
  openLabel: string;
  onOpen: () => void;
  floating?: boolean;
  top?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={openLabel}
      onPress={onOpen}
      style={[
        styles.banner,
        floating ? styles.bannerFloat : null,
        floating && top != null ? { top } : null,
      ]}
    >
      <BannerIcon size={44} />
      <View style={styles.bannerBody}>
        <Text style={styles.bannerKicker}>FitBud · now</Text>
        <Text numberOfLines={1} style={styles.bannerTitle}>
          {title}
        </Text>
        {body ? (
          <Text numberOfLines={1} style={styles.bannerLine}>
            {body}
          </Text>
        ) : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  devLine: {
    color: ink3,
    fontSize: 13,
    lineHeight: 18,
  },
  noteCard: {
    alignItems: "center",
    backgroundColor: bg,
    borderRadius: 20,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  mealCard: {
    backgroundColor: bg,
    borderRadius: 20,
    paddingBottom: 11,
    paddingLeft: 11,
    paddingRight: 14,
    paddingTop: 11,
  },
  mealTop: { alignItems: "center", flexDirection: "row", gap: 10 },
  noteBody: { flex: 1, minWidth: 0 },
  noteTop: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  appName: {
    color: ink,
    fontFamily: fontFamilyBold,
    fontSize: 13,
  },
  when: { color: "#4A4A52", fontSize: 13 },
  whenDark: { color: "#3D3D44", fontSize: 13 },
  noteTitle: {
    color: "#1C1C1E",
    flex: 1,
    fontFamily: fontFamilySemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  noteCopy: {
    color: ink2,
    fontSize: 15,
    lineHeight: 20,
    marginTop: 2,
  },
  actionStack: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  actionRow: {
    alignItems: "center",
    backgroundColor: "rgba(60,60,67,0.12)",
    borderRadius: 14,
    flex: 1,
    height: 44,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  actionDisabled: { opacity: 0.45 },
  actionText: {
    color: "#000",
    fontFamily: fontFamilySemiBold,
    fontSize: 15,
  },
  live: {
    backgroundColor: bg,
    borderRadius: 22,
    paddingBottom: 14,
    paddingHorizontal: 14,
    paddingTop: 13,
  },
  liveHead: { alignItems: "center", flexDirection: "row", gap: 8 },
  kicker: {
    color: "#3D3D44",
    flex: 1,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  exercise: {
    color: "#000",
    fontFamily: fontFamilyBold,
    fontSize: 18,
    marginTop: 8,
  },
  sub: { color: "#3D3D44", fontSize: 14, marginTop: 1 },
  logged: { color: "#3D3D44", fontSize: 13, marginTop: 8 },
  valueRow: { alignItems: "center", flexDirection: "row", gap: 10, marginTop: 10 },
  value: {
    color: "#000",
    flex: 1,
    fontFamily: fontFamilyBold,
    fontSize: 26,
    letterSpacing: -0.2,
  },
  openBtn: {
    alignItems: "center",
    backgroundColor: "rgba(60,60,67,0.12)",
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  openText: { color: "#000", fontFamily: fontFamilyBold, fontSize: 15 },
  check: {
    alignItems: "center",
    backgroundColor: navy,
    borderRadius: 28,
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  checkMark: { color: "#fff", fontFamily: fontFamilyBold, fontSize: 26 },
  pill: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: "#000",
    borderRadius: 20,
    flexDirection: "row",
    height: 36,
    justifyContent: "space-between",
    paddingLeft: 8,
    paddingRight: 14,
    width: 168,
  },
  pillText: { color: "#fff", fontFamily: fontFamilySemiBold, fontSize: 14 },
  stepRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  stepper: {
    alignItems: "center",
    backgroundColor: "rgba(60,60,67,0.08)",
    borderRadius: 14,
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 3,
  },
  stepperDark: { backgroundColor: androidBtn },
  stepBtn: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 12,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  stepBtnDark: { backgroundColor: "transparent" },
  stepBtnText: { color: "#000", fontFamily: fontFamilySemiBold, fontSize: 22 },
  stepNumber: { color: "#000", fontFamily: fontFamilyBold, fontSize: 20 },
  pair: { flexDirection: "row", gap: 8, marginTop: 10 },
  pairBtn: {
    alignItems: "center",
    borderRadius: 25,
    height: 50,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  pairSecondary: { backgroundColor: "rgba(60,60,67,0.12)", flex: 1 },
  pairPrimary: { backgroundColor: navy, flex: 2 },
  pairPrimaryText: { color: "#fff", fontFamily: fontFamilyBold, fontSize: 16 },
  android: {
    backgroundColor: androidCard,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  androidDim: {
    backgroundColor: androidCard,
    borderRadius: 24,
    opacity: 0.72,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  androidKicker: { color: androidSub, flex: 1, fontSize: 12 },
  androidTitle: {
    color: "#fff",
    fontFamily: fontFamilySemiBold,
    fontSize: 16,
    marginTop: 10,
  },
  androidSub: { color: androidSub, fontSize: 14, marginTop: 2 },
  androidOpen: { backgroundColor: androidBtn, flex: 1 },
  onDark: { color: "#fff", fontFamily: fontFamilyBold, fontSize: 16 },
  onDarkMuted: { color: androidSub, fontSize: 12 },
  banner: {
    alignItems: "center",
    // Opaque (D-W12-33): iOS cannot draw a shadow efficiently over a
    // translucent fill and logs an RCTView ADVICE line, which fails the device
    // gate. The live in-app banner is now NoticeHost's (Z12-38); this one is
    // the hostless fallback and the widget-tips preview.
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 11,
    minHeight: 64,
    paddingVertical: 10,
    shadowColor: navy,
    shadowOpacity: 0.24,
    shadowRadius: 14,
  },
  bannerFloat: {
    left: 10,
    position: "absolute",
    right: 10,
    top: 56,
    zIndex: 50,
  },
  bannerBody: { flex: 1, minWidth: 0 },
  bannerKicker: { color: "#4A4A52", fontFamily: fontFamilySemiBold, fontSize: 13 },
  bannerTitle: { color: "#000", fontSize: 17, fontFamily: fontFamilySemiBold },
  bannerLine: { color: "#2B2B33", fontSize: 15, lineHeight: 20 },
  chevron: {
    color: "#4A4A52",
    fontSize: 22,
    textAlign: "center",
    width: 44,
  },
});
