import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { defaultTextStyle } from "@fitbud/ui-mobile";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { IconTile } from "../../components/IconTile";
import { Mast, SectionTitle } from "../../components/Mast";
import { StateHero } from "../../components/StateHero";
import { SafeArea } from "../../components/SafeArea";

import { Snackbar } from "../../components/Snackbar";
import { Text } from "../../components/Text";
import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  canonicalZoneId,
  deviceTimeZone,
  groupTimeZones,
  searchTimeZones,
  timeZoneLabel,
  zoneOffsetLabel,
  type TimeZoneEntry,
} from "../../lib/timeZones";
import { M2Group } from "./m2";

type Props = {
  /** The saved IANA zone. */
  current: string;
  /**
   * Saves the zone (the existing account update). Resolves true when saved,
   * false when it failed (the caller restores the old zone and shows the error).
   */
  onPick: (zoneId: string) => Promise<boolean> | boolean | void;
  onBack: () => void;
  /** Wait before returning to Account so the "set" toast can be read. */
  returnDelayMs?: number;
};

type ListItem =
  | { kind: "header"; key: string; label: string }
  | { kind: "zone"; key: string; zone: TimeZoneEntry; first: boolean; last: boolean };

/** Flat rows for the virtualised list: a region label, then its zones. */
function listItems(groups: ReturnType<typeof groupTimeZones>): ListItem[] {
  const items: ListItem[] = [];
  for (const group of groups) {
    items.push({ kind: "header", key: `h:${group.region}`, label: group.region });
    group.zones.forEach((zone, index) =>
      items.push({
        kind: "zone",
        key: zone.id,
        zone,
        first: index === 0,
        last: index === group.zones.length - 1,
      }),
    );
  }
  return items;
}

/**
 * TR-20h, one searchable time zone list (Z14-14, D-W14-16, D-W14-21). Search by
 * city, country, abbreviation or IANA id; "Use phone's time zone" on top; the current
 * zone ticked. Picking saves and returns to Account after a short toast.
 *
 * The ~425 rows are a FlatList (own page chrome, because `M2Page` wraps its
 * children in a ScrollView, which would stop a nested list from virtualising).
 */
export function TimeZoneScreen(props: Props) {
  // The scope only reaches its children, so every themed hook lives in the body.
  return (
    <ThemeScope scheme="system">
      <TimeZoneBody {...props} />
    </ThemeScope>
  );
}

