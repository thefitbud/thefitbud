import type { ReactNode } from "react";
import { View } from "react-native";
import type { ResponsivenessResponse, WeekReadModel, WorkspaceActivityItem } from "@fitbud/contracts";
import type { RingDatum } from "@fitbud/ui-mobile";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { ListRow } from "../../components/ListRow";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { NutritionPanel } from "../../trainee/today/TodaySummaryCard";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { DetailRow, LoggedRow } from "./DetailRow";
import { RemindersRow } from "./RemindersCard";

/** What this client needs from the coach now: the page's one violet card. */
export function LeadCard({
  eyebrow,
  age,
  title,
  chip,
  children,
}: {
  eyebrow: string;
  age?: string;
  title: string;
  chip?: ReactNode;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <DarkCard>
      <View style={styles.leadTop}>
        <View style={styles.leadDot} />
        <Text variant="label" tone="heroSub" style={styles.flex}>
          {eyebrow}
        </Text>
        {age ? (
          <Text variant="caption" tone="heroSub">
            {age}
          </Text>
        ) : null}
      </View>
      <Text variant="headline" tone="heroFg" style={styles.leadTitle}>
        {title}
      </Text>
      {chip}
      {children}
    </DarkCard>
  );
}

/** Today's kcal and macros against the plan, drawn like the client's own Today. */
export function FoodToday({
  nutrition,
  disabled,
  onReview,
}: {
  nutrition: WeekReadModel["todayNutrition"];
  disabled: boolean;
  onReview: () => void;
}) {
  const { logged, assigned } = nutrition;
  const unknown = logged.hasUnknown === true;
  const rings: RingDatum[] = [
    { key: "kcal", label: "Kcal", logged: logged.kcal, assigned: assigned?.kcal ?? 0, unit: "kcal", unknown },
    { key: "protein", label: "Protein", logged: logged.proteinG, assigned: assigned?.proteinG ?? 0, unit: "g", unknown },
    { key: "carbs", label: "Carbs", logged: logged.carbsG, assigned: assigned?.carbsG ?? 0, unit: "g", unknown },
    { key: "fat", label: "Fat", logged: logged.fatG, assigned: assigned?.fatG ?? 0, unit: "g", unknown },
  ];
  return (
    <NutritionPanel
      title="Today's food"
      rings={rings}
      right={<LinkButton arrow label="Review day" accessibilityLabel="Review day" disabled={disabled} onPress={onReview} />}
    />
  );
}

/** Coaching: the check-in, plan and notes at a line each; every row opens its section. */
export function CoachingCard({
  checkin,
  plan,
  note,
  reminders,
  limitation,
  onProfile,
  onCheckins,
  onPlan,
  onNotes,
}: {
  checkin: string;
  /** Undefined hides the row: an ended client has no plan section. */
  plan: { title: string; line: string } | null | undefined;
  note: { body: string; line: string } | null;
  reminders: { data: ResponsivenessResponse | null; failed: boolean } | null;
  limitation: string | null;
  onProfile: () => void;
  onCheckins: () => void;
  onPlan: () => void;
  onNotes: () => void;
}) {
  const styles = useStyles();
  return (
    <Card flush style={styles.coaching}>
      <SectionTitle
        first
        title="Coaching"
        style={styles.cardTitle}
        right={<LinkButton arrow label="View profile" accessibilityLabel="View profile" onPress={onProfile} />}
      />
      <ListRow
        icon={(color) => <Glyph name="calendar" size={18} color={color} />}
        title="Next check-in"
        subtitle={checkin}
        onPress={onCheckins}
      />
      {plan === undefined ? null : (
        <ListRow
          divider
          icon={(color) => <Glyph name="book" size={18} color={color} />}
          title={plan?.title ?? "No plan yet"}
          subtitle={plan?.line}
          onPress={onPlan}
        />
      )}
      <ListRow
        divider
        icon={(color) => <Glyph name="note" size={18} color={color} />}
        title={note?.body ?? "Notes"}
        subtitle={note?.line ?? "No notes yet"}
        onPress={onNotes}
      />
      {reminders ? (
        <RemindersRow divider data={reminders.data} failed={reminders.failed} />
      ) : null}
      {limitation ? (
        <DetailRow divider icon="alert" title="Limitation" lines={[limitation]} />
      ) : null}
    </Card>
  );
}

const ACTIVITY_ICON: Record<string, GlyphName> = {
  workout: "lift",
  meal: "meal",
};

/** The last few things the client logged. */
export function RecentCard({
  items,
  when,
  canEdit,
  onEdit,
  onSeeAll,
}: {
  items: readonly WorkspaceActivityItem[];
  when: (item: WorkspaceActivityItem) => string;
  canEdit: (item: WorkspaceActivityItem) => boolean;
  onEdit: (item: WorkspaceActivityItem) => void;
  onSeeAll: () => void;
}) {
  const styles = useStyles();
  return (
    <Card flush style={styles.coaching}>
      <SectionTitle
        first
        title="Recent activity"
        style={styles.cardTitle}
        right={
          <LinkButton arrow label="See all" accessibilityLabel="See all activity" onPress={onSeeAll} />
        }
      />
      {items.length === 0 ? (
        <Text variant="body" tone="ink2" style={styles.none}>
          Nothing logged yet.
        </Text>
      ) : null}
      {items.map((item, index) => (
        <LoggedRow
          key={item.id}
          divider={index > 0}
          icon={ACTIVITY_ICON[item.type] ?? "calendar"}
          title={item.title}
          when={when(item)}
          trailing={
            canEdit(item) ? (
              <LinkButton
                label="Edit"
                accessibilityLabel={`Edit ${item.title}`}
                onPress={() => onEdit(item)}
                style={styles.edit}
              />
            ) : undefined
          }
        />
      ))}
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  flex: { flex: 1 },
  leadTop: { alignItems: "center", flexDirection: "row", gap: 8 },
  leadDot: { backgroundColor: t.colors.coral, borderRadius: 4, height: 7, width: 7 },
  leadTitle: { marginBottom: 10, marginTop: 8 },
  coaching: { paddingTop: 14 },
  // Above the first row, so the whole height of the link takes the tap.
  cardTitle: { marginBottom: 2, marginHorizontal: t.layout.tileInset, zIndex: 1 },
  none: { padding: t.layout.tileInset, paddingTop: 8 },
  edit: { alignItems: "flex-end", minHeight: 44, minWidth: 44 },
}));
