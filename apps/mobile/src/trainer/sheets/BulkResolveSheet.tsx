import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  BULK_RESOLVE_MAX_ITEMS,
  type BulkResolveItemResult,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { FactList } from "../../components/FactList";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { Notice } from "../../components/Notice";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { labelFor } from "../labels";
import {
  BULK_CONFIRM_ABOVE,
  BULK_UNDO_MS,
  bulkDayLine,
  bulkDays,
  bulkResultSummary,
  bulkRowName,
  bulkRowSubline,
  bulkRowTitle,
  isBulkCompatible,
  itemsLabel,
  resultChipLabel,
  reviewNextLabel,
  stillOpenText,
  type BulkItem,
} from "./bulkResolveModel";
import { firstNameOf } from "./exceptionSheetContent";
import {
  isNetworkFailure,
  offlineBannerText,
  resolvedOutcomePhrase,
} from "./exceptionStateContent";
import { OutcomeChoices, type ResolveOutcome } from "./OutcomeChoices";

type Phase =
  | { kind: "select" }
  /** The items are fixed here, so a retry sends the same ids on the same key. */
  | { kind: "form"; chosen: BulkItem[] }
  | {
      kind: "result";
      chosen: BulkItem[];
      results: BulkResolveItemResult[];
      bulkId: string | null;
      outcome: ResolveOutcome;
    };

type Props = {
  relationshipId: string;
  traineeDisplayName: string;
  /** This client's open items, noted ones included. */
  items: ReadonlyArray<BulkItem>;
  /** The item on screen when the sheet opened: preselected when it can be. */
  initialSelectedId: string | null;
  offline?: boolean;
  onDismiss: () => void;
  /** The API answered. Also called when the sheet was closed meanwhile. */
  onResolved: (results: BulkResolveItemResult[], outcome: ResolveOutcome) => void;
  /** Undo brought these back, each in the status it had before. */
  onRestored: (items: BulkItem[]) => void;
  onOpenItem: (exceptionId: string) => void;
  /** The client ended meanwhile: everything is read only now. */
  onEnded: (message: string) => void;
};

/**
 * Resolve several (F-MFX1-2): the web's bulk resolve (BulkPanel, D11) as one
 * sheet. Pick items, one outcome and note for all of them, a result per item
 * and Undo for 5 seconds. Only the trainer's press resolves. Mounted while open.
 */
