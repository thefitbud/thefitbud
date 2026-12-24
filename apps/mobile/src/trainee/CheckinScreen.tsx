import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Pressable, TextInput, View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  Checkin,
  CheckinFieldDefinition,
  CheckinFormVersion,
  CheckinReviewOutcome,
  CoachingRelationship,
} from "@fitbud/contracts";
import {
  checkinAnswerEntries,
  formatCivilDate,
  zonedDateTimeFormat,
} from "@fitbud/core";
import { defaultTextStyle, spacing } from "@fitbud/ui-mobile";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { reportError } from "../lib/reportError";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Glyph } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { IconButton, IconTile } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { Mast, SectionTitle } from "../components/Mast";
import { Ticks } from "../components/Ticks";
import { Screen } from "../components/Screen";
import { createIdempotencyKey } from "../lib/idempotency";
import { addDays, localDateInTimezone } from "../lib/dates";
import {
  MeasureRow,
  lastValuesByType,
  measureProblem,
} from "./checkin/MeasureRow";
import {
  CheckinPhotoProblem,
  CheckinPhotoTile,
  type CheckinPhotoState,
  type PhotoProblem,
} from "./checkin/CheckinPhotoTile";
import { enqueueAndPush } from "../sync/actions";
import { useSyncEngine } from "../sync/SyncProvider";
import {
  answersToPayload,
  checkinFormLoadFailure,
  decodeChoiceList,
  draftBody,
  encodeChoiceList,
  hasBodyWeightField,
  isNetworkFailure,
  lastWeightHint,
  submitBody,
  valuesFromStoredAnswers,
} from "./checkinAnswers";
import { messageFromSyncResults, subscribeAll } from "./dataCache";
import {
  pickNextScheduledCheckin,
  pickTodayCheckin,
} from "./pickTodayCheckin";

type Step = "form" | "review" | "done";

const WIZARD_STEPS = [
  {
    label: "Body and photos",
    sectionTitles: ["Measurements", "Photos"],
  },
  {
    label: "How was your week",
    sectionTitles: ["How was your week"],
  },
  {
    label: "Reflection",
    sectionTitles: ["Reflection"],
  },
] as const;

function coachFirstName(relationship: CoachingRelationship): string {
  const raw = relationship.trainerDisplayName?.trim();
  if (!raw) return "Your coach";
  return raw.split(/\s+/)[0] ?? raw;
}

