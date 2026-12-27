import { useMemo } from "react";
import { Linking, Pressable, View } from "react-native";
import { spacing } from "@fitbud/ui-mobile";
import {
  LEGAL_AGREEMENT_DOCUMENTS,
  legalAgreementBoxes,
  type LegalAgreementRole,
} from "@fitbud/core";
import { legalDocByPath, trainerWebUrl, type LegalPath } from "../lib/legalLinks";
import { reportError } from "../lib/reportError";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { M2Group, M2Row } from "../trainee/settings/m2";
import { Glyph } from "./Glyph";
import { Text } from "./Text";

/** A document to read and agree to, from `/me` or from this build's own list. */
export type AgreementItem = {
  document: string;
  version: string;
  title: string;
  path: string;
};

export type AgreementTicks = { terms?: boolean; privacy?: boolean };

/** True when every box these documents need is ticked. */
export function allTicked(
  role: LegalAgreementRole,
  items: readonly AgreementItem[],
  ticks: AgreementTicks,
): boolean {
  return legalAgreementBoxes(role, items).every((box) => ticks[box.key]);
}

/**
 * The text bundled in this build is the version being asked for. An older
 * build opens the public page instead, so nobody agrees to a text they did
 * not see.
 */
function bundledPath(item: AgreementItem): LegalPath | null {
  const bundled = Object.values(LEGAL_AGREEMENT_DOCUMENTS).find((doc) => doc.path === item.path);
  if (bundled?.version !== item.version) return null;
  return legalDocByPath(item.path as LegalPath)?.path ?? null;
}

/**
 * The documents to read and the boxes to tick (docs/tasks/AGREE): the terms in
 * one box, privacy consent in its own. Used on Accept invite and on the
 * agreement screen.
 */
export function AgreementBoxes({
  role,
  items,
  ticks,
  onChange,
  onOpen,
}: {
  role: LegalAgreementRole;
  items: readonly AgreementItem[];
  ticks: AgreementTicks;
  onChange: (next: AgreementTicks) => void;
  /** Opens a bundled document in the app (`useLegalDocument().open`). */
  onOpen: (path: LegalPath) => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const boxes = useMemo(() => legalAgreementBoxes(role, items), [role, items]);
  return (
    <View style={styles.wrap} testID="agreement-boxes">
      <M2Group>
        {items.map((item) => {
          const inApp = bundledPath(item);
          return (
            <M2Row
              key={item.document}
              label={item.title}
              accessibilityLabel={`${item.title}, opens in ${inApp ? "the app" : "your browser"}`}
              onPress={() => {
                if (inApp) {
                  onOpen(inApp);
                  return;
                }
                const url = `${trainerWebUrl().replace(/\/+$/, "")}${item.path}`;
                void Linking.openURL(url).catch((err: unknown) =>
                  reportError("Agreement.openDocument", err),
                );
              }}
              testID={`agreement-doc-${item.document}`}
            />
          );
        })}
      </M2Group>
      {boxes.map((box) => {
        const checked = ticks[box.key] ?? false;
        return (
          <Pressable
            key={box.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            // react-native-web reads aria-checked, not accessibilityState.checked.
            aria-checked={checked}
            accessibilityLabel={box.label}
            onPress={() => onChange({ ...ticks, [box.key]: !checked })}
            style={styles.row}
            testID={`agreement-tick-${box.key}`}
          >
            <View style={[styles.box, checked ? styles.boxOn : null]}>
              {checked ? (
                <Glyph name="check" color={theme.colors.onSolid} size={16} strokeWidth={3} />
              ) : null}
            </View>
            <Text variant="body" style={styles.label}>
              {box.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  wrap: { gap: spacing.md },
  row: { alignItems: "flex-start", flexDirection: "row", gap: 12, minHeight: 44, paddingVertical: 4 },
  box: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.ink4,
    borderRadius: 7,
    borderWidth: 1.5,
    height: 26,
    justifyContent: "center",
    width: 26,
  },
  boxOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
  label: { flex: 1 },
}));
