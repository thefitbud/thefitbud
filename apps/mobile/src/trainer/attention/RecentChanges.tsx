import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { deviceTimeZone, formatLocalDate, formatPersonName } from "@fitbud/core";
import { fontFamilySemiBold } from "@fitbud/ui-mobile";
import { useAuth } from "../../auth/AuthProvider";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { stage1Api } from "../../lib/stage1Api";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ClientAvatar } from "../ClientAvatar";
import { readTrainerCache, trainerCacheEpoch, writeTrainerCache } from "../cache";
import { SectionFailed } from "../clientStatus/SectionState";
import { changeShape, type ChangeEvent } from "../activity/changeModel";
import { activityDayLabel, lastSevenDaysSince } from "../activity/model";
import { isNetworkFailure } from "./offline";

const SHOWN = 4;
const CACHE_KEY = "trainer:home-changes";

type FeedChange = ChangeEvent & {
  relationshipId: string;
  traineeDisplayName: string | null;
  occurredAt: string;
};
type Snapshot = { events: FeedChange[] };

export type ChangeRow = {
  id: string;
  relationshipId: string;
  name: string;
  line: string;
};

/** "Shoulder press · 10 × 8 kg → 9 × 8 kg", "Breakfast changed", "Missed workout · Upper A". */
export function changeLine(event: ChangeEvent): string | null {
  const shape = changeShape(event);
  if (!shape) return null;
  if (event.setChange) return `${event.setChange.exerciseName} · ${shape.line}`;
  if (event.type === "workout_note") return `${shape.title} · ${shape.line}`;
  if (event.workout) return `${shape.title} · ${event.workout.workoutName}`;
  return shape.title;
}

/** The newest few, under the day each one happened. */
export function recentChangeDays(
  events: FeedChange[],
  zone: string,
  today: string,
): Array<{ day: string; label: string; rows: ChangeRow[] }> {
  const days: Array<{ day: string; label: string; rows: ChangeRow[] }> = [];
  let shown = 0;
  for (const event of events) {
    const line = changeLine(event);
    if (!line || shown === SHOWN) continue;
    shown += 1;
    const day = formatLocalDate(new Date(event.occurredAt), zone);
    let group = days.find((item) => item.day === day);
    if (!group) {
      group = { day, label: activityDayLabel(day, today), rows: [] };
      days.push(group);
    }
    group.rows.push({
      id: event.id,
      relationshipId: event.relationshipId,
      name: formatPersonName(event.traineeDisplayName ?? "Client"),
      line,
    });
  }
  return days;
}

/**
 * Home, under what needs the coach: what clients logged differently from
 * their plan. Nothing to show takes no room.
 */
export function RecentChanges({
  refreshKey,
  onOpen,
  onViewAll,
}: {
  /** Moves on whenever Home reads its own data again. */
  refreshKey: number;
  onOpen: (relationshipId: string) => void;
  onViewAll: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const [events, setEvents] = useState<FeedChange[]>(
    () => readTrainerCache<Snapshot>(CACHE_KEY)?.events ?? [],
  );
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const epoch = trainerCacheEpoch();
    try {
      const page = await stage1Api(api).getActivityFeed({
        limit: SHOWN,
        since: lastSevenDaysSince(),
        changes: true,
      });
      if (turn !== latest.current) return;
      setEvents(page.events);
      setFailed(false);
      writeTrainerCache(CACHE_KEY, { events: page.events } satisfies Snapshot, epoch);
    } catch (err) {
      if (turn !== latest.current) return;
      // Offline: Home's own banner says it, and what was here stays.
      if (isNetworkFailure(err)) return;
      reportError("attention.changes", err);
      setFailed(true);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const zone = deviceTimeZone();
  const days = recentChangeDays(events, zone, formatLocalDate(new Date(), zone));
  if (days.length === 0 && !failed) return null;
  return (
    <View testID="home-changes">
      <SectionTitle
        title="Recent changes"
        right={
          days.length > 0 ? (
            <LinkButton
              label="View all ›"
              accessibilityLabel="View all changes"
              onPress={onViewAll}
            />
          ) : undefined
        }
        style={styles.title}
      />
      {days.length === 0 ? (
        <SectionFailed text="Couldn't load recent changes." onRetry={() => void load()} />
      ) : null}
      {days.map(({ day, label, rows }, at) => (
        <View key={day} style={at > 0 ? styles.nextDay : null}>
          <Text style={styles.day}>{label}</Text>
          <Card flush>
            {rows.map((row, index) => (
              <View key={row.id}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${row.name}, ${row.line}`}
                  onPress={() => onOpen(row.relationshipId)}
                  style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
                >
                  <ClientAvatar name={row.name} size={38} />
                  <View style={styles.body}>
                    <Text variant="bodyStrong">{row.name}</Text>
                    <Text variant="caption">{row.line}</Text>
                  </View>
                  <Glyph name="next" size={18} color={colors.ink3} />
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  title: { marginBottom: 0, marginTop: 14, minHeight: 44 },
  nextDay: { marginTop: 10 },
  day: {
    color: t.colors.ink2,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 8,
    marginHorizontal: 2,
    marginTop: 4,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 62,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  body: { flex: 1, gap: 1, minWidth: 0 },
  divider: { backgroundColor: t.colors.line, height: 1, marginHorizontal: 13 },
  pressed: { opacity: 0.7 },
}));
