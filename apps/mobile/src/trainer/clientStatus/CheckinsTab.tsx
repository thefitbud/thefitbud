import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import type { Checkin, ClientWorkspace, Measurement } from "@fitbud/contracts";
import { formatCivilDate, formatWeight, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { Glyph } from "../../components/Glyph";
import { HeroButton } from "../../components/HeroCard";
import { ListRow } from "../../components/ListRow";
import { SectionTitle } from "../../components/Mast";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { SectionFailed, SectionLoading } from "./SectionState";
import { useClientRead } from "./useClientRead";

const PAGE = 12;
type Page = { items: Checkin[]; nextCursor: string | null };

/** The client's own words on a check-in, shortened by the row itself. */
export function checkinQuote(checkin: Checkin): string | null {
  return checkin.answers?.notes?.trim() || null;
}

function weightFor(checkin: Checkin, measurements: readonly Measurement[]): number | null {
  return (
    checkin.answers?.bodyWeightKg ??
    measurements.find(
      (item) => item.checkinId === checkin.id && item.type === "body_weight_kg",
    )?.value ??
    null
  );
}

/** Check-ins: the one that is next or waits for a reply, then the ones before it. */
export function CheckinsTab({
  relationshipId,
  workspace,
  first,
  ended,
  refreshKey,
  onOpenCheckin,
}: {
  relationshipId: string;
  workspace: ClientWorkspace;
  first: string;
  ended: boolean;
  refreshKey: number;
  onOpenCheckin: (checkinId: string) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [older, setOlder] = useState<Page | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const list = useClientRead<Page>({
    cacheKey: `trainer:client:${relationshipId}:checkins`,
    where: "client-checkins.list",
    refreshKey,
    read: async () => {
      const page = await api.listCheckins(relationshipId, { limit: PAGE });
      return { items: page.items, nextCursor: page.nextCursor ?? null };
    },
  });
  // A fresh first page starts the list again.
  useEffect(() => {
    setOlder(null);
    setMore("idle");
  }, [list.data]);

  const { pendingReviewCheckin, nextCheckin, progress } = workspace.overview;
  const lead = ended ? null : (pendingReviewCheckin ?? nextCheckin);
  const upcoming =
    !ended && pendingReviewCheckin && nextCheckin && nextCheckin.id !== pendingReviewCheckin.id
      ? nextCheckin
      : null;
  const cadence = workspace.configuration.configuration?.checkin?.cadence;
  const cadenceText = cadence ? labelFor("checkin_cadence", cadence) : "Check-in";
  const past = useMemo(() => {
    const seen = new Set<string>();
    return [...(list.data?.items ?? []), ...(older?.items ?? [])].filter((item) => {
      if (seen.has(item.id) || item.id === lead?.id || item.status === "scheduled") return false;
      seen.add(item.id);
      return true;
    });
  }, [list.data, older, lead?.id]);
  const cursor = older ? older.nextCursor : (list.data?.nextCursor ?? null);

  async function loadMore() {
    if (!cursor || more === "loading") return;
    setMore("loading");
    try {
      const page = await api.listCheckins(relationshipId, { limit: PAGE, cursor });
      setOlder((current) => ({
        items: [...(current?.items ?? []), ...page.items],
        nextCursor: page.nextCursor ?? null,
      }));
      setMore("idle");
    } catch (err) {
      reportError("client-checkins.more", err);
      setMore("failed");
    }
  }

  return (
    <View testID="client-checkins">
      {lead?.status === "submitted" ? (
        <DarkCard style={styles.lead}>
          <View style={styles.leadTop}>
            <Text variant="headline" tone="heroFg" style={styles.flex}>
              Check-in to review
            </Text>
            <Text variant="caption" tone="heroSub">
              {formatCivilDate(lead.localDate)}
            </Text>
          </View>
          <Text variant="body" tone="heroFg" numberOfLines={4}>
            {checkinQuote(lead) ? `“${checkinQuote(lead)}”` : `${first} is waiting for your reply.`}
          </Text>
          <HeroButton label="Review & reply" onPress={() => onOpenCheckin(lead.id)} />
        </DarkCard>
      ) : lead ? (
        <Card style={styles.lead}>
          <View style={styles.leadTop}>
            <Text variant="headline" style={styles.flex} accessibilityRole="header">
              Next check-in
            </Text>
            <StatusChip kind="checkin" value={lead.status} />
          </View>
          <Text variant="numberLg">{formatCivilDate(lead.localDate)}</Text>
          <Text variant="caption">
            {lead.status === "scheduled"
              ? cadenceText
              : `${cadenceText} · Waiting for ${first} to submit`}
          </Text>
          {lead.status === "scheduled" ? null : (
            <Button
              label="Open check-in"
              variant="tint"
              onPress={() => onOpenCheckin(lead.id)}
              style={styles.leadAction}
            />
          )}
        </Card>
      ) : (
        <Card style={styles.lead}>
          <Text variant="headline">Next check-in</Text>
          <Text variant="body" tone="ink2">
            {ended ? "No check-ins after coaching ended" : "No check-in scheduled"}
          </Text>
        </Card>
      )}
      {upcoming ? (
        <Text variant="caption" style={styles.upcoming}>
          {`Next after this · ${formatCivilDate(upcoming.localDate)}`}
        </Text>
      ) : null}

      <SectionTitle title="Past check-ins" style={styles.section} />
      {list.data ? (
        <Card flush>
          {past.length === 0 ? (
            <Text variant="body" tone="ink2" style={styles.none}>
              No past check-ins yet.
            </Text>
          ) : null}
          {past.map((item, index) => {
            const weight = weightFor(item, progress.measurements);
            const quote = checkinQuote(item);
            return (
              <ListRow
                key={item.id}
                divider={index > 0}
                icon={(color) => (
                  <Glyph
                    name={
                      item.status === "reviewed"
                        ? "check"
                        : item.status === "submitted"
                          ? "message"
                          : "calendar"
                    }
                    size={18}
                    color={color}
                  />
                )}
                title={formatCivilDate(item.localDate)}
                subtitle={[
                  labelFor("checkin_status", item.status),
                  weight != null ? formatWeight(weight) : null,
                  quote ? `“${quote}”` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => onOpenCheckin(item.id)}
              />
            );
          })}
        </Card>
      ) : list.status === "failed" ? (
        <SectionFailed text="Couldn't load the check-ins." onRetry={list.retry} />
      ) : (
        <SectionLoading label="Past check-ins" />
      )}
      {cursor ? (
        <Button
          label={more === "failed" ? "Couldn't load more. Try again" : "Show earlier check-ins"}
          variant="text"
          loading={more === "loading"}
          onPress={() => void loadMore()}
        />
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  flex: { flex: 1 },
  lead: { gap: 6 },
  leadTop: { alignItems: "center", flexDirection: "row", gap: 10 },
  leadAction: { marginTop: 8 },
  upcoming: { marginHorizontal: 2, marginTop: 10 },
  section: { marginTop: 20 },
  none: { padding: 15 },
}));
