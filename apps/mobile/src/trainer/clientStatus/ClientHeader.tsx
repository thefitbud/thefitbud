import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../../components/Button";
import { HeaderBack } from "../../components/HeaderBack";
import { IconButton } from "../../components/IconTile";
import { TabStrip } from "../../components/TabStrip";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { ClientAvatar } from "../ClientAvatar";
import { Bone } from "../../motion/Bone";

export type ClientTab = "overview" | "plan" | "activity" | "progress" | "checkins" | "notes";

const TAB_LABEL: Record<ClientTab, string> = {
  overview: "Overview",
  plan: "Plan",
  activity: "Activity",
  progress: "Progress",
  checkins: "Check-ins",
  notes: "Notes",
};

/**
 * The top of a client's page, the same on every section: who it is, how they
 * are doing, "+ Note", and the sections themselves.
 */
export function ClientHeader({
  name,
  meta,
  metaPending,
  time,
  chip,
  backLabel,
  onBack,
  onMore,
  note,
  tabs,
}: {
  name: string;
  /** "Lean bulk · week 5" */
  meta: string;
  /** Not known yet: a quiet line stands in. */
  metaPending: boolean;
  /** The client's clock, when it differs from the coach's. */
  time: string | null;
  chip: ReactNode;
  backLabel?: string;
  onBack: () => void;
  onMore: () => void;
  note?: { disabled: boolean; onPress: () => void };
  tabs?: {
    ids: readonly ClientTab[];
    value: ClientTab;
    onChange: (next: ClientTab) => void;
  };
}) {
  const styles = useStyles();
  return (
    <View>
      <View style={styles.nav}>
        <HeaderBack onPage onPress={onBack} label={backLabel} />
        <IconButton icon="more" tone="card" accessibilityLabel="More" onPress={onMore} />
      </View>
      <View style={styles.header}>
        <ClientAvatar name={name} size={50} />
        <View style={styles.body}>
          <Text variant="title" accessibilityRole="header">
            {name}
          </Text>
          {meta ? (
            <Text variant="caption">{meta}</Text>
          ) : metaPending ? (
            <Bone style={styles.skel} testID="skeleton-meta" />
          ) : null}
          {time ? <Text variant="caption">{time}</Text> : null}
        </View>
        {note ? (
          <Button
            testID="client-add-note"
            label="+ Note"
            accessibilityLabel="Add note"
            variant="tint"
            size="sm"
            disabled={note.disabled}
            onPress={note.onPress}
          />
        ) : null}
      </View>
      {chip ? <View style={styles.chip}>{chip}</View> : null}
      {tabs ? (
        <TabStrip<ClientTab>
          testID="client-tabs"
          options={tabs.ids.map((id) => ({
            id,
            label: TAB_LABEL[id],
            testID: `client-tab-${id}`,
          }))}
          value={tabs.value}
          onChange={tabs.onChange}
        />
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  nav: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
    marginHorizontal: -3,
  },
  header: { alignItems: "center", flexDirection: "row", gap: 12, marginHorizontal: 2 },
  body: { flex: 1, gap: 2, minWidth: 0 },
  chip: { flexDirection: "row", marginHorizontal: 2, marginTop: 10 },
  skel: {
    backgroundColor: t.colors.skel1,
    borderRadius: 7,
    height: 13,
    marginTop: 4,
    width: "55%",
  },
}));