export function outcomeCopy(
  outcome: CheckinReviewOutcome,
  coach: string,
): string {
  switch (outcome) {
    case "acknowledged":
      return "Acknowledged";
    case "needs_follow_up":
      return `${coach} will follow up`;
    case "adjust_coaching":
      return `${coach} is updating your plan`;
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

function sectionForField(field: CheckinFieldDefinition): string {
  if (field.type === "measurement") return "Measurements";
  if (field.type === "photo_intent") return "Photos";
  // Ratings and wellbeing (D-MFX1-13), plus the quick choice questions.
  if (
    field.type === "scale_1_5" ||
    field.id === "wellbeing" ||
    field.type === "single_choice" ||
    field.type === "multiple_choice" ||
    field.type === "yes_no"
  ) {
    return "How was your week";
  }
  return "Reflection";
}

function groupFields(
  fields: CheckinFieldDefinition[],
): Array<{ title: string; fields: CheckinFieldDefinition[] }> {
  const order: string[] = [];
  const map = new Map<string, CheckinFieldDefinition[]>();
  for (const field of fields) {
    const title = sectionForField(field);
    if (!map.has(title)) {
      map.set(title, []);
      order.push(title);
    }
    map.get(title)!.push(field);
  }
  return order.map((title) => ({ title, fields: map.get(title)! }));
}

/** How long Send waits for the push before showing Saved (it stays queued). */
const SEND_TIMEOUT_MS = 20_000;

function canEditCheckin(status: Checkin["status"]): boolean {
  // Scheduled (not yet due) is read-only — show "Next check-in …" instead.
  return status === "due" || status === "overdue";
}

type SentEntry = ReturnType<typeof checkinAnswerEntries>[number];

/** One submitted answer as the trainee reads it. */
function sentEntryText(
  entry: SentEntry,
  field: CheckinFieldDefinition | undefined,
): string {
  const { value } = entry;
  if (entry.type === "photo_intent") return "Photo added";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const optionLabel = (id: string) =>
    field && (field.type === "single_choice" || field.type === "multiple_choice")
      ? (field.options.find((o) => o.id === id)?.label ?? id)
      : id;
  if (Array.isArray(value)) return value.map(optionLabel).join(", ");
  if (typeof value === "number") {
    if (entry.type === "scale_1_5") return `${value} of 5`;
    return entry.unit ? `${value} ${entry.unit}` : String(value);
  }
  if (typeof value === "string") {
    return entry.type === "single_choice" ? optionLabel(value) : value;
  }
  return "";
}

/** Sent state (frame 100): weight and photo count from the real answers. */
function SentTiles({ entries }: { entries: SentEntry[] }) {
  const styles = useStyles();
  const weight = entries.find(
    (entry) =>
      entry.type === "measurement" &&
      entry.unit === "kg" &&
      typeof entry.value === "number",
  );
  const photos = entries.filter((entry) => entry.type === "photo_intent").length;
  if (!weight && photos === 0) return null;
  return (
    <View style={styles.sentTiles}>
      {weight ? (
        <View style={styles.sentTile}>
          <Text style={styles.sentTileValue}>{String(weight.value)} kg</Text>
          <Text style={styles.sentTileLabel}>Weight</Text>
        </View>
      ) : null}
      {photos > 0 ? (
        <View style={styles.sentTile}>
          <Text style={styles.sentTileValue}>{photos}</Text>
          <Text style={styles.sentTileLabel}>{photos === 1 ? "Photo" : "Photos"}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Reviewed state (frame 101): "What you sent", answered questions in form order. */
function SentList({
  entries,
  fields,
}: {
  entries: SentEntry[];
  fields: readonly CheckinFieldDefinition[];
}) {
  const styles = useStyles();
  if (entries.length === 0) return null;
  return (
    <View>
      <SectionTitle title="Your answers" />
      <Card style={styles.listCard}>
        {entries.map((entry, index) => (
          <View
            key={entry.fieldId}
            style={[styles.reviewRow, index > 0 ? styles.rule : null]}
          >
            <Text variant="caption">{entry.label}</Text>
            <Text variant="bodyStrong">
              {sentEntryText(
                entry,
                fields.find((f) => f.id === entry.fieldId),
              )}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

/** "94 cm · Fri 9 Oct" for a body measurement with a stored value, else null. */
function lastMeasureLabel(
  field: CheckinFieldDefinition,
  lastByType: Record<string, { value: number; observedAt: string }>,
  lastByKey: Record<string, { value: number; localDate: string }>,
  timeZone: string,
): string | null {
  if (field.type !== "measurement") return null;
  if (field.measurementType === "other") {
    // Arm and thigh are standard keys with their own series; an unkeyed
    // `other` question has no unambiguous last value.
    const keyed = field.key ? lastByKey[field.key] : undefined;
    if (!keyed) return null;
    const when = formatCivilDate(keyed.localDate, { includeWeekday: true });
    return `${Math.round(keyed.value * 10) / 10} ${field.unit ?? "cm"} • ${when}`;
  }
  const last = lastByType[field.measurementType];
  if (!last || field.measurementType === "body_weight_kg") return null;
  const date = formatCivilDate(
    localDateInTimezone(timeZone, new Date(last.observedAt)),
    { includeWeekday: true },
  );
  const rounded = Math.round(last.value * 10) / 10;
  return `${rounded} ${field.unit ?? "cm"} • ${date}`;
}

function FieldControl({
  field,
  value,
  onChange,
  onBlur,
  lastWeight,
  lastMeasure,
  firstRow,
  photoTile,
}: {
  field: CheckinFieldDefinition;
  value: string;
  onChange: (next: string) => void;
  onBlur: () => void;
  /** Last stored weight: a hint only, never an answer until confirmed or changed. */
  lastWeight?: { value: number; label: string } | null;
  /** Last stored value of this measurement, e.g. "94 cm · Fri 9 Oct". */
  lastMeasure?: string | null;
  firstRow?: boolean;
  /** Photos tiles only: the screen's check-in, relationship and picked picture. */
  photoTile?: {
    relationshipId: string;
    checkinId: string;
    photo: CheckinPhotoState;
    onPhoto: (photo: CheckinPhotoState) => void;
    onProblem: (problem: PhotoProblem | null) => void;
  };
}) {
  const theme = useTheme();
  const styles = useStyles();
  const label = `${field.label}${field.required ? " *" : ""}`;

  if (field.type === "scale_1_5") {
    return (
      <View style={styles.field}>
        <Text variant="bodyStrong">{field.label}</Text>
        <View style={styles.scaleRow}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`${field.label} ${n}`}
              onPress={() => {
                onChange(String(n));
                onBlur();
              }}
              style={[
                styles.scaleChip,
                styles.scaleFill,
                value === String(n) ? styles.scaleChipOn : null,
              ]}
            >
              <Text
                style={[
                  styles.scaleChipText,
                  value === String(n) ? styles.scaleChipTextOn : null,
                ]}
              >
                {n}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.scaleAnch}>
          <Text variant="caption">{field.lowLabel ?? "Very low"}</Text>
          <Text variant="caption">{field.highLabel ?? "Very high"}</Text>
        </View>
      </View>
    );
  }

  if (field.type === "yes_no") {
    return (
      <View style={styles.field}>
        <Text variant="bodyStrong">{label}</Text>
        <View style={styles.scaleRow}>
          {(["yes", "no"] as const).map((option) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={`${field.label} ${option}`}
              onPress={() => {
                onChange(option);
                onBlur();
              }}
              style={[
                styles.scaleChip,
                value === option ? styles.scaleChipOn : null,
              ]}
            >
              <Text
                style={value === option ? styles.scaleChipTextOn : styles.scaleChipText}
              >
                {option === "yes" ? "Yes" : "No"}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  if (field.type === "single_choice" || field.type === "multiple_choice") {
    const multiple = field.type === "multiple_choice";
    const picked = multiple ? decodeChoiceList(value) : [value];
    return (
      <View style={styles.field}>
        <Text variant="bodyStrong">{label}</Text>
        <View style={styles.scaleRow}>
          {field.options.map((option) => {
            const on = picked.includes(option.id);
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${field.label} ${option.label}`}
                onPress={() => {
                  if (multiple) {
                    onChange(
                      encodeChoiceList(
                        on
                          ? picked.filter((id) => id !== option.id)
                          : [...picked, option.id],
                      ),
                    );
                  } else {
                    onChange(on ? "" : option.id);
                  }
                  onBlur();
                }}
                style={[styles.scaleChip, on ? styles.scaleChipOn : null]}
              >
                <Text style={on ? styles.scaleChipTextOn : styles.scaleChipText}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (field.type === "photo_intent") {
    const slot =
      field.photoSlot === "front"
        ? "Front"
        : field.photoSlot === "side"
          ? "Side"
          : field.photoSlot === "back"
            ? "Back"
            : field.label;
    if (!photoTile) return null;
    return (
      <CheckinPhotoTile
        slot={slot}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        {...photoTile}
      />
    );
  }

  if (field.type === "measurement") {
    const unit =
      field.measurementType === "body_weight_kg"
        ? "kg"
        : field.unit ?? "cm";
    const step = field.measurementType === "body_weight_kg" ? 0.1 : 0.5;
    const numeric = Number(value);
    const answered = value.trim() !== "" && Number.isFinite(numeric) && numeric > 0;
    // Steppers start from the last weight (weight only) or 70, but nothing is
    // an answer until the trainee presses a stepper button or confirms the hint.
    const current = answered
      ? numeric
      : field.measurementType === "body_weight_kg" && lastWeight
        ? lastWeight.value
        : 70;
    const shown = answered ? String(numeric) : "—";
    if (field.measurementType === "body_weight_kg") {
      return (
        <View style={styles.wbig}>
          <View>
            <Text variant="bodyStrong">Weight</Text>
            <Text style={styles.wbigVal}>
              {shown}
              {" "}
              <Text style={styles.wbigUnit}>kg</Text>
            </Text>
            {lastWeight ? (
              <Text variant="caption">Last: {lastWeight.label}</Text>
            ) : null}
          </View>
          <View style={styles.rstp}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decrease weight"
              style={styles.rstpBtn}
              onPress={() => {
                const next = Math.round((current - step) * 10) / 10;
                onChange(String(next));
                onBlur();
              }}
            >
              <Glyph name="minus" size={20} color={theme.colors.onStepper} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Increase weight"
              style={styles.rstpBtn}
              onPress={() => {
                const next = Math.round((current + step) * 10) / 10;
                onChange(String(next));
                onBlur();
              }}
            >
              <Glyph name="plus" size={20} color={theme.colors.onStepper} />
            </Pressable>
          </View>
        </View>
      );
    }
    return (
      <MeasureRow
        label={field.label}
        helpText={field.helpText}
        unit={unit}
        value={value}
        lastLabel={lastMeasure}
        problem={measureProblem(field, value)}
        first={firstRow}
        onChange={onChange}
        onBlur={onBlur}
      />
    );
  }

  return (
    <View style={styles.field}>
      <Text variant="bodyStrong">{label}</Text>
      <TextInput
        accessibilityLabel={field.label}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        multiline={field.type === "long_text"}
        keyboardType={field.type === "number" ? "decimal-pad" : "default"}
        style={field.type === "long_text" ? styles.input : styles.inputSingle}
        placeholder={field.helpText ?? ""}
        placeholderTextColor={theme.colors.ink3}
      />
    </View>
  );
}

export function CheckinScreen(props: ComponentProps<typeof CheckinScreenInner>) {
  return (
    <ThemeScope scheme="system">
      <CheckinScreenInner {...props} />
    </ThemeScope>
  );
}

function CheckinScreenInner({
  relationship,
  checkin,
  onDone,
}: {
  relationship: CoachingRelationship;
  checkin: Checkin;
  onDone: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const sync = useSyncEngine();
  const { api, me } = useAuth();
  const coach = coachFirstName(relationship);
  const timeZone = me?.timezone ?? "UTC";
  const today = localDateInTimezone(timeZone);

  const [form, setForm] = useState<CheckinFormVersion | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [recordVersion, setRecordVersion] = useState(checkin.recordVersion);
  const [wizardStep, setWizardStep] = useState(0);
  const [lastWeight, setLastWeight] = useState<{
    value: number;
    label: string;
  } | null>(null);
  const [lastByType, setLastByType] = useState<
    Record<string, { value: number; observedAt: string }>
  >({});
  const [lastByKey, setLastByKey] = useState<
    Record<string, { value: number; localDate: string }>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formNonce, setFormNonce] = useState(0);
  // Photos tiles (D-DPF-12): the picked pictures by field id, and a message under the tiles.
  const [photoPics, setPhotoPics] = useState<Record<string, CheckinPhotoState>>({});
  const [photoProblem, setPhotoProblem] = useState<PhotoProblem | null>(null);
  const [step, setStep] = useState<Step>(
    checkin.recordStatus === "submitted" || checkin.status === "reviewed"
      ? "done"
      : "form",
  );
  const [acting, setActing] = useState(false);
  // A submit row for this check-in is already in the outbox (D-MFX1-11).
  const [queued, setQueued] = useState(false);
  const mountedRef = useRef(true);
  const stepRef = useRef(step);
  stepRef.current = step;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<Date | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftInFlight = useRef<Promise<void> | null>(null);
  const recordVersionRef = useRef(recordVersion);
  recordVersionRef.current = recordVersion;
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const overdueCopy = useMemo(() => {
    if (checkin.status !== "overdue") return null;
    const yesterday = addDays(today, -1);
    if (checkin.localDate === yesterday) {
      return "This was due yesterday. You can still send it.";
    }
    return "This check-in is overdue. You can still send it.";
  }, [checkin.localDate, checkin.status, today]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      setActing(false);
    };
  }, []);

  // Reopening a check-in whose send is waiting or in flight shows the Saved
  // state, never the editable form (D-MFX1-11).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = (await sync.store?.listOutbox?.()) ?? [];
        if (cancelled) return;
        const hasSubmit = rows.some(
          (row) =>
            row.operation === "checkin.submit" &&
            row.recordId === checkin.id &&
            (row.status === "pending" || row.status === "in_flight"),
        );
        if (hasSubmit) {
          setQueued(true);
          setStep("done");
        }
      } catch (err) {
        reportError("checkin.listOutbox", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checkin.id, sync]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setFormError(null);
      try {
        const loaded = await api.getCheckinForm(checkin.id);
        if (cancelled) return;
        setForm(loaded);
        const initial = valuesFromStoredAnswers(loaded.fields, checkin.answers);

        // The last weight fills the weight field when the check-in has no
        // stored answer for it (D-DPF-3, replacing the hint-only rule of
        // D-W6-34). A stored answer always wins. The form is not shown until
        // this load ends, so the trainee cannot have typed yet.
        const weightFieldId =
          loaded.fields.find(
            (f) => f.type === "measurement" && f.measurementType === "body_weight_kg",
          )?.id ?? null;
        const weightAnswered = weightFieldId ? Boolean(initial[weightFieldId]) : false;
        const needsLast =
          (hasBodyWeightField(loaded.fields) && !weightAnswered) ||
          loaded.fields.some(
            (f) =>
              f.type === "measurement" &&
              f.measurementType !== "body_weight_kg" &&
              f.measurementType !== "other",
          );
        if (needsLast) {
          try {
            const progress = await api.getProgressSummary(relationship.id);
            if (!cancelled) {
              setLastByType(lastValuesByType(progress.measurements));
            }
            const latest = weightAnswered
              ? null
              : lastWeightHint(progress.measurements);
            if (latest && !cancelled) {
              const lastDate = formatCivilDate(
                localDateInTimezone(timeZone, new Date(latest.observedAt)),
                { includeWeekday: true },
              );
              const rounded = Math.round(latest.value * 10) / 10;
              setLastWeight({
                value: latest.value,
                label: `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} kg • ${lastDate}`,
              });
              if (weightFieldId && rounded > 0) {
                initial[weightFieldId] = String(rounded);
              }
            }
          } catch (err) {
            // The hints are optional; the form works without them.
            reportError("checkin.lastWeight", err);
          }
        }

        const seriesKeys = loaded.fields.flatMap((f) =>
          f.type === "measurement" &&
          f.measurementType === "other" &&
          (f.key === "arm" || f.key === "thigh")
            ? [f.key]
            : [],
        );
        if (seriesKeys.length > 0) {
          try {
            const metrics = await api.getProgressMetrics(relationship.id, {
              keys: seriesKeys,
              range: "all",
            });
            if (!cancelled) {
              const next: Record<string, { value: number; localDate: string }> = {};
              for (const series of metrics.series) {
                const point = series.points[series.points.length - 1];
                if (point) next[series.key] = { value: point.value, localDate: point.localDate };
              }
              setLastByKey(next);
            }
          } catch (err) {
            reportError("checkin.lastSeries", err);
          }
        }

        if (cancelled) return;
        setValues(initial);
        setOffline(false);
      } catch (err) {
        if (cancelled) return;
        // No invented form: the check-in cannot be filled in until the pinned
        // form loads. A saved draft stays on the server and in the sync queue.
        reportError("checkin.loadForm", err);
        const failure = checkinFormLoadFailure(err);
        setForm(null);
        setFormError(userFacingMessage(failure));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, checkin, relationship.id, timeZone, formNonce]);

  const fields = useMemo(() => form?.fields ?? [], [form]);
  const sections = useMemo(() => groupFields(fields), [fields]);
  // What was really answered, in the pinned form's order (never `wellbeing`
  // "OK" or any other value the trainee did not enter).
  const sentEntries = useMemo(
    () => checkinAnswerEntries(fields, answersToPayload(fields, values)),
    [fields, values],
  );
  // A wizard step with no fields is skipped (D-MFX1-13).
  const activeSteps = useMemo(() => {
    const titles = new Set(sections.map((section) => section.title));
    const filled = WIZARD_STEPS.filter((wizard) =>
      wizard.sectionTitles.some((title) => titles.has(title)),
    );
    return filled.length > 0 ? filled : [WIZARD_STEPS[0]];
  }, [sections]);
  const currentStep = activeSteps[Math.min(wizardStep, activeSteps.length - 1)]!;
  const visibleSections = useMemo(() => {
    const allowed = new Set<string>(currentStep.sectionTitles);
    return sections.filter((section) => allowed.has(section.title));
  }, [sections, currentStep]);

  const saveDraft = useCallback(async () => {
    if (!form || !canEditCheckin(checkin.status)) return;
    // Never save a draft once the check-in is sent or its send is queued.
    if (stepRef.current === "done" || checkin.recordStatus === "submitted") return;
    // Serialize drafts so overlapping blur+debounce saves cannot share a stale etag.
    if (draftInFlight.current) {
      await draftInFlight.current;
    }
    const expected = recordVersionRef.current;
    const pushDraft = (etag: number) =>
      enqueueAndPush(sync, {
        recordId: checkin.id,
        operation: "checkin.save_draft",
        expectedServerVersion: etag,
        payload: {
          checkinId: checkin.id,
          body: draftBody(etag, fields, valuesRef.current),
        },
      });
    const run = (async () => {
      try {
        let { results } = await pushDraft(expected);
        const conflicted = results.some(
          (item) => item.error?.code === "CHECKIN_VERSION_CONFLICT",
        );
        if (conflicted) {
          try {
            const fresh = await api.getCheckin(checkin.id);
            recordVersionRef.current = fresh.recordVersion;
            setRecordVersion(fresh.recordVersion);
            ({ results } = await pushDraft(fresh.recordVersion));
          } catch {
            // fall through to surface message
          }
        }
        const syncMsg = messageFromSyncResults(results, coach);
        if (syncMsg) {
          if (
            results.some(
              (item) => item.error?.code === "CHECKIN_VERSION_CONFLICT",
            )
          ) {
            try {
              const fresh = await api.getCheckin(checkin.id);
              recordVersionRef.current = fresh.recordVersion;
              setRecordVersion(fresh.recordVersion);
            } catch {
              // keep local version
            }
          }
          setError(syncMsg);
          return;
        }
        const result =
          results.find((item) => item.recordId === checkin.id) ?? results[0];
        if (result?.serverVersion != null) {
          recordVersionRef.current = result.serverVersion;
          setRecordVersion(result.serverVersion);
        }
        setError(null);
        setOffline(false);
        setDraftSavedAt(new Date());
      } catch (err) {
        reportError("checkin.saveDraft", err);
        setOffline(true);
      }
    })();
    draftInFlight.current = run;
    try {
      await run;
    } finally {
      if (draftInFlight.current === run) draftInFlight.current = null;
    }
  }, [api, checkin.id, checkin.recordStatus, checkin.status, coach, fields, form, sync]);

  function scheduleDraftSave() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => {
      void saveDraft();
    }, 600);
  }

  function flushDraftSave() {
    if (draftTimer.current) {
      clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }
    void saveDraft();
  }

  useEffect(() => {
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
    };
  }, []);

  async function submit() {
    if (!form) return;
    if (!canEditCheckin(checkin.status)) {
      setError(
        `Next check-in ${formatCivilDate(checkin.localDate, { includeWeekday: true })}.`,
      );
      return;
    }
    setActing(true);
    setError(null);
    try {
      // Cancel debounce and wait for any in-flight draft, then refetch the
      // authoritative etag. Do NOT saveDraft again here — a second draft with
      // the same expectedVersion races submit and loops CHECKIN_VERSION_CONFLICT.
      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
      if (draftInFlight.current) {
        await draftInFlight.current;
      }
      try {
        const fresh = await api.getCheckin(checkin.id);
        recordVersionRef.current = fresh.recordVersion;
        setRecordVersion(fresh.recordVersion);
        if (
          fresh.recordStatus === "submitted" ||
          fresh.status === "reviewed"
        ) {
          setStep("done");
          setOffline(false);
          return;
        }
      } catch {
        // keep ref
      }
      const expected = recordVersionRef.current;
      const pushed = await Promise.race([
        enqueueAndPush(sync, {
          recordId: checkin.id,
          operation: "checkin.submit",
          expectedServerVersion: expected,
          payload: {
            checkinId: checkin.id,
            body: submitBody(expected, fields, values),
          },
        }),
        new Promise<null>((resolve) => {
          setTimeout(() => resolve(null), SEND_TIMEOUT_MS);
        }),
      ]);
      if (pushed === null) {
        // The send is saved on the phone but the push hung: show Saved, not
        // a "Sending…" that never ends.
        if (mountedRef.current) {
          setQueued(true);
          setStep("done");
        }
        return;
      }
      const { results } = pushed;
      const conflict = results.some(
        (item) => item.error?.code === "CHECKIN_VERSION_CONFLICT",
      );
      if (conflict) {
        try {
          const fresh = await api.getCheckin(checkin.id);
          recordVersionRef.current = fresh.recordVersion;
          setRecordVersion(fresh.recordVersion);
          if (
            fresh.recordStatus === "submitted" ||
            fresh.status === "reviewed"
          ) {
            // Already accepted — never surface "changed after this version".
            setStep("done");
            setOffline(false);
            return;
          }
          // Retry once with the fresh etag (no intervening draft).
          const retry = await enqueueAndPush(sync, {
            recordId: checkin.id,
            operation: "checkin.submit",
            expectedServerVersion: fresh.recordVersion,
            payload: {
              checkinId: checkin.id,
              body: submitBody(fresh.recordVersion, fields, values),
            },
          });
          const retryMsg = messageFromSyncResults(retry.results, coach);
          if (retryMsg) {
            setOffline(false);
            setError(retryMsg);
            return;
          }
          const retryResult =
            retry.results.find((item) => item.recordId === checkin.id) ??
            retry.results[0];
          if (retryResult?.serverVersion != null) {
            recordVersionRef.current = retryResult.serverVersion;
            setRecordVersion(retryResult.serverVersion);
          }
          setStep("done");
          setOffline(false);
          return;
        } catch {
          // fall through
        }
      }
      // Submit answers an already-submitted check-in with CHECKIN_NOT_SUBMITTABLE.
      // That happens when an earlier send of this check-in (an offline one
      // waiting in the outbox) went out in the same drain: the server holds it,
      // so ask the server rather than show an error beside a Send button.
      const notSubmittable = results.some(
        (item) =>
          item.recordId === checkin.id &&
          item.status === "rejected" &&
          item.error?.code === "CHECKIN_NOT_SUBMITTABLE",
      );
      if (notSubmittable) {
        try {
          const fresh = await api.getCheckin(checkin.id);
          if (fresh.recordStatus === "submitted" || fresh.status === "reviewed") {
            recordVersionRef.current = fresh.recordVersion;
            setRecordVersion(fresh.recordVersion);
            setStep("done");
            setOffline(false);
            return;
          }
        } catch {
          // Could not ask: fall through to the server's refusal message.
        }
      }
      const syncMsg = messageFromSyncResults(results, coach);
      if (syncMsg) {
        // A server verdict: whatever an earlier draft save said, this is online.
        setOffline(false);
        setError(syncMsg);
        return;
      }
      // enqueueAndPush swallows a failed push and returns only this
      // mutation's results: none means the check-in is in the outbox, not
      // accepted. Never say "Sent" for that (TR-14e).
      if (!results.some((item) => item.recordId === checkin.id)) {
        setStep("done");
        setOffline(true);
        return;
      }
      const result = results.find((item) => item.recordId === checkin.id);
      if (result?.serverVersion != null) {
        recordVersionRef.current = result.serverVersion;
        setRecordVersion(result.serverVersion);
      }
      setStep("done");
      setOffline(false);
    } catch (err) {
      reportError("checkin.submit", err);
      if (err instanceof ApiClientError) {
        // Defensive: enqueueAndPush reports a refusal in `results`, not by
        // throwing. If an API error ever reaches here, the form stays open with
        // the API's own message: never "Sent" for a check-in the server did not
        // accept (TR-14e).
        setOffline(false);
        setError(userFacingMessage(err));
      } else if (isNetworkFailure(err)) {
        setOffline(true);
        setStep("done");
      } else {
        // A client/server disagreement is not "offline" and is not the
        // trainee's mistake: a short code, and the form stays open.
        setError("Couldn't send the check-in. Try again.");
      }
    } finally {
      setActing(false);
    }
  }

  if (checkin.status === "scheduled") {
    return (
      <Screen
        v3
        chrome="app"
        title="Check-in"
        mast={<Mast title="Check-in" leading={<HeaderBack onPress={onDone} />} />}
        footer={<Button label="Back to Today" variant="tint" onPress={onDone} />}
      >
        <CheckinCardBody
          title={`Next check-in ${formatCivilDate(checkin.localDate, { includeWeekday: true })}`}
          lines={["You can fill this in when it opens. Nothing to do until then."]}
        />
      </Screen>
    );
  }

  if (checkin.review || checkin.status === "reviewed") {
    const review = checkin.review;
    const reviewedOn = review
      ? formatCivilDate(
          localDateInTimezone(timeZone, new Date(review.createdAt)),
          { includeWeekday: true },
        )
      : null;
    const reviewedAt = review
      ? zonedDateTimeFormat("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          timeZone,
        }).format(new Date(review.createdAt))
      : null;
    return (
      <Screen
        v3
        chrome="app"
        title="Check-in"
        mast={
          <Mast
            title="Check-in"
            subtitle={`Due ${formatCivilDate(checkin.localDate, { includeWeekday: true })}`}
            leading={<HeaderBack onPress={onDone} />}
          />
        }
        footer={<Button label="Back to Today" onPress={onDone} />}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Card style={styles.replyCard}>
          <View style={styles.replyHead}>
            <View style={styles.replyAvatar}>
              <Text style={styles.replyInitials}>
                {coach.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.replyWho}>
              <Text variant="bodyStrong" accessibilityRole="header">
                {review ? outcomeCopy(review.outcome, coach) : "Acknowledged"}
              </Text>
              {reviewedOn ? (
                <Text variant="caption" tone="ink3">
                  {reviewedAt ? `${reviewedOn} · ${reviewedAt}` : reviewedOn}
                </Text>
              ) : null}
            </View>
          </View>
          {review?.notes ? (
            <Text variant="body" accessibilityLabel={`Note from ${coach}`}>
              {review.notes}
            </Text>
          ) : null}
        </Card>
        <SentList entries={sentEntries} fields={fields} />
      </Screen>
    );
  }

  if (step === "done") {
    return (
      <Screen
        v3
        chrome="app"
        title="Check-in"
        showHeader={false}
        footer={<Button label="Done" onPress={onDone} />}
      >
        {error ? <ErrorBanner message={error} /> : null}
        {offline && !queued ? (
          <Text style={styles.offline}>You're offline · it will send when you're back</Text>
        ) : null}
        <View style={styles.sentCenter}>
          <View style={styles.sentCircle}>
            <Glyph name="check" size={40} color={theme.colors.done} strokeWidth={2.4} />
          </View>
          <Text variant="largeTitle" style={styles.sentTitle} accessibilityRole="header">
            {offline || queued ? `Saved for ${coach}` : `Sent to ${coach}`}
          </Text>
          <Text variant="body" tone="ink2" style={styles.sentTitle}>
            {queued
              ? "It will send as soon as you're connected."
              : offline
              ? "It will send when you're back online."
              : `${coach} will review it. We'll let you know.`}
          </Text>
        </View>
        <SentTiles entries={sentEntries} />
      </Screen>
    );
  }

  if (step === "review") {
    return (
      <Screen
        v3
        chrome="app"
        title="Review"
        mast={
          <Mast
            title="Review"
            subtitle={`Send to ${coach}`}
            leading={<HeaderBack onPress={() => setStep("form")} />}
            actions={<LinkButton label="Cancel" onPress={onDone} />}
          />
        }
        footer={
          <Button
            label={acting ? "Sending…" : `Send to ${coach}`}
            disabled={acting}
            onPress={() => {
              void submit();
            }}
          />
        }
      >
        {error ? <ErrorBanner message={error} /> : null}
        {offline ? (
          <Text style={styles.offline}>You're offline · submit will queue</Text>
        ) : null}
        <Card style={styles.listCard}>
          {fields.map((field) => {
            const raw = values[field.id];
            if (!raw) return null;
            return (
              <View key={field.id} style={[styles.reviewRow, styles.reviewRule]}>
                <Text variant="caption">{field.label}</Text>
                <Text variant="bodyStrong">
                  {field.type === "yes_no"
                    ? raw === "yes"
                      ? "Yes"
                      : "No"
                    : field.type === "photo_intent"
                      ? "Photo added"
                      : field.type === "measurement"
                        ? `${raw} ${
                            field.measurementType === "body_weight_kg"
                              ? "kg"
                              : (field.unit ?? "cm")
                          }`
                        : field.type === "multiple_choice"
                          ? decodeChoiceList(raw)
                              .map(
                                (id) =>
                                  field.options.find((o) => o.id === id)?.label ?? id,
                              )
                              .join(", ")
                          : field.type === "single_choice"
                            ? (field.options.find((o) => o.id === raw)?.label ?? raw)
                            : raw}
                </Text>
              </View>
            );
          })}
        </Card>
      </Screen>
    );
  }

  const dueLabel = `Due ${formatCivilDate(checkin.localDate)}, 11:59 pm`;
  const draftTimeLabel = draftSavedAt
    ? zonedDateTimeFormat("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(draftSavedAt)
    : null;

  const measurementsInvalid = fields.some(
    (f) =>
      f.type === "measurement" &&
      f.measurementType !== "body_weight_kg" &&
      measureProblem(f, values[f.id] ?? "") !== null,
  );

  const formFooter = (
    <View style={styles.abar}>
      <Button
        arrow
        label="Continue"
        disabled={
          !form ||
          acting ||
          !canEditCheckin(checkin.status) ||
          ((currentStep.sectionTitles as readonly string[]).includes("Measurements") && measurementsInvalid)
        }
        onPress={() => {
          if (wizardStep < activeSteps.length - 1) {
            setWizardStep((index) => index + 1);
          } else {
            setStep("review");
          }
        }}
      />
      {draftTimeLabel ? (
        <View style={styles.savedRow}>
          <Glyph name="cloudCheck" size={16} color={theme.colors.ink3} />
          <Text variant="caption">
            Draft saved on your phone · {draftTimeLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen
      v3
      chrome="app"
      title="Check-in"
      footer={formFooter}
      mast={
        <Mast
          title="Weekly check-in"
          subtitle={dueLabel}
          leading={
            wizardStep > 0 ? (
              <HeaderBack
                label="Back"
                accessibilityLabel="Back to the last step"
                onPress={() => setWizardStep((index) => index - 1)}
              />
            ) : null
          }
          actions={
            <IconButton icon="close" accessibilityLabel="Close" onPress={onDone} />
          }
        >
          <View style={styles.steps}>
            <Ticks done={wizardStep + 1} total={activeSteps.length} />
            <Text variant="caption">
              <Text variant="caption" tone="ink" style={styles.stepName}>
                {currentStep.label}
              </Text>
              {` · step ${wizardStep + 1} of ${activeSteps.length}`}
            </Text>
          </View>
        </Mast>
      }
    >
      <Text variant="caption" style={styles.intro}>
        Takes about 3 min. Only {coach} sees your answers and photos.
      </Text>

      {error ? <ErrorBanner message={error} /> : null}
      {offline ? (
        <Text style={styles.offline}>Draft saved on phone · will sync later</Text>
      ) : null}
      {overdueCopy ? <Text style={styles.overdue}>{overdueCopy}</Text> : null}

      {loading && !form ? (
        <Text style={styles.muted} accessibilityLabel="Loading form">
          Loading form…
        </Text>
      ) : null}

      {!loading && !form ? (
        <View style={styles.banner}>
          <Text variant="headline">Form unavailable</Text>
          <Text variant="body" tone="ink2">
            {formError ?? "Couldn't open the check-in. Try again."}
          </Text>
          <Button
            label="Try again"
            onPress={() => setFormNonce((n) => n + 1)}
          />
        </View>
      ) : null}

      {visibleSections.map((section) => {
        const isPhotos = section.title === "Photos";
        const isMeasurements = section.title === "Measurements";
        const setField = (id: string) => (next: string) => {
          setValues((current) => ({ ...current, [id]: next }));
          scheduleDraftSave();
        };
        if (isMeasurements) {
          const weightFields = section.fields.filter(
            (f) => f.type === "measurement" && f.measurementType === "body_weight_kg",
          );
          const bodyFields = section.fields.filter((f) => !weightFields.includes(f));
          return (
            <View key={section.title} style={styles.section}>
              {weightFields.map((field) => (
                <View key={field.id} style={styles.cardPad}>
                  <FieldControl
                    field={field}
                    value={values[field.id] ?? ""}
                    lastWeight={lastWeight}
                    onChange={setField(field.id)}
                    onBlur={() => {
                      flushDraftSave();
                    }}
                  />
                </View>
              ))}
              {bodyFields.length > 0 ? (
                <View style={styles.cardPad}>
                  <Text variant="headline" accessibilityRole="header">
                    Body measurements
                  </Text>
                  <Text variant="caption" style={styles.measureHelp}>
                    {bodyFields.length === 1
                      ? `${coach} asks for this measurement.`
                      : `${coach} asks for these ${bodyFields.length}.`}{" "}
                    Measure in the morning, before breakfast.
                  </Text>
                  {bodyFields.map((field, index) => (
                    <FieldControl
                      key={field.id}
                      field={field}
                      value={values[field.id] ?? ""}
                      lastMeasure={lastMeasureLabel(field, lastByType, lastByKey, timeZone)}
                      firstRow={index === 0}
                      onChange={setField(field.id)}
                      onBlur={() => {
                        flushDraftSave();
                      }}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        }
        return (
          <View key={section.title} style={styles.section}>
            {section.title === currentStep.label ? null : (
              <SectionTitle
                title={section.title}
                right={isPhotos ? "Optional" : undefined}
              />
            )}
            <View style={styles.cardPad}>
              {isPhotos ? (
                <>
                <View style={styles.ph3}>
                  {section.fields.map((field) => (
                    <FieldControl
                      key={field.id}
                      field={field}
                      value={values[field.id] ?? ""}
                      onChange={setField(field.id)}
                      onBlur={() => {
                        void saveDraft();
                      }}
                      photoTile={{
                        relationshipId: relationship.id,
                        checkinId: checkin.id,
                        photo: photoPics[field.id] ?? null,
                        onPhoto: (photo) =>
                          setPhotoPics((current) => ({ ...current, [field.id]: photo })),
                        onProblem: setPhotoProblem,
                      }}
                    />
                  ))}
                </View>
                {photoProblem ? <CheckinPhotoProblem problem={photoProblem} /> : null}
                </>
              ) : (
                section.fields.map((field, index) => (
                  <View key={field.id} style={index > 0 ? styles.question : null}>
                    <FieldControl
                      field={field}
                      value={values[field.id] ?? ""}
                      onChange={setField(field.id)}
                      onBlur={() => {
                        flushDraftSave();
                      }}
                    />
                  </View>
                ))
              )}
            </View>
          </View>
        );
      })}
    </Screen>
  );
}

export function useTodayCheckinCard({
  relationship,
  onOpen,
  noPlan = false,
  planLoading = false,
}: {
  relationship: CoachingRelationship;
  onOpen: (checkin: Checkin) => void;
  /**
   * The effective plan is still loading: don't ask the server for a due
   * check-in yet (it refuses with NO_ACTIVE_CONFIGURATION until a plan is
   * published, and we don't know yet).
   */
  planLoading?: boolean;
  /**
   * The trainee has no published plan yet. The server has no check-in to
   * make due for them, so the card does not ask: it says the first one comes
   * once the coach has set the plan up (Z12-46; it used to show the server's
   * refusal).
   */
  noPlan?: boolean;
}): { due: boolean; node: ReactNode } {
  const styles = useStyles();
  const { api } = useAuth();
  const [checkin, setCheckin] = useState<Checkin | null>(null);
  const [nextScheduled, setNextScheduled] = useState<Checkin | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  // The server said the relationship has no active configuration yet.
  const [notOpenYet, setNotOpenYet] = useState(false);

  const load = useCallback(async () => {
    if (planLoading) return;
    setNotOpenYet(false);
    if (noPlan) {
      setCheckin(null);
      setNextScheduled(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // One idempotency key for ensure-due: a network blip on the CI wrangler
      // proxy drops POSTs without retry (GETs retry). Retry once on network
      // failure before showing the error card (FitBud device review).
      const ensureKey = createIdempotencyKey();
      try {
        await api.ensureDueCheckin(relationship.id, ensureKey);
      } catch (err) {
        if (!isNetworkFailure(err)) throw err;
        await api.ensureDueCheckin(relationship.id, ensureKey);
      }
      const listed = await api.listCheckins(relationship.id);
      setCheckin(pickTodayCheckin(listed.items));
      setNextScheduled(pickNextScheduledCheckin(listed.items));
    } catch (err) {
      reportError("TodayCheckinCard.load", err);
      if (err instanceof ApiClientError && err.code === "NO_ACTIVE_CONFIGURATION") {
        // Not a failure: the first check-in simply isn't open yet.
        setCheckin(null);
        setNextScheduled(null);
        setNotOpenYet(true);
        return;
      }
      // Only the API's own curated message is shown as it is; anything else
      // (a client/server disagreement, no connection) is a short code.
      setError(
        userFacingMessage(err, {
          fallback: "Couldn't load your check-in. Try again.",
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [api, noPlan, planLoading, relationship.id]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  useEffect(() => {
    return subscribeAll(() => {
      setRefreshNonce((value) => value + 1);
    });
  }, []);

  const rest = (node: ReactNode) => ({ due: false, node });

  if (loading || planLoading) {
    return rest(
      <View style={styles.banner}>
        <Text variant="caption">Checking for a due check-in…</Text>
      </View>,
    );
  }

  if (noPlan || notOpenYet) {
    const given =
      relationship.trainerDisplayName?.trim().split(/\s+/)[0] || "Your coach";
    return rest(
      <CheckinCardBody
        accessibilityLabel="Weekly check-in, not open yet"
        title="Weekly check-in"
        lines={[`Your first check-in opens once ${given} has set up your plan.`]}
      />,
    );
  }

  if (error) {
    return rest(
      <View style={styles.banner}>
        <Text variant="bodyStrong" accessibilityRole="header">
          Weekly check-in
        </Text>
        <ErrorBanner message={error} />
        <Button
          label="Try again"
          variant="tint"
          onPress={() => setRefreshNonce((value) => value + 1)}
        />
      </View>,
    );
  }

  if (!checkin) {
    return rest(
      <CheckinCardBody title="Check-in" lines={["No check-in is due right now."]} />,
    );
  }

  if (checkin.status === "scheduled") {
    return rest(
      <CheckinCardBody
        title={`Next check-in ${formatCivilDate(checkin.localDate, { includeWeekday: true })}`}
        lines={["You can fill this in when it opens."]}
      />,
    );
  }

  // Prefer coach reply whenever status is reviewed or a review payload exists.
  if (checkin.review || checkin.status === "reviewed") {
    const coach =
      relationship.trainerDisplayName?.trim().split(/\s+/)[0] || "your coach";
    return rest(
      <CheckinCardBody
        tone="good"
        title={
          checkin.review ? outcomeCopy(checkin.review.outcome, coach) : "Acknowledged"
        }
        lines={[
          checkin.review?.notes || `${coach} reviewed your check-in.`,
          nextScheduled
            ? `Next check-in ${formatCivilDate(nextScheduled.localDate, { includeWeekday: true })}`
            : null,
        ]}
        action={{ label: "See check-in", onPress: () => onOpen(checkin) }}
      />,
    );
  }

  if (checkin.status === "submitted") {
    return rest(
      <CheckinCardBody
        tone="good"
        title="Check-in sent"
        lines={[
          `Waiting for ${relationship.trainerDisplayName?.split(/\s+/)[0] ?? "your coach"} to review.`,
        ]}
        action={{ label: "See check-in", onPress: () => onOpen(checkin) }}
      />,
    );
  }

  return {
    due: true,
    node: (
      <CheckinCardBody
        prominent
        title={`Weekly check-in · Due ${formatCivilDate(checkin.localDate)}, 11:59 pm`}
        lines={["Takes about 3 min"]}
        action={{ label: "Start", accessibilityLabel: "Start check-in", onPress: () => onOpen(checkin) }}
      />
    ),
  };
}

/** The card on its own, wherever it stands. */
export function TodayCheckinCard(props: Parameters<typeof useTodayCheckinCard>[0]) {
  return <>{useTodayCheckinCard(props).node}</>;
}

/** One check-in card: icon tile, title, a line or two, and its action. */
function CheckinCardBody({
  title,
  lines,
  action,
  tone = "brand",
  prominent = false,
  accessibilityLabel,
}: {
  title: string;
  lines: ReadonlyArray<string | null>;
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  tone?: "brand" | "good";
  /** Due now: the violet-tint notice at the top of Today. */
  prominent?: boolean;
  accessibilityLabel?: string;
}) {
  const styles = useStyles();
  return (
    <View
      style={[styles.banner, styles.checkinCard, prominent ? styles.checkinDue : null]}
      accessibilityLabel={accessibilityLabel}
    >
      <IconTile icon="calendar" tone={prominent ? "solid" : tone} />
      <View style={styles.checkinCopy}>
        <Text variant="bodyStrong" accessibilityRole="header">
          {title}
        </Text>
        {lines.filter(Boolean).map((line) => (
          <Text key={line} variant="caption">
            {line}
          </Text>
        ))}
      </View>
      {action ? (
        <Button
          label={action.label}
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          size="sm"
          variant={prominent ? "primary" : "tint"}
          onPress={action.onPress}
        />
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  banner: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: spacing.sm,
    padding: 15,
  },
  checkinCard: { alignItems: "center", flexDirection: "row", gap: 11 },
  checkinDue: {
    backgroundColor: t.colors.brandTint,
    borderColor: t.colors.brandTint,
    paddingVertical: 11,
  },
  checkinCopy: { flex: 1, gap: 2, minWidth: 0 },
  section: { gap: 12, marginBottom: 12 },
  field: { gap: 10 },
  input: {
    ...defaultTextStyle,
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    color: t.colors.ink,
    fontSize: 16,
    minHeight: 96,
    padding: 12,
    textAlignVertical: "top",
  },
  inputSingle: {
    ...defaultTextStyle,
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    color: t.colors.ink,
    fontSize: 16,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  scaleRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  scaleChip: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    justifyContent: "center",
    minHeight: 46,
    minWidth: 46,
    paddingHorizontal: 13,
  },
  scaleFill: { flex: 1 },
  scaleChipOn: { backgroundColor: t.colors.brand },
  reviewRow: { gap: 3, paddingVertical: 11 },
  reviewRule: { borderTopColor: t.colors.line, borderTopWidth: 1, marginTop: -1 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  listCard: { overflow: "hidden", paddingVertical: 4 },
  overdue: {
    color: t.colors.ink2,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  muted: {
    color: t.colors.ink3,
    fontSize: 13,
  },
  offline: {
    color: t.colors.ink3,
    fontSize: 12,
    marginBottom: spacing.sm,
  },
  intro: { marginBottom: 12, paddingHorizontal: 2 },
  steps: { gap: 7, marginTop: 11 },
  stepName: { fontWeight: "700" },
  measureHelp: { marginTop: 3 },
  question: {
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    marginTop: 16,
    paddingTop: 16,
  },
  cardPad: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    padding: 15,
  },
  wbig: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  wbigVal: {
    color: t.colors.ink,
    fontSize: 34,
    fontWeight: "700",
    letterSpacing: -1.2,
    lineHeight: 41,
  },
  wbigUnit: {
    color: t.colors.ink3,
    fontSize: 17,
    fontWeight: "600",
  },
  sentCenter: { alignItems: "center", gap: spacing.md, marginBottom: 28, paddingTop: 72 },
  sentCircle: {
    alignItems: "center",
    backgroundColor: t.colors.doneTint,
    borderRadius: 30,
    height: 88,
    justifyContent: "center",
    width: 88,
  },
  sentTitle: { textAlign: "center" },
  replyCard: { gap: 12 },
  replyHead: { alignItems: "center", flexDirection: "row", gap: spacing.md },
  replyAvatar: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 20,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  replyInitials: { color: t.colors.brandInk, fontSize: 14, fontWeight: "700" },
  replyWho: { flex: 1 },
  sentTiles: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: spacing.lg,
    overflow: "hidden",
  },
  sentTile: {
    borderRightColor: t.colors.line,
    borderRightWidth: 1,
    flex: 1,
    padding: spacing.md,
  },
  sentTileValue: { color: t.colors.ink, fontSize: 17 },
  sentTileLabel: { color: t.colors.ink3, fontSize: 13, marginTop: 4 },
  rstp: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  rstpBtn: {
    alignItems: "center",
    backgroundColor: t.colors.stepperBtn,
    borderRadius: t.radii.tile,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  ph3: {
    flexDirection: "row",
    gap: 10,
  },
  scaleChipText: { color: t.colors.brandInk, fontSize: 14, fontWeight: "600" },
  scaleChipTextOn: { color: t.colors.onBrand, fontSize: 14, fontWeight: "600" },
  scaleAnch: { flexDirection: "row", justifyContent: "space-between", marginTop: -3 },
  abar: {
    gap: spacing.sm,
  },
  savedRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
  },
}));
