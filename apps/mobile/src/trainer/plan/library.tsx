import { useEffect, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import {
  NUTRIENT_SCALE,
  type ExerciseLibraryItem,
  type FoodLibraryItem,
} from "@fitbud/contracts";
import { formatNumber, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { IconTile } from "../../components/IconTile";
import { LinkButton } from "../../components/LinkButton";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { usePagedList, type PagedList } from "../usePagedList";
import { firstPortion } from "./planEdit";
import { foodPortion } from "./planModel";
import { Bone } from "../../motion/Bone";

const PAGE = 30;
const TYPING_MS = 300;

/** The muscles most of the library trains; stored keys, as the API matches them. */
export const MUSCLES = ["chest", "upper_back", "shoulders", "quads", "glutes", "abs"] as const;
export type MuscleFilter = "all" | (typeof MUSCLES)[number];

export const MUSCLE_OPTIONS: Array<{ id: MuscleFilter; label: string }> = [
  { id: "all", label: "All" },
  ...MUSCLES.map((id) => ({ id, label: labelFor("body_part", id) })),
];

function isOffline(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  return err instanceof ApiClientError && err.status === 0;
}

function onError(err: unknown) {
  if (!isOffline(err)) reportError("trainer.library", err);
}

export function useExerciseLibrary(query: string, muscle: MuscleFilter, enabled = true) {
  const { api } = useAuth();
  const q = query.trim();
  return usePagedList<ExerciseLibraryItem>({
    queryKey: `${muscle}|${q}`,
    enabled,
    debounceMs: TYPING_MS,
    getKey: (item) => item.id,
    isOffline,
    onError,
    fetchPage: (cursor) =>
      api.listExerciseLibrary({
        limit: PAGE,
        ...(cursor ? { cursor } : {}),
        ...(q ? { q } : {}),
        ...(muscle === "all" ? {} : { muscleGroup: muscle }),
      }),
  });
}

export function useFoodLibrary(query: string, enabled = true) {
  const { api } = useAuth();
  const q = query.trim();
  return usePagedList<FoodLibraryItem>({
    queryKey: q,
    enabled,
    debounceMs: TYPING_MS,
    getKey: (item) => item.id,
    isOffline,
    onError,
    fetchPage: (cursor) =>
      api.listFoodLibrary({
        limit: PAGE,
        ...(cursor ? { cursor } : {}),
        ...(q ? { q } : {}),
      }),
  });
}

/** "Chest · Barbell, Bench" */
export function exerciseLine(
  item: Pick<ExerciseLibraryItem, "primaryMuscles" | "equipment">,
): string {
  return [
    item.primaryMuscles.map((muscle) => labelFor("body_part", muscle)).join(", "),
    equipmentText(item.equipment),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Empty when nobody filled it in, which is not the same as "none". */
export function equipmentText(equipment: readonly string[]): string {
  const named = equipment.filter((value) => value !== "none");
  if (named.length > 0) {
    return named.map((value) => labelFor("equipment", value)).join(", ");
  }
  return equipment.length > 0 ? "No equipment" : "";
}

/** "1 glass (250 ml) · 142 kcal"; null when no serving has a known weight. */
export function foodLine(item: FoodLibraryItem): string | null {
  const portion = firstPortion(item);
  if (!portion) return null;
  const { energyKcalScaled } = portion.calculated;
  return [
    foodPortion(portion),
    energyKcalScaled == null
      ? null
      : `${formatNumber(Math.round(energyKcalScaled / NUTRIENT_SCALE))} kcal`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function LibraryRow({
  icon,
  title,
  line,
  divider,
  end = "next",
  onPress,
}: {
  icon: GlyphName;
  title: string;
  line: string;
  divider: boolean;
  end?: "next" | "plus";
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line ? `${title}, ${line}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        divider ? styles.rule : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <IconTile icon={icon} />
      <View style={styles.copy}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        {line ? (
          <Text variant="caption" numberOfLines={2}>
            {line}
          </Text>
        ) : null}
      </View>
      <Glyph name={end} size={18} color={end === "plus" ? colors.brandInk : colors.ink3} />
    </Pressable>
  );
}

/** Rows of a library inside a sheet, with its loading, failed and empty states. */
export function LibraryRows<T>({
  list,
  empty,
  children,
}: {
  list: PagedList<T>;
  empty: string;
  children: (item: T, index: number) => ReactNode;
}) {
  const styles = useStyles();
  if (list.loading) {
    return (
      <View accessibilityLabel="Loading" accessibilityLiveRegion="polite">
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={[styles.row, index > 0 ? styles.rule : null]}>
            <Bone style={styles.skelTile} />
            <View style={styles.copy}>
              <Bone style={[styles.skel, { width: "62%" }]} />
              <Bone style={[styles.skel, { width: "38%" }]} />
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (list.error && list.items.length === 0) {
    return (
      <View style={styles.state}>
        <Text variant="body" tone="ink2">
          {list.error === "offline"
            ? "You're offline. Reconnect to search the library."
            : "Couldn't load the library."}
        </Text>
        <LinkButton label="Try again" onPress={list.refresh} />
      </View>
    );
  }
  return (
    <View>
      {list.items.length === 0 ? (
        <Text variant="body" tone="ink2" style={styles.state}>
          {empty}
        </Text>
      ) : null}
      {list.items.map(children)}
      {list.hasMore ? (
        <LinkButton
          label={
            list.loadingMore ? "Loading more…" : list.moreError ? "Try again" : "Show more"
          }
          disabled={list.loadingMore}
          onPress={list.moreError ? list.retryMore : list.loadMore}
          style={styles.more}
        />
      ) : null}
    </View>
  );
}

/** The last non-null value, so a sheet keeps its content while it slides away. */
export function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  useEffect(() => {
    if (value != null) setLast(value);
  }, [value]);
  return value ?? last;
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 62,
    paddingVertical: 10,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 3, minWidth: 0 },
  skelTile: {
    backgroundColor: t.colors.skel1,
    borderRadius: t.radii.tile,
    height: 38,
    width: 38,
  },
  skel: { backgroundColor: t.colors.skel1, borderRadius: 7, height: 12, marginVertical: 2 },
  state: { gap: 6, paddingVertical: 14 },
  more: { alignSelf: "center", minHeight: 44 },
}));
