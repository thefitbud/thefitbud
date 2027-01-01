import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import type { Measurement } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, labelFor } from "@fitbud/core";
import { useAuth } from "../../../auth/AuthProvider";
import { Button } from "../../../components/Button";
import { Field, inputSelectionProps } from "../../../components/Field";
import { Glyph } from "../../../components/Glyph";
import { IconButton } from "../../../components/IconTile";
import { ListSkeleton } from "../../../components/ListSkeleton";
import { SectionTitle } from "../../../components/Mast";
import { Screen } from "../../../components/Screen";
import { Text } from "../../../components/Text";
import { localDateInTimezone } from "../../../lib/dates";
import { reportError } from "../../../lib/reportError";
import { createThemedStyles, useTheme } from "../../../providers/ThemeProvider";
import { dateStrip, performedAtFor } from "../model";
import { useDiscardGuard } from "../useDiscardGuard";
import {
  DateStrip,
  EndedView,
  ErrorBox,
  LogHeader,
  LogScope,
  MessageCard,
  Pill,
  ReloadButton,
  SaveButton,
  useLogSave,
} from "../meal/LogShell";
import {
  TYPES,
  authorshipLabel,
  buildCreateBody,
  buildEditBody,
  draftFor,
  fixedUnit,
  isComplete,
  lastOfType,
  measurementsOn,
  newDraft,
  patchCoachMeasurement,
  stepFor,
  steppedValue,
  type MeasurementDraft,
} from "./model";
import { TileClip } from "../../../components/TilePart";

type Props = {
  relationshipId: string;
  displayName: string;
  ended: boolean;
  clientZone: string;
  onBack: () => void;
  onSaved: (message: string) => void;
};

export function ClientLogMeasurementScreen(props: Props) {
  return (
    <LogScope>
      <MeasurementLog {...props} />
    </LogScope>
  );
}