export function BulkResolveSheet({
  relationshipId,
  traineeDisplayName,
  items,
  initialSelectedId,
  offline = false,
  onDismiss,
  onResolved,
  onRestored,
  onOpenItem,
  onEnded,
}: Props) {
  const { api } = useAuth();
  const styles = useStyles();
  const first = firstNameOf(traineeDisplayName) || "your client";
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(initialSelectedId ? [initialSelectedId] : []),
  );
  const [phase, setPhase] = useState<Phase>({ kind: "select" });
  const [outcome, setOutcome] = useState<ResolveOutcome>("talked");
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const busy = useRef(false);
  const resolveKey = useRef<{ key: string; fingerprint: string } | null>(null);
  const undoKey = useRef<string | null>(null);

  const days = useMemo(() => bulkDays(items.filter(isBulkCompatible)), [items]);
  const compatible = useMemo(() => days.flatMap((day) => day.items), [days]);
  const single = useMemo(
    () => items.filter((item) => !isBulkCompatible(item)),
    [items],
  );
  const chosen = compatible
    .filter((item) => selected.has(item.id))
    .slice(0, BULK_RESOLVE_MAX_ITEMS);
  const count = chosen.length;
  const full = count >= BULK_RESOLVE_MAX_ITEMS;
  const allSelected =
    count > 0 && count === Math.min(compatible.length, BULK_RESOLVE_MAX_ITEMS);

  useEffect(() => {
    if (!undoOpen) return undefined;
    const timer = setTimeout(() => {
      // An Undo already on its way keeps its line until the API answers.
      if (!busy.current) setUndoOpen(false);
    }, BULK_UNDO_MS);
    return () => clearTimeout(timer);
  }, [undoOpen]);

  function toggle(id: string) {
    // Rebuilt from what is still open, so an id that left the list drops out.
    const next = new Set(chosen.map((item) => item.id));
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  /** The whole day on, or off when it already is; stops at the limit. */
  function toggleDay(dayItems: readonly BulkItem[]) {
    const next = new Set(chosen.map((item) => item.id));
    const on = dayItems.every((item) => next.has(item.id));
    for (const item of dayItems) {
      if (on) next.delete(item.id);
      else if (next.size < BULK_RESOLVE_MAX_ITEMS) next.add(item.id);
    }
    setSelected(next);
  }

  function toggleAll() {
    setSelected(
      new Set(
        allSelected
          ? []
          : compatible.slice(0, BULK_RESOLVE_MAX_ITEMS).map((item) => item.id),
      ),
    );
  }

  function backToSelection() {
    setError(null);
    setPhase({ kind: "select" });
  }

  function dismiss() {
    if (phase.kind === "form" && !acting) backToSelection();
    else onDismiss();
  }

  function fail(err: unknown, fallback: string, context: string) {
    if (isNetworkFailure(err)) {
      setError(offlineBannerText(true));
      return;
    }
    if (!(err instanceof ApiClientError)) reportError(context, err);
    setError(userFacingMessage(err, { fallback }));
  }

  async function submit() {
    if (phase.kind !== "form" || busy.current || offline) return;
    const sent = phase.chosen;
    const exceptionIds = sent.map((item) => item.id);
    const noteText = note.trim() || null;
    const fingerprint = JSON.stringify([exceptionIds, outcome, noteText]);
    if (resolveKey.current?.fingerprint !== fingerprint) {
      resolveKey.current = { key: createIdempotencyKey(), fingerprint };
    }
    busy.current = true;
    setActing(true);
    setError(null);
    try {
      const answer = await api.bulkResolveExceptions(
        { relationshipId, exceptionIds, outcome, note: noteText },
        resolveKey.current.key,
      );
      resolveKey.current = null;
      undoKey.current = null;
      setPhase({
        kind: "result",
        chosen: sent,
        results: answer.items,
        bulkId: answer.bulkId,
        outcome,
      });
      setUndoOpen(answer.bulkId != null && answer.resolvedCount > 0);
      setNote("");
      onResolved(answer.items, outcome);
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : null;
      if (code === "RELATIONSHIP_ENDED") {
        onEnded(userFacingMessage(err));
        return;
      }
      // An expired key never replays, so the next try needs a new one.
      if (code === "IDEMPOTENCY_KEY_EXPIRED") resolveKey.current = null;
      fail(err, "Could not resolve these items.", "trainer.bulk-resolve");
    } finally {
      busy.current = false;
      setActing(false);
    }
  }

  async function undo() {
    if (phase.kind !== "result" || !phase.bulkId || busy.current) return;
    const { bulkId, chosen: sent, results } = phase;
    const resolvedItems = sent.filter((item) =>
      results.some((row) => row.id === item.id && row.status === "resolved"),
    );
    const restore = (restored: BulkItem[]) => {
      setUndoOpen(false);
      setSelected(new Set(sent.map((item) => item.id)));
      setPhase({ kind: "select" });
      onRestored(restored);
    };
    undoKey.current ??= createIdempotencyKey();
    busy.current = true;
    setActing(true);
    setError(null);
    try {
      const answer = await api.undoBulkResolveExceptions(bulkId, undoKey.current);
      restore(
        resolvedItems.map((item) => ({
          ...item,
          status:
            answer.items.find((row) => row.id === item.id)?.status ?? item.status,
        })),
      );
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : null;
      if (code === "BULK_ALREADY_UNDONE") {
        restore(resolvedItems);
      } else if (code === "undo_expired") {
        setUndoOpen(false);
        setError("Too late to undo. These items stay resolved.");
      } else if (code === "RELATIONSHIP_ENDED") {
        onEnded(userFacingMessage(err));
      } else {
        fail(err, "Could not undo.", "trainer.bulk-undo");
      }
    } finally {
      busy.current = false;
      setActing(false);
    }
  }

  const errorLine = error ? (
    <Text variant="subhead" tone="crit" accessibilityRole="alert">
      {error}
    </Text>
  ) : offline ? (
    <Text variant="subhead" accessibilityRole="alert">
      {offlineBannerText(true)}
    </Text>
  ) : null;

  if (phase.kind === "form") {
    const total = itemsLabel(phase.chosen.length);
    return (
      <BottomSheet
        visible
        scrollKey={phase.kind}
        title={
          phase.chosen.length > BULK_CONFIRM_ABOVE
            ? `Resolve ${total} for ${first}?`
            : `Resolve ${total}`
        }
        subtitle="The same outcome and note go on every item. You can undo for 5 seconds after."
        onDismiss={dismiss}
        footer={
          <>
            {errorLine}
            <View style={styles.buttons}>
              <Button
                label="Cancel"
                variant="outline"
                disabled={acting}
                onPress={backToSelection}
                style={styles.cancel}
                testID="bulk-cancel"
              />
              <Button
                label={`Resolve ${total}`}
                loading={acting}
                disabled={offline}
                onPress={() => {
                  void submit();
                }}
                style={styles.confirm}
                testID="bulk-confirm"
              />
            </View>
          </>
        }
      >
        <OutcomeChoices value={outcome} firstName={first} onPress={setOutcome} />
        <Field
          label="Note (only you)"
          multiline
          value={note}
          onChangeText={setNote}
          maxLength={2000}
        />
        <Notice
          icon="lock"
          text={`${first} can't log these days late once they're resolved.`}
        />
        <View testID="bulk-chosen">
          <DayFacts items={phase.chosen} />
        </View>
      </BottomSheet>
    );
  }

  if (phase.kind === "result") {
    const { results, chosen: sent } = phase;
    const byId = new Map(results.map((result) => [result.id, result]));
    const resolvedCount = results.filter((row) => row.status === "resolved").length;
    const summary = bulkResultSummary(results, sent);
    const stillOpen = [...compatible, ...single].filter((item) => !byId.has(item.id));
    const next = stillOpen[0] ?? null;
    // What was left comes first: it is the part to read in a long list.
    const isLeft = (item: BulkItem) => byId.get(item.id)?.status === "skipped";
    const listed = [...sent.filter(isLeft), ...sent.filter((item) => !isLeft(item))];
    return (
      <BottomSheet
        visible
        scrollKey={phase.kind}
        title={resolvedCount > 0 ? `${itemsLabel(resolvedCount)} resolved` : "Result"}
        subtitle={
          (resolvedCount > 0 && resolvedOutcomePhrase(phase.outcome, first)) || undefined
        }
        onDismiss={dismiss}
        footer={
          <>
            {errorLine}
            {undoOpen ? (
              <Notice
                icon="check"
                tone="good"
                text="You can undo this for 5 seconds."
                actionLabel="Undo"
                actionDisabled={acting}
                onAction={() => {
                  void undo();
                }}
                testID="bulk-undo-line"
                actionTestID="bulk-undo"
              />
            ) : null}
            <Text variant="caption" testID="bulk-still-open">
              {stillOpenText(stillOpen)}
            </Text>
            <Button
              label={next ? reviewNextLabel(next) : "Close"}
              arrow={next != null}
              disabled={acting}
              onPress={() => (next ? onOpenItem(next.id) : onDismiss())}
              testID="bulk-after"
            />
          </>
        }
      >
        {summary ? (
          <Notice icon="alert" tone="attention" text={summary} testID="bulk-summary" />
        ) : null}
        <View testID="bulk-result-list">
          {summary ? (
            listed.map((item, index) => (
              <BulkRow
                key={item.id}
                item={item}
                subline={bulkRowSubline(item)}
                divider={index > 0}
                result={byId.get(item.id) ?? null}
              />
            ))
          ) : (
            <DayFacts items={sent} done />
          )}
        </View>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible
      scrollKey={phase.kind}
      title="Resolve several"
      subtitle={`Open items · ${first}`}
      onDismiss={dismiss}
      pinned={
        <View style={styles.bar}>
          <Text
            variant="subhead"
            style={styles.count}
            accessibilityLiveRegion="polite"
            testID="bulk-count"
          >
            {`${count} of ${compatible.length} selected`}
            {compatible.length > BULK_RESOLVE_MAX_ITEMS
              ? ` · up to ${BULK_RESOLVE_MAX_ITEMS} at a time`
              : ""}
          </Text>
          <Button
            label={allSelected ? "Clear selection" : "Select all"}
            variant="text"
            size="sm"
            disabled={compatible.length === 0}
            onPress={toggleAll}
            style={styles.all}
            testID="bulk-select-all"
          />
        </View>
      }
      footer={
        <>
          {errorLine}
          <Button
            label={`Resolve ${itemsLabel(count)}…`}
            disabled={count === 0 || offline}
            onPress={() => {
              setError(null);
              setPhase({ kind: "form", chosen });
            }}
            testID="bulk-next"
          />
        </>
      }
    >
      <View testID="bulk-select-list" style={styles.days}>
        {days.map((day) => {
          const allOn = day.items.every((item) => selected.has(item.id));
          return (
            <View key={day.key} testID={`bulk-day-${day.key}`}>
              <View style={styles.dayHead}>
                <Text variant="subhead" style={styles.dayLabel} accessibilityRole="header">
                  {day.label}
                </Text>
                {days.length > 1 && day.items.length > 1 ? (
                  <Button
                    label={allOn ? "Clear day" : "Select day"}
                    accessibilityLabel={`${allOn ? "Clear" : "Select"} ${day.label}`}
                    variant="text"
                    size="sm"
                    disabled={full && !allOn}
                    onPress={() => toggleDay(day.items)}
                    style={styles.dayAll}
                    testID={`bulk-day-all-${day.key}`}
                  />
                ) : null}
              </View>
              <View style={styles.box}>
                {day.items.map((item, index) => {
                  const checked = selected.has(item.id);
                  return (
                    <BulkRow
                      key={item.id}
                      item={item}
                      subline={bulkRowName(item)}
                      spokenDay={day.label}
                      divider={index > 0}
                      checked={checked}
                      disabled={full && !checked}
                      onToggle={() => toggle(item.id)}
                    />
                  );
                })}
              </View>
            </View>
          );
        })}
        {single.length > 0 ? (
          <View testID="bulk-single">
            <View style={styles.dayHead}>
              <Text variant="subhead" style={styles.dayLabel} accessibilityRole="header">
                Resolve one at a time
              </Text>
            </View>
            <View style={styles.box}>
              {single.map((item, index) => (
                <BulkRow
                  key={item.id}
                  item={item}
                  subline={bulkRowSubline(item)}
                  divider={index > 0}
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}

/** What is, or was, resolved: one line per day instead of one per item. */
function DayFacts({ items, done = false }: { items: readonly BulkItem[]; done?: boolean }) {
  const { colors } = useTheme();
  return (
    <FactList
      items={bulkDays(items).map((day) => ({
        title: day.label,
        caption: bulkDayLine(day.items),
        value: done ? <Glyph name="check" size={20} color={colors.done} /> : null,
      }))}
    />
  );
}

/** One item: a checkbox while picking, a result mark and chip afterwards. */
function BulkRow({
  item,
  subline,
  spokenDay,
  divider,
  checked,
  disabled = false,
  result = null,
  onToggle,
}: {
  item: BulkItem;
  subline: string | null;
  /** The day heading above the row, for a screen reader. */
  spokenDay?: string;
  divider: boolean;
  /** Undefined for a row that cannot be picked. */
  checked?: boolean | undefined;
  disabled?: boolean;
  result?: BulkResolveItemResult | null;
  onToggle?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const title = bulkRowTitle(item);
  const pickable = checked !== undefined;
  const content = (
    <>
      {result ? (
        <View style={styles.mark}>
          <Glyph
            name={result.status === "resolved" ? "check" : "close"}
            size={18}
            color={result.status === "resolved" ? colors.done : colors.ink3}
          />
        </View>
      ) : pickable ? (
        <View style={[styles.mark, styles.tick, checked ? styles.tickOn : null]}>
          {checked ? <Glyph name="check" size={16} color={colors.onSolid} /> : null}
        </View>
      ) : null}
      <View style={styles.text}>
        <Text variant="bodyStrong">{title}</Text>
        {subline ? <Text variant="caption">{subline}</Text> : null}
      </View>
      <View>
        {result ? (
          <StatusChip
            label={resultChipLabel(result)}
            tone={result.status === "resolved" ? "positive" : "neutral"}
          />
        ) : (
          <StatusChip kind="severity" value={item.severity} />
        )}
      </View>
    </>
  );
  const rowStyle = [styles.row, divider ? styles.divider : null];
  if (!pickable) {
    return (
      <View style={rowStyle} testID={`bulk-item-${item.id}`}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={`bulk-item-${item.id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={[
        title,
        subline,
        spokenDay,
        labelFor("exception_severity", item.severity),
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={onToggle}
      style={({ pressed }) => [...rowStyle, pressed || disabled ? styles.faded : null]}
    >
      {content}
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  bar: { alignItems: "center", flexDirection: "row", gap: 10 },
  count: { flex: 1 },
  all: { marginRight: -14 },
  buttons: { flexDirection: "row", gap: 9 },
  cancel: { flex: 2, paddingHorizontal: 8 },
  confirm: { flex: 3, paddingHorizontal: 8 },
  days: { gap: 6 },
  dayHead: { alignItems: "center", flexDirection: "row", gap: 10, minHeight: 44 },
  dayLabel: { color: t.colors.ink, flex: 1, fontWeight: "700" },
  // No negative margin: it would let the list scroll sideways.
  dayAll: { paddingRight: 0 },
  box: {
    backgroundColor: t.colors.input,
    borderColor: t.colors.edge,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: t.layout.tileInset,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 52,
    paddingVertical: 9,
  },
  divider: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  faded: { opacity: 0.5 },
  text: { flex: 1, gap: 2, minWidth: 0 },
  mark: { alignItems: "center", height: 26, justifyContent: "center", width: 26 },
  tick: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.ink4,
    borderRadius: 7,
    borderWidth: 1.5,
  },
  tickOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
}));