function TimeZoneBody({ current, onPick, onBack, returnDelayMs = 1200 }: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(canonicalZoneId(current));
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const mounted = useRef(true);
  // Offsets are read for the moment the screen opens and cached per zone, so a
  // row never builds Intl state twice (DST is right for "now").
  const openedAt = useRef(new Date());
  const offsets = useRef(new Map<string, string>());
  const phoneZone = deviceTimeZone();
  const phoneId = phoneZone ? canonicalZoneId(phoneZone) : null;

  useEffect(
    () => () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function offsetSuffix(zoneId: string): string {
    let label = offsets.current.get(zoneId);
    if (label === undefined) {
      label = zoneOffsetLabel(zoneId, openedAt.current);
      offsets.current.set(zoneId, label);
    }
    return label ? ` · ${label}` : "";
  }

  const results = useMemo(() => searchTimeZones(query), [query]);
  const items = useMemo(() => listItems(groupTimeZones(results)), [results]);
  const searching = query.trim().length > 0;

  async function pick(zoneId: string, city: string) {
    if (saving.current || timer.current) return;
    saving.current = true;
    const previous = selected;
    setSelected(canonicalZoneId(zoneId));
    const saved = (await onPick(zoneId)) !== false;
    saving.current = false;
    if (!mounted.current) return;
    if (!saved) {
      // The caller shows the failure on Account; no success copy here.
      setSelected(previous);
      onBack();
      return;
    }
    setToast(`Time zone set to ${city}${offsetSuffix(zoneId)}`);
    timer.current = setTimeout(onBack, returnDelayMs);
  }

  const phoneLabel = timeZoneLabel(phoneZone);
  const phoneTicked = phoneId !== null && selected === phoneId;

  function renderItem({ item }: { item: ListItem }) {
    if (item.kind === "header") {
      return (
        <SectionTitle title={item.label} style={styles.section} />
      );
    }
    const { zone } = item;
    const ticked = !phoneTicked && selected === zone.id;
    return (
      <View
        style={[
          styles.cell,
          item.first ? styles.cellFirst : null,
          item.last ? styles.cellLast : null,
        ]}
      >
        {item.first ? null : <View style={styles.sep} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${zone.city}, ${zone.name}${offsetSuffix(zone.id)}`}
          accessibilityState={{ selected: ticked }}
          onPress={() => void pick(zone.id, zone.city)}
          style={styles.row}
        >
          <View style={styles.tx}>
            <Text variant="bodyStrong">{zone.city}</Text>
            <Text variant="caption">
              {zone.name}
              {offsetSuffix(zone.id)}
            </Text>
          </View>
          {ticked ? <Glyph name="check" size={20} color={theme.colors.brandInk} /> : null}
        </Pressable>
      </View>
    );
  }

  const header =
    !searching && phoneZone ? (
      <View>
        <M2Group>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Use phone's time zone, ${phoneLabel.city}, ${phoneLabel.name}`}
            accessibilityState={{ selected: phoneTicked }}
            onPress={() => void pick(phoneZone, phoneLabel.city)}
            style={styles.row}
          >
            <IconTile icon="phone" />
            <View style={styles.tx}>
              <Text variant="bodyStrong">Use phone&apos;s time zone</Text>
              <Text variant="caption">
                {phoneLabel.city} · {phoneLabel.name}
              </Text>
            </View>
            {phoneTicked ? (
              <Glyph name="check" size={20} color={theme.colors.brandInk} />
            ) : null}
          </Pressable>
        </M2Group>
        <Text style={styles.footnote}>
          Reminders and your day use this time zone. Your coach sees it too.
        </Text>
      </View>
    ) : null;

  const empty = (
    <StateHero
      icon="search"
      title={`No time zone matches “${query.trim()}”`}
      body="Try the nearest big city or the country, like “India” or “Dubai”."
      style={styles.empty}
    />
  );

  return (
    <>
      <SafeArea style={styles.page} testID="time-zone">
        <Mast title="Time zone" leading={<HeaderBack onPress={onBack} />}>
          <View style={styles.search}>
            <Glyph name="search" size={18} color={theme.colors.ink3} />
            <TextInput
              accessibilityLabel="Search city or time zone"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Search city or time zone"
              placeholderTextColor={theme.colors.ink3}
              selectionColor={theme.colors.brand}
              returnKeyType="search"
              value={query}
              onChangeText={setQuery}
              style={styles.input}
            />
            {searching ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setQuery("")}
                style={styles.clear}
              >
                <Glyph name="close" size={16} color={theme.colors.ink3} />
              </Pressable>
            ) : null}
          </View>
        </Mast>
        <FlatList
          style={styles.list}
          data={items}
          renderItem={renderItem}
          keyExtractor={(item) => item.key}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          extraData={`${selected}|${phoneTicked}`}
          initialNumToRender={14}
          maxToRenderPerBatch={14}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
        />
        {toast ? (
          <View style={styles.toast}>
            <Snackbar message={toast} leadingCheck />
          </View>
        ) : null}
      </SafeArea>
    </>
  );
}

const useStyles = createThemedStyles((t) => ({
  page: { backgroundColor: t.colors.mast, flex: 1 },
  list: { backgroundColor: t.colors.bg, flex: 1 },
  listContent: { paddingBottom: 32, paddingHorizontal: t.layout.gutter, paddingTop: 4 },
  section: { marginTop: t.layout.section },
  cell: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: "hidden",
  },
  cellFirst: {
    borderTopLeftRadius: t.radii.card,
    borderTopRightRadius: t.radii.card,
    borderTopWidth: 1,
  },
  cellLast: {
    borderBottomLeftRadius: t.radii.card,
    borderBottomRightRadius: t.radii.card,
    borderBottomWidth: 1,
  },
  sep: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  search: {
    alignItems: "center",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    marginTop: 12,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  input: {
    ...defaultTextStyle,
    color: t.colors.ink,
    flex: 1,
    fontSize: 16,
    minHeight: 44,
    // The box draws the edge; no second browser outline on web.
    outlineWidth: 0,
  },
  clear: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 36,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 60,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 11,
  },
  tx: { flex: 1, gap: 3 },
  footnote: {
    color: t.colors.ink3,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  empty: { paddingHorizontal: 16, paddingTop: 48 },
  toast: {
    marginTop: 16,
    paddingHorizontal: 16,
  },
}));