function MeasurementLog({ relationshipId, displayName, ended, clientZone, onBack, onSaved }: Props) {
  const { api } = useAuth();
  const theme = useTheme();
  const styles = useStyles();
  const name = formatPersonName(displayName);
  const first = name.split(" ")[0] || name;
  const today = localDateInTimezone(clientZone);
  const strip = useMemo(() => dateStrip(today), [today]);
  const [date, setDate] = useState(today);
  const [items, setItems] = useState<Measurement[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  /** null = a new measurement; otherwise the one being edited. */
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MeasurementDraft>(newDraft());
  const { save, setSave, newEntry, run } = useLogSave("client-log.measurement");

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const out: Measurement[] = [];
      let cursor: string | undefined;
      // The 7-day window is a handful of rows; a few pages cover any client.
      for (let i = 0; i < 5; i += 1) {
        const page = await api.listMeasurements(relationshipId, { cursor, limit: 100 });
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      setItems(out);
    } catch (err) {
      reportError("client-log.measurements", err);
      setLoadFailed(true);
    }
  }, [api, relationshipId]);

  useEffect(() => {
    if (!ended) void load();
  }, [ended, load]);

  const onDate = useMemo(() => measurementsOn(items ?? [], date, clientZone), [items, date, clientZone]);
  const editing = editId ? (onDate.find((m) => m.id === editId) ?? null) : null;

  function pick(id: string | null) {
    setEditId(id);
    const m = id ? onDate.find((x) => x.id === id) : null;
    setDraft(m ? draftFor(m) : newDraft());
    newEntry();
  }

  function change(next: MeasurementDraft) {
    setDraft(next);
    if (save.state === "failed" && !save.stale) setSave({ state: "idle" });
  }

  const editBody = editing ? buildEditBody(draft, editing) : null;
  const canSave =
    save.state !== "saving" &&
    isComplete(draft) &&
    (editing ? editBody != null : true) &&
    !(save.state === "failed" && save.stale);

  async function doSave() {
    if (!canSave) return;
    await run(async (key) => {
      if (editing) {
        await patchCoachMeasurement(api, editing.id, editBody!);
        return "Edited by you";
      }
      await api.createMeasurement(
        relationshipId,
        buildCreateBody(draft, performedAtFor(date, today, clientZone, new Date())),
        key,
      );
      return "Logged by you";
    }, onSaved);
  }

  const dirty =
    save.state !== "saving" &&
    JSON.stringify(draft) !== JSON.stringify(editing ? draftFor(editing) : newDraft());
  const { requestBack, dialog } = useDiscardGuard(dirty, onBack);
  const header = <LogHeader title="Log measurement" name={name} ended={ended} onBack={requestBack} />;
  if (ended) {
    return (
      <Screen v3 title="" showHeader={false} chrome="app">
        <EndedView header={header} first={first} noun="measurements" onBack={onBack} />
      </Screen>
    );
  }

  const fixed = fixedUnit(draft.type);
  const last = lastOfType(items ?? [], draft.type, editId);
  const step = stepFor(draft.type);
  const stepped = (direction: 1 | -1) => steppedValue(draft, last, direction);
  const footer = (
    <SaveButton save={save} canSave={canSave} idleLabel={editing ? "Save changes" : "Save measurement"} onPress={() => void doSave()} />
  );

  return (
    <Screen v3 title="" showHeader={false} chrome="app" footer={footer}>
      {header}
      {dialog}
      {save.state === "failed" ? <ErrorBox message={save.message} /> : null}
      <DateStrip
        strip={strip}
        date={date}
        zone={clientZone}
        noun="measurements"
        onPick={(d) => {
          setDate(d);
          setEditId(null);
          setDraft(newDraft());
          newEntry();
        }}
      />
      {loadFailed ? (
        <View style={styles.gap}>
          <MessageCard title="Couldn’t load the measurements">
            <Button label="Try again" variant="tint" onPress={() => void load()} />
          </MessageCard>
        </View>
      ) : null}
      {items == null && !loadFailed ? (
        <View style={styles.gap}>
          <ListSkeleton label="Loading the measurements" rows={1} />
        </View>
      ) : null}
      {onDate.length > 0 ? (
        <>
          <SectionTitle title={`Logged on ${formatCivilDate(date)}`} style={styles.section} />
          <View style={styles.list}>
            <TileClip>
              {onDate.map((m, index) => {
                const on = m.id === editId;
                const who = authorshipLabel(m);
                return (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${labelFor("measurement_type", m.type)} ${m.value} ${m.unit}`}
                    onPress={() => pick(on ? null : m.id)}
                    style={[styles.row, index > 0 ? styles.rule : null, on ? styles.rowOn : null]}
                  >
                    <View style={styles.flex}>
                      <Text variant="bodyStrong">{labelFor("measurement_type", m.type)}</Text>
                      <Text variant="caption">
                        {m.value} {m.unit}
                        {who ? ` · ${who}` : ""}
                      </Text>
                    </View>
                    <Text variant="caption" tone="brandInk">
                      {on ? "Editing" : "Edit"}
                    </Text>
                    <Glyph name={on ? "check" : "edit"} size={18} color={theme.colors.brandInk} />
                  </Pressable>
                );
              })}
            </TileClip>
          </View>
        </>
      ) : null}
      <SectionTitle title={editing ? "Change value" : "Measurement"} style={styles.section} />
      {!editing ? (
        <View style={styles.pills}>
          {TYPES.map((t) => (
            <Pill
              key={t}
              label={labelFor("measurement_type", t)}
              selected={draft.type === t}
              onPress={() => change({ ...draft, type: t })}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.valueCard}>
        <Text variant="caption" style={styles.center}>
          {editing ? `${labelFor("measurement_type", draft.type)} · ` : ""}
          Value{fixed ? ` (${fixed})` : ""}
        </Text>
        <View style={styles.valueRow}>
          <IconButton
            icon="minus"
            tone="brand"
            accessibilityLabel={`Minus ${step}`}
            disabled={stepped(-1) == null}
            onPress={() => change({ ...draft, value: stepped(-1)! })}
          />
          <TextInput
            accessibilityLabel="Value"
            value={draft.value}
            onChangeText={(value) => change({ ...draft, value })}
            keyboardType="decimal-pad"
            keyboardAppearance={theme.scheme}
            placeholder="0"
            placeholderTextColor={theme.colors.ink4}
            {...inputSelectionProps(theme.colors)}
            style={styles.valueInput}
          />
          <IconButton
            icon="plus"
            tone="brand"
            accessibilityLabel={`Plus ${step}`}
            disabled={stepped(1) == null}
            onPress={() => change({ ...draft, value: stepped(1)! })}
          />
        </View>
        {last ? (
          <Text variant="subhead" tone="ink3" style={styles.center}>
            Last: {last.value} {last.unit} on{" "}
            {formatCivilDate(localDateInTimezone(clientZone, new Date(last.observedAt)))}
          </Text>
        ) : null}
      </View>
      {fixed == null ? (
        <View style={styles.gap}>
          <Field
            label="Unit"
            value={draft.unit}
            onChangeText={(unit) => change({ ...draft, unit })}
            maxLength={32}
          />
        </View>
      ) : null}
      {save.state === "failed" && save.stale ? (
        <ReloadButton
          onPress={() => {
            setSave({ state: "idle" });
            setEditId(null);
            setDraft(newDraft());
            void load();
          }}
        />
      ) : null}
    </Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  gap: { marginTop: 14 },
  section: { marginTop: t.layout.section },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  list: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
  },
  row: { alignItems: "center", flexDirection: "row", gap: 8, minHeight: 64, paddingHorizontal: t.layout.tileInset, paddingVertical: 10 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  rowOn: { backgroundColor: t.colors.brandTint },
  valueCard: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: 6,
    padding: t.spacing.lg,
  },
  valueRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  valueInput: {
    color: t.colors.ink,
    flex: 1,
    fontSize: 40,
    fontWeight: "700",
    minHeight: 64,
    minWidth: 0,
    paddingVertical: 4,
    textAlign: "center",
  },
}));
