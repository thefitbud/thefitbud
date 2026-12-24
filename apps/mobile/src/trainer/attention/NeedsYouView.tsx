/**
 * Needs you v3 chrome (TM-01*): summary grid, section headers, and cards.
 * Follows system light/dark via ThemeScope on `<Screen v3>` (D-W12-12).
 */
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import {
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ClipboardCheck,
  Eye,
  HeartPulse,
  MessageCircleQuestionMark,
  TriangleAlert,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import type { ColorTokens } from "@fitbud/ui-mobile";
import { fontFamilyBold, fontFamilySemiBold } from "@fitbud/ui-mobile";
import { Glyph, type GlyphName } from "../../components/Glyph";
import { IconButton } from "../../components/IconTile";
import { Mast } from "../../components/Mast";
import { Text } from "../../components/Text";
import { SwipeActionRow } from "../../components/SwipeActionRow";
import { ClientAvatar, ClientNameLink } from "../ClientAvatar";
import {
  createThemedStyles,
  useTheme,
} from "../../providers/ThemeProvider";
import type {
  NeedsYouCardModel,
  NeedsYouChipKind,
  NeedsYouPill,
  NeedsYouSection,
  NeedsYouSectionId,
  NeedsYouTile,
  NeedsYouTileId,
} from "./needsYouModel";

const TILE_ICON: Record<NeedsYouTileId, GlyphName> = {
  missed: "alert",
  asked: "message",
  checkins: "calendar",
  off: "meal",
};

function chipSpec(
  c: ColorTokens,
): Record<NeedsYouChipKind, { Icon: LucideIcon; bg: string; fg: string }> {
  return {
    critical: {
      Icon: CircleAlert,
      bg: c.critTint,
      fg: c.crit,
    },
    attention: {
      Icon: TriangleAlert,
      bg: c.warnTint,
      fg: c.warn,
    },
    pain: {
      Icon: HeartPulse,
      bg: c.critTint,
      fg: c.crit,
    },
    ask: {
      Icon: MessageCircleQuestionMark,
      bg: c.brandTint,
      fg: c.brandInk,
    },
    checkin: {
      Icon: ClipboardCheck,
      bg: c.infoTint,
      fg: c.info,
    },
    off: {
      Icon: UtensilsCrossed,
      bg: c.warnTint,
      fg: c.warn,
    },
    reviewed: {
      Icon: Eye,
      bg: c.fill,
      fg: c.ink2,
    },
  };
}

/** "Morning, Rahul" by the trainer's own clock. */
export function homeGreeting(name: string | null, hour: number): string {
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  return name ? `${part}, ${name}` : `Good ${part.toLowerCase()}`;
}

export function NeedsYouHeader({
  title,
  eyebrow,
  onSearch,
}: {
  title: string;
  eyebrow: string;
  onSearch?: () => void;
}) {
  return (
    <Mast
      plain
      title={title}
      subtitle={eyebrow}
      actions={
        onSearch ? (
          <IconButton
            icon="search"
            tone="card"
            accessibilityLabel="Search clients"
            onPress={onSearch}
          />
        ) : undefined
      }
    />
  );
}

export function NeedsYouSummaryGrid({
  tiles,
  loading,
  onJump,
}: {
  tiles: NeedsYouTile[];
  loading?: boolean;
  /** Tap a tile: scroll to that section (D-W14-25). Zero tiles are not pressable. */
  onJump?: (id: NeedsYouTileId) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (loading) {
    return (
      <View style={styles.grid} accessibilityLabel="Loading summary">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.tile, styles.skelTile]}>
            <View style={[styles.skelBlock, { width: 34, height: 22 }]} />
            <View style={[styles.skelBlock, { width: "60%", height: 12 }]} />
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => {
        const zero = tile.count === 0;
        const content = (
          <>
            <View style={styles.tileLine}>
              <Text variant="title" tone={zero ? "ink3" : "ink"} style={styles.tileCount}>
                {tile.count}
              </Text>
              <Glyph
                name={TILE_ICON[tile.id]}
                size={18}
                color={zero ? colors.ink3 : colors.brandInk}
              />
            </View>
            <Text style={styles.tileLabel} tone={zero ? "ink3" : "ink2"}>
              {tile.label}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {tile.sub}
            </Text>
          </>
        );
        if (zero || !onJump) {
          return (
            <View
              key={tile.id}
              testID={`needs-you-tile-${tile.id}`}
              style={[styles.tile, zero ? styles.tileZero : null]}
              accessibilityRole="summary"
              accessibilityLabel={`${tile.count} ${tile.label}, ${tile.sub}`}
            >
              {content}
            </View>
          );
        }
        return (
          <Pressable
            key={tile.id}
            testID={`needs-you-tile-${tile.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Jump to ${tile.label}, ${tile.count}`}
            onPress={() => onJump(tile.id)}
            style={({ pressed }) => [styles.tile, pressed ? styles.pressed : null]}
          >
            {content}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The compact pill row that sticks under the title once the tiles scroll away
 * (TM-01a4). The pill of the section in view is highlighted; a pill with 0 is
 * muted and not pressable.
 */
export function NeedsYouPillRow({
  pills,
  activeId,
  onJump,
  onLayoutHeight,
}: {
  pills: NeedsYouPill[];
  activeId: NeedsYouSectionId | null;
  onJump: (id: NeedsYouSectionId) => void;
  onLayoutHeight?: (height: number) => void;
}) {
  const styles = useStyles();
  return (
    <View
      testID="needs-you-pill-bar"
      style={styles.pillBar}
      onLayout={(e) => onLayoutHeight?.(e.nativeEvent.layout.height)}
    >
      <Text variant="headline" style={styles.pillTitle} accessibilityRole="header">
        Needs you
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillScroll}
      >
        {pills.map((pill) => {
          const zero = pill.count === 0;
          const active = pill.id === activeId && !zero;
          return (
            <Pressable
              key={pill.id}
              testID={`needs-you-pill-${pill.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Jump to ${pill.label}, ${pill.count}`}
              accessibilityState={{ selected: active, disabled: zero }}
              disabled={zero}
              onPress={() => onJump(pill.id)}
              style={[
                styles.pill,
                active ? styles.pillActive : null,
                zero ? styles.pillZero : null,
              ]}
            >
              <Text style={[styles.pillText, active ? styles.pillTextActive : null]}>
                {pill.label} {pill.count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** A section header that collapses and expands its rows (TM-01a5). */
export function NeedsYouSectionHeader({
  section,
  collapsed,
  onToggle,
}: {
  section: NeedsYouSection;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const Chevron = collapsed ? ChevronDown : ChevronUp;
  return (
    <Pressable
      testID={`needs-you-section-${section.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${section.title}, ${section.count}`}
      accessibilityHint={collapsed ? "Shows the rows" : "Hides the rows"}
      accessibilityState={{ expanded: !collapsed }}
      aria-expanded={!collapsed}
      onPress={onToggle}
      style={styles.sectionHead}
    >
      <Text style={styles.sectionTitle}>{section.title}</Text>
      <Text style={styles.sectionCount}>{section.count}</Text>
      <View style={styles.sectionSpacer} />
      {collapsed ? <Text style={styles.sectionShow}>Show</Text> : null}
      <Chevron color={theme.colors.ink3} size={18} strokeWidth={2} />
    </Pressable>
  );
}

/** "See all 5 missed ›": opens the section as its own list. */
export function NeedsYouSeeAllRow({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      testID="needs-you-see-all"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.seeAll}
    >
      <Text style={styles.seeAllText}>{label}</Text>
    </Pressable>
  );
}

/** Width of the trailing slot on every row (spec: one fixed slot). */
export const ROW_ACTION_SLOT = 84;

/**
 * Swipe wrapper for rows that can be noted: the same row, inside the shared
 * swipe action. The card's own margin sits outside it so the row looks
 * identical with or without the swipe.
 */
export function NeedsYouRowShell({
  card,
  offline,
  swipeable,
  onMarkReviewed,
  first = true,
  last = true,
  children,
}: {
  card: NeedsYouCardModel;
  offline: boolean;
  swipeable: boolean;
  onMarkReviewed: (card: NeedsYouCardModel) => void;
  /** Place in its section's card: the ends carry the corners. */
  first?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  const styles = useStyles();
  const shell = [
    styles.rowShell,
    first ? styles.rowFirst : styles.rowDivided,
    last ? styles.rowLast : null,
  ];
  if (!swipeable) return <View style={shell}>{children}</View>;
  return (
    <View style={shell}>
      <SwipeActionRow
        onMarkReviewed={() => {
          if (!offline) onMarkReviewed(card);
        }}
      >
        {children}
      </SwipeActionRow>
    </View>
  );
}

/**
 * The one row template for every section (D-W14-25): avatar top-aligned, text
 * column at a fixed start, age right-aligned on the name line, chip on its own
 * line, trailing control in a fixed 84 pt slot (button or chevron, centred).
 * Avatar and name open the client's profile (D-W14-27).
 */
export function NeedsYouRow({
  card,
  offline,
  dim,
  onAction,
  onOpenProfile,
}: {
  card: NeedsYouCardModel;
  offline: boolean;
  dim?: boolean;
  onAction: () => void;
  onOpenProfile?: (relationshipId: string) => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const chip = card.chip ? chipSpec(theme.colors)[card.chip.kind] : null;
  const openProfile = onOpenProfile
    ? () => onOpenProfile(card.relationshipId)
    : undefined;
  return (
    <View style={styles.card} testID="needs-you-row">
      <View style={styles.avatarSlot} testID="needs-you-avatar-slot">
        <ClientAvatar
          name={card.name}
          size={38}
          onPress={openProfile}
        />
      </View>
      <View style={styles.cardBody} testID="needs-you-text">
        <View style={styles.cardTop}>
          <View style={styles.nameWrap}>
            <ClientNameLink
              name={card.name}
              onPress={openProfile}
              style={styles.name}
            >
              {card.name}
            </ClientNameLink>
          </View>
          <Text style={styles.age}>{card.age}</Text>
        </View>
        <Text style={[styles.issue, dim ? styles.dimText : null]}>{card.issue}</Text>
        {card.chip && chip ? (
          <View style={[styles.chip, { backgroundColor: chip.bg }]}>
            <chip.Icon color={chip.fg} size={13} strokeWidth={2} />
            <Text style={[styles.chipText, { color: chip.fg }]}>
              {card.chip.label}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.actionSlot} testID="needs-you-slot">
        {card.action ? (
          <Pressable
            testID="needs-you-action"
            accessibilityRole="button"
            accessibilityLabel={`${card.action} ${card.name}`}
            disabled={offline}
            onPress={onAction}
            style={[styles.action, offline ? styles.disabled : null]}
          >
            <Text style={styles.actionText}>{card.action}</Text>
          </Pressable>
        ) : (
          <Pressable
            testID="needs-you-action"
            accessibilityRole="button"
            accessibilityLabel={`Open ${card.name}`}
            disabled={offline}
            onPress={onAction}
            style={[styles.chevronBtn, offline ? styles.disabled : null]}
          >
            <Glyph name="next" color={theme.colors.ink} size={18} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** TM-01e skeleton list under the grid. */
export function NeedsYouListSkeleton() {
  const styles = useStyles();
  return (
    <View style={styles.sections} accessibilityLabel="Loading">
      <View
        style={[styles.skelBlock, { width: "40%", height: 16, marginBottom: 10 }]}
      />
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.skelCard}>
          <View
            style={[styles.skelBlock, { width: 38, height: 38, borderRadius: 19 }]}
          />
          <View style={styles.tileBody}>
            <View style={[styles.skelBlock, { width: "55%", height: 14 }]} />
            <View style={[styles.skelBlock, { width: "85%", height: 12 }]} />
            <View style={[styles.skelBlock, { width: "30%", height: 18 }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  tile: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexGrow: 1,
    gap: 2,
    paddingHorizontal: 13,
    paddingVertical: 11,
    width: "46%",
  },
  tileZero: { opacity: 0.7 },
  pressed: { opacity: 0.7 },
  tileBody: { flex: 1, gap: 6, minWidth: 0 },
  tileLine: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tileCount: { fontVariant: ["tabular-nums"] },
  tileLabel: { fontFamily: fontFamilySemiBold, fontSize: 13, lineHeight: 18 },
  sections: { gap: 0, marginTop: 14 },
  sectionHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginHorizontal: 2,
    minHeight: 44,
    paddingTop: 8,
  },
  sectionTitle: {
    color: t.colors.ink2,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  sectionCount: { color: t.colors.ink3, fontSize: 13 },
  sectionSpacer: { flex: 1 },
  sectionShow: {
    color: t.colors.brandInk,
    fontFamily: fontFamilySemiBold,
    fontSize: 12,
  },
  rowShell: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: "hidden",
  },
  rowFirst: {
    borderTopLeftRadius: t.radii.card,
    borderTopRightRadius: t.radii.card,
    borderTopWidth: 1,
  },
  rowDivided: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  rowLast: {
    borderBottomLeftRadius: t.radii.card,
    borderBottomRightRadius: t.radii.card,
    borderBottomWidth: 1,
    marginBottom: 6,
  },
  seeAll: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderBottomLeftRadius: t.radii.card,
    borderBottomRightRadius: t.radii.card,
    borderColor: t.colors.edge,
    borderTopColor: t.colors.line,
    borderWidth: 1,
    justifyContent: "center",
    marginBottom: 6,
    minHeight: 46,
  },
  seeAllText: {
    color: t.colors.brandInk,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  card: {
    alignItems: "flex-start",
    backgroundColor: t.colors.card,
    flexDirection: "row",
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  avatarSlot: { width: 38 },
  cardBody: { flex: 1, minWidth: 0 },
  cardTop: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  nameWrap: { flex: 1, minWidth: 0 },
  name: {
    color: t.colors.ink,
    fontFamily: fontFamilyBold,
    fontSize: 14,
    lineHeight: 19,
  },
  age: { color: t.colors.ink3, fontSize: 12, lineHeight: 17 },
  issue: {
    color: t.colors.ink2,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
  },
  dimText: { color: t.colors.ink3 },
  chip: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: t.radii.tag,
    flexDirection: "row",
    gap: 4,
    marginTop: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipText: { fontFamily: fontFamilySemiBold, fontSize: 11.5, lineHeight: 15 },
  actionSlot: {
    alignItems: "center",
    alignSelf: "center",
    justifyContent: "center",
    width: ROW_ACTION_SLOT,
  },
  action: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    justifyContent: "center",
    minHeight: 44,
    width: "100%",
  },
  actionText: {
    color: t.colors.brandInk,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  chevronBtn: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  disabled: { opacity: 0.45 },
  pillBar: {
    backgroundColor: t.colors.mast,
    borderBottomColor: t.colors.line,
    borderBottomWidth: 1,
    paddingBottom: 8,
    paddingTop: 8,
  },
  pillTitle: { marginBottom: 6, marginHorizontal: 19 },
  pillScroll: { gap: 6, paddingHorizontal: 15 },
  pill: {
    alignItems: "center",
    borderRadius: t.radii.button,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 13,
  },
  pillActive: { backgroundColor: t.colors.brandTint },
  pillZero: { opacity: 0.45 },
  pillText: {
    color: t.colors.ink2,
    fontFamily: fontFamilySemiBold,
    fontSize: 13,
  },
  pillTextActive: { color: t.colors.brandInk },
  skelTile: { gap: 10, minHeight: 78 },
  skelCard: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: 11,
    marginBottom: 8,
    padding: 13,
  },
  skelBlock: {
    backgroundColor: t.colors.skel1,
    borderRadius: 8,
  },
}));
