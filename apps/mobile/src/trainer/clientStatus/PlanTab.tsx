import { useState } from "react";
import { View } from "react-native";
import type { ClientWorkspace, PlanVersion, PlanVersionSummary } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { Glyph } from "../../components/Glyph";
import { HeroButton } from "../../components/HeroCard";
import { LinkButton } from "../../components/LinkButton";
import { ListRow } from "../../components/ListRow";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { localDateInTimezone } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { PlanContentView } from "../plan/PlanContentView";
import type { EditorFocus, PlanEditorTarget } from "../plan/openPlan";
import { planShapeLine } from "../plan/planModel";
import { SaveTemplateSheet } from "../templates/SaveTemplateSheet";
import { StartPlanSheet } from "../templates/StartPlanSheet";
import { SectionFailed, SectionLoading } from "./SectionState";
import { useClientRead } from "./useClientRead";

type Version = PlanVersionSummary & { planTitle: string };

function civil(iso: string | null, zone: string): string | null {
  return iso ? formatCivilDate(localDateInTimezone(zone, new Date(iso))) : null;
}

/** "Active since Thu 10 Dec", "Thu 3 Sep to Thu 10 Dec", "Starts Mon 28 Dec", "Not published". */
export function versionLine(
  version: Pick<PlanVersionSummary, "status" | "effectiveFrom" | "effectiveTo">,
  zone: string,
): string {
  const from = civil(version.effectiveFrom, zone);
  const to = civil(version.effectiveTo, zone);
  switch (version.status) {
    case "effective":
      if (from && to) return `${from} to ${to}`;
      return from ? `Active since ${from}` : "Active";
    case "scheduled":
      return from ? `Starts ${from}` : "Scheduled";
    case "draft":
      return "Draft, not published";
    default:
      return from && to ? `${from} to ${to}` : (from ?? "Earlier version");
  }
}

