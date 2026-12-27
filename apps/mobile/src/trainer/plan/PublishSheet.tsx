import { useMemo, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import type { AssignPlanVersionRequest, PlanContent } from "@fitbud/contracts";
import { formatCivilDate, localDateTimeToUtcIso, nextCalendarWeekRange } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ChoiceRow } from "../../components/ChoiceRow";
import { LinkButton } from "../../components/LinkButton";
import { SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { StateHero } from "../../components/StateHero";
import { StepperRow } from "../../components/StepperRow";
import { Text } from "../../components/Text";
import { addDays, localDateInTimezone } from "../../lib/dates";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { stage1Api } from "../../lib/stage1Api";
import { createThemedStyles } from "../../providers/ThemeProvider";
import type { OpenedPlan } from "./openPlan";
import { planChanges, planOutline } from "./planChanges";
import { publishChecks } from "./planEdit";
import { PlanContentView } from "./PlanContentView";
import { plural } from "./planModel";

type PublishClient = NonNullable<OpenedPlan["client"]>;
type Start = "today" | "monday" | "pick";

/** A plan runs for eight weeks, and can start up to four weeks ahead, as on web. */
const WEEKS = 8;
const MAX_DAYS_AHEAD = 28;
const CHANGES_SHOWN = 6;

export function publishRequest(from: string, timeZone: string): AssignPlanVersionRequest {
  return {
    window: 7,
    effectiveFrom: localDateTimeToUtcIso(from, timeZone, 0, 0, 0),
    effectiveTo: localDateTimeToUtcIso(lastDay(from), timeZone, 23, 59, 59),
    windowFrom: from,
    windowTo: addDays(from, 6),
    notifyClient: true,
    dryRun: false,
  };
}

function lastDay(from: string): string {
  return addDays(from, WEEKS * 7 - 1);
}

/** What changes for the client, when it starts, and the one way to publish it. */
export function PublishSheet({
  visible,
  title,
  content,
  client,
  sent,
  onDismiss,
  onPublished,
  onSetUp,
  onDone,
}: {
  visible: boolean;
  title: string;
  content: PlanContent;
  client: PublishClient;
  /**
   * One key per start date: a retry after a lost answer never publishes twice,
   * also when the sheet was closed in between.
   */
  sent: { current: { from: string; key: string } | null };
  onDismiss: () => void;
  /** The version is live or scheduled: nothing more can be saved to it. */
  onPublished: () => void;
  /** Opens the coaching setup, for a plan that waits for it. */
  onSetUp: () => void;
  onDone: () => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const first = client.name.split(" ")[0] || client.name;
  const today = localDateInTimezone(client.timeZone);
  const monday = nextCalendarWeekRange(today).fromDate;
  // A change to a running plan is usually meant for now, a first plan for Monday.
  const [start, setStart] = useState<Start>(client.live ? "today" : "monday");
  const [picked, setPicked] = useState(() => addDays(today, 1));
  const [all, setAll] = useState(false);
  const [fullPlan, setFullPlan] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ from: string; scheduled: boolean } | null>(null);
  const checks = useMemo(
    () => publishChecks(title, content, client.expected),
    [title, content, client.expected],
  );
  const changes = useMemo(
    () =>
      client.live
        ? planChanges(client.live, content)
        : { whole: true, items: planOutline(content) },
    [client.live, content],
  );
  const from = start === "today" ? today : start === "monday" ? monday : picked;
  const shown = all ? changes.items : changes.items.slice(0, CHANGES_SHOWN);
  const blocked = checks.blocking.length > 0;

  async function publish() {
    if (blocked || sending) return;
    if (sent.current?.from !== from) sent.current = { from, key: createIdempotencyKey() };
    setSending(true);
    setError(null);
    try {
      const { created } = await stage1Api(api).assignPlanVersion(
        client.planId,
        client.versionId,
        publishRequest(from, client.timeZone),
        sent.current.key,
      );
      onPublished();
      setPublished({
        from,
        // Set up on web since this opened: the days were made after all.
        scheduled: client.expected != null || created.workouts + created.meals > 0,
      });
    } catch (err) {
      reportError("plan-editor.publish", err);
      setError(userFacingMessage(err, { fallback: "Couldn't publish the plan. Try again." }));
    } finally {
      setSending(false);
    }
  }

  if (published && !published.scheduled) {
    return (
      <BottomSheet
        visible={visible}
        title="Published"
        onDismiss={onDone}
        footer={
          <>
            <Button testID="publish-set-up" label="Set up coaching" onPress={onSetUp} />
            <LinkButton label="Later" onPress={onDone} style={styles.keep} />
          </>
        }
      >
        <StateHero
          icon="calendar"
          title="Not on the schedule yet"
          body={`${title} is published, but ${first} has no workouts or meals to do until you set up coaching.`}
        />
      </BottomSheet>
    );
  }

  if (published) {
    return (
      <BottomSheet
        visible={visible}
        title="Published"
        onDismiss={onDone}
        footer={<Button label="Done" onPress={onDone} />}
      >
        <StateHero
          icon="check"
          tone="good"
          title={
            published.from === today
              ? `${first} sees it from today`
              : `${first} starts it ${formatCivilDate(published.from)}`
          }
          body={`${title} runs until ${formatCivilDate(lastDay(published.from))}.`}
        />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      title={client.live ? "Review changes" : "Review plan"}
      subtitle={`${title} for ${client.name}`}
      onDismiss={() => {
        if (!sending) onDismiss();
      }}
      footer={
        <>
          {error ? (
            <Text variant="subhead" tone="crit" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            label="Publish plan"
            loading={sending}
            disabled={blocked}
            onPress={() => void publish()}
          />
          <LinkButton
            label="Keep editing"
            disabled={sending}
            onPress={onDismiss}
            style={styles.keep}
          />
        </>
      }
    >
      {blocked ? (
        <Notice
          icon="alert"
          tone="attention"
          text={checks.blocking.join("\n")}
          style={styles.notice}
        />
      ) : null}
      {client.expected ? null : (
        <Notice
          icon="calendar"
          tone="attention"
          text={`Coaching isn’t set up for ${first} yet, so nothing goes on the schedule until it is. You can publish now and set it up next.`}
          style={styles.notice}
        />
      )}
      {checks.notes.length > 0 ? (
        <Notice icon="note" text={checks.notes.join("\n")} style={styles.notice} />
      ) : null}

      <SectionTitle
        first
        title={
          !client.live
            ? "In this plan"
            : changes.whole
              ? "Replaces the active plan"
              : changes.items.length > 0
                ? plural(changes.items.length, "change")
                : "No changes"
        }
      />
      {changes.items.length === 0 ? (
        <Text variant="body" tone="ink2">
          This draft matches the active plan. Publishing starts it again for another 8 weeks.
        </Text>
      ) : null}
      <View style={styles.changes}>
        {shown.map((change, index) => (
          <View key={`${index}-${change.title}`} style={styles.change} accessible>
            <Text variant="bodyStrong">{change.title}</Text>
            <Text variant="caption">{change.line}</Text>
          </View>
        ))}
      </View>
      {changes.items.length > CHANGES_SHOWN ? (
        <LinkButton
          label={all ? "Show fewer" : `Show all ${changes.items.length}`}
          onPress={() => setAll(!all)}
          style={styles.link}
        />
      ) : null}
      <LinkButton
        label={fullPlan ? "Hide the full plan" : "See the full plan"}
        onPress={() => setFullPlan(!fullPlan)}
        style={styles.link}
      />
      {fullPlan ? <PlanContentView inSheet content={content} /> : null}

      <SectionTitle title="Starts" style={styles.section} />
      <View accessibilityRole="radiogroup" accessibilityLabel="Start date">
        <ChoiceRow
          label="Today"
          detail={formatCivilDate(today)}
          selected={start === "today"}
          onPress={() => setStart("today")}
        />
        <ChoiceRow
          divider
          label="Next Monday"
          detail={formatCivilDate(monday)}
          selected={start === "monday"}
          onPress={() => setStart("monday")}
        />
        <ChoiceRow
          divider
          label="Another day"
          detail="Up to 4 weeks ahead"
          selected={start === "pick"}
          onPress={() => setStart("pick")}
        />
      </View>
      {start === "pick" ? (
        <StepperRow
          label="Day"
          lessLabel="A day earlier"
          moreLabel="A day later"
          onLess={picked > addDays(today, 1) ? () => setPicked(addDays(picked, -1)) : undefined}
          onMore={
            picked < addDays(today, MAX_DAYS_AHEAD)
              ? () => setPicked(addDays(picked, 1))
              : undefined
          }
        >
          {formatCivilDate(picked)}
        </StepperRow>
      ) : null}
      <Text variant="caption" style={styles.foot}>
        {[
          `Runs for ${WEEKS} weeks, until ${formatCivilDate(lastDay(from))}.`,
          client.live
            ? "Workouts already started and meals already logged keep the plan they were logged with."
            : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  keep: { alignSelf: "center", minHeight: 44 },
  link: { minHeight: 44 },
  notice: { marginBottom: 12 },
  changes: { gap: 7, marginTop: 4 },
  change: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    gap: 3,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  section: { marginTop: 14 },
  foot: { marginTop: 12 },
}));