/** Plan: the live version, its week and meals, and the versions before it. */
export function PlanTab({
  relationshipId,
  plan,
  startOpen = false,
  name,
  ended,
  offline = false,
  zone,
  refreshKey,
  onEditPlan,
  onSaved,
}: {
  relationshipId: string;
  plan: ClientWorkspace["plan"];
  /** Open the "Build a plan" picker straight away. */
  startOpen?: boolean;
  /** The client's full name. */
  name: string;
  ended: boolean;
  /** Plans are edited online only. */
  offline?: boolean;
  /** The client's time zone. */
  zone: string;
  refreshKey: number;
  onEditPlan?: ((target: PlanEditorTarget) => void) | undefined;
  /** Something was saved that this page does not show (a template). */
  onSaved?: ((message: string) => void) | undefined;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [picked, setPicked] = useState<Version | null>(null);
  const [starting, setStarting] = useState<"on-open" | "asked" | null>(
    startOpen ? "on-open" : null,
  );
  const [saving, setSaving] = useState(false);
  const first = name.split(" ")[0] || name;
  const version = plan.version;
  const versions = useClientRead<Version[]>({
    cacheKey: `trainer:client:${relationshipId}:plan-versions`,
    where: "client-plan.versions",
    refreshKey,
    read: async () => {
      const page = await api.listPlans(relationshipId);
      return page.items
        .flatMap((item) =>
          item.versions.map((entry) => ({ ...entry, planTitle: item.plan.title })),
        )
        .sort(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) || b.versionNumber - a.versionNumber,
        );
    },
  });
  const others = (versions.data ?? []).filter((entry) => entry.id !== version?.id);
  const next = others.find((entry) => entry.status === "scheduled");
  const draft = others.find((entry) => entry.status === "draft") ?? null;
  const canEdit = !ended && onEditPlan != null;
  const edit = (focus?: EditorFocus) =>
    onEditPlan?.({
      owner: "client",
      relationshipId,
      displayName: name,
      start: { kind: "edit" },
      focus,
    });

  const draftRow =
    draft && canEdit ? (
      <Card flush style={styles.draft}>
        <ListRow
          icon={(color) => <Glyph name="edit" size={18} color={color} />}
          title={`Draft · v${draft.versionNumber}`}
          subtitle={`${first} can’t see it until you publish`}
          disabled={offline}
          onPress={() => edit()}
        />
      </Card>
    ) : null;
  const startSheet = canEdit ? (
    <StartPlanSheet
      // A draft that is already there comes first: the row above opens it.
      visible={
        starting === "asked" ||
        (starting === "on-open" && versions.status !== "loading" && !draft)
      }
      client={{ relationshipId, name }}
      hasPlan={version != null}
      draft={
        draft
          ? {
              planId: draft.planId,
              versionId: draft.id,
              versionNumber: draft.versionNumber,
              recordVersion: draft.recordVersion,
              title: draft.planTitle,
            }
          : null
      }
      onDismiss={() => setStarting(null)}
      onOpenEditor={(target) => onEditPlan(target)}
    />
  ) : null;

  if (!version || !plan.plan) {
    return (
      <View testID="client-plan">
        {draftRow}
        <StateHero
          icon="book"
          title={ended ? "No plan" : draft ? "Nothing published yet" : "No plan yet"}
          body={
            ended
              ? `${first}’s plan ended with the coaching.`
              : offline
                ? "Reconnect to build a plan."
                : draft
                  ? "Finish the draft and publish it, or start again from a template."
                  : `Build ${first} a plan from a template or from scratch.`
          }
          style={styles.state}
        >
          {canEdit ? (
            <Button
              label={draft ? "Start from a template" : "Build a plan"}
              variant={draft ? "tint" : "primary"}
              disabled={offline}
              onPress={() => setStarting("asked")}
              style={styles.stateButton}
            />
          ) : null}
        </StateHero>
        {startSheet}
      </View>
    );
  }

  const todayWeekday = new Date(`${localDateInTimezone(zone)}T00:00:00Z`).getUTCDay();
  const since = civil(version.effectiveFrom, zone);
  return (
    <View testID="client-plan">
      <DarkCard style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.dot} />
          <Text variant="label" tone="heroSub" style={styles.flex}>
            {[ended ? "Ended" : "Active", `v${version.versionNumber}`, since]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <Text variant="title" tone="heroFg">
          {plan.plan.title}
        </Text>
        <Text variant="caption" tone="heroSub">
          {planShapeLine(version.content)}
        </Text>
        {canEdit ? (
          <HeroButton
            label="Edit plan"
            disabled={offline}
            onPress={() => edit()}
          />
        ) : null}
      </DarkCard>
      {draftRow}

      <PlanContentView
        content={version.content}
        todayWeekday={ended ? null : todayWeekday}
        onEditSession={
          canEdit && !offline ? (sessionId) => edit({ sessionId }) : undefined
        }
        onEditMeal={canEdit && !offline ? (mealId) => edit({ mealId }) : undefined}
      />

      <Card flush style={styles.more}>
        {next ? (
          <ListRow
            icon={(color) => <Glyph name="calendar" size={18} color={color} />}
            title="Next version"
            subtitle={`v${next.versionNumber} · ${versionLine(next, zone)}`}
            onPress={() => {
              setPicked(next);
              setHistoryOpen(true);
            }}
          />
        ) : null}
        <ListRow
          divider={next != null}
          icon={(color) => <Glyph name="clock" size={18} color={color} />}
          title="Version history"
          subtitle={
            versions.data
              ? others.length > 0
                ? `${others.length} other ${others.length === 1 ? "version" : "versions"}`
                : "This is the first version"
              : "Earlier versions of this plan"
          }
          onPress={() => {
            setPicked(null);
            setHistoryOpen(true);
          }}
        />
        {canEdit ? (
          <>
            <ListRow
              divider
              icon={(color) => <Glyph name="book" size={18} color={color} />}
              title="Start from a template"
              subtitle="Opens as a draft"
              disabled={offline}
              onPress={() => setStarting("asked")}
            />
            <ListRow
              divider
              icon={(color) => <Glyph name="plus" size={18} color={color} />}
              title="Save as a template"
              subtitle="Use this plan for other clients"
              disabled={offline}
              onPress={() => setSaving(true)}
            />
          </>
        ) : null}
      </Card>
      {startSheet}
      <SaveTemplateSheet
        visible={saving}
        version={version}
        title={plan.plan.title}
        onDismiss={() => setSaving(false)}
        onSaved={() => {
          setSaving(false);
          onSaved?.("Saved to Templates");
        }}
      />

      <BottomSheet
        visible={historyOpen}
        title={picked ? `Version ${picked.versionNumber}` : "Version history"}
        subtitle={picked ? versionLine(picked, zone) : plan.plan.title}
        onDismiss={() => setHistoryOpen(false)}
      >
        {picked ? (
          <VersionPreview
            key={picked.id}
            version={picked}
            onBack={() => setPicked(null)}
          />
        ) : versions.data ? (
          versions.data.map((entry, index) => (
            <ListRow
              key={entry.id}
              flush
              divider={index > 0}
              icon={(color) => (
                <Glyph
                  name={entry.id === version.id ? "check" : "clock"}
                  size={18}
                  color={color}
                />
              )}
              title={`v${entry.versionNumber} · ${entry.planTitle}`}
              subtitle={versionLine(entry, zone)}
              onPress={() => setPicked(entry)}
            />
          ))
        ) : versions.status === "failed" ? (
          <SectionFailed text="Couldn't load the versions." onRetry={versions.retry} />
        ) : (
          <SectionLoading label="Versions" />
        )}
      </BottomSheet>
    </View>
  );
}

/** An earlier or upcoming version, read-only: published versions never change. */
function VersionPreview({ version, onBack }: { version: Version; onBack: () => void }) {
  const styles = useStyles();
  const { api } = useAuth();
  const full = useClientRead<PlanVersion>({
    cacheKey: `trainer:plan-version:${version.id}:${version.recordVersion}`,
    where: "client-plan.version",
    refreshKey: 0,
    read: () => api.getPlanVersion(version.planId, version.id),
  });
  return (
    <View>
      <LinkButton label="‹ All versions" accessibilityLabel="All versions" onPress={onBack} />
      {full.data ? (
        <View style={styles.preview}>
          <PlanContentView inSheet content={full.data.content} />
        </View>
      ) : full.status === "failed" ? (
        <SectionFailed text="Couldn't load this version." onRetry={full.retry} />
      ) : (
        <SectionLoading label="Plan version" lines={5} />
      )}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  flex: { flex: 1 },
  state: { paddingTop: 40 },
  hero: { gap: 5, marginBottom: t.layout.block },
  heroTop: { alignItems: "center", flexDirection: "row", gap: 7, marginBottom: 3 },
  dot: { backgroundColor: t.colors.dayMark, borderRadius: 4, height: 7, width: 7 },
  draft: { marginBottom: t.layout.block },
  stateButton: { marginTop: 16, minWidth: 200 },
  more: { marginTop: 16 },
  preview: { marginTop: 10 },
}));
