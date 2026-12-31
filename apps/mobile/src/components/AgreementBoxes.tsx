import { useMemo } from "react";
import { Linking, View } from "react-native";
import { spacing } from "@fitbud/ui-mobile";
import {
  LEGAL_AGREEMENT_DOCUMENTS,
  legalAgreementBoxes,
  type LegalAgreementRole,
} from "@fitbud/core";
import { legalDocByPath, trainerWebUrl, type LegalPath } from "../lib/legalLinks";
import { reportError } from "../lib/reportError";
import { createThemedStyles } from "../providers/ThemeProvider";
import { M2Group, M2Row } from "../trainee/settings/m2";
import { Tick } from "./Tick";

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
      {boxes.map((box) => (
        <Tick
          key={box.key}
          label={box.label}
          checked={ticks[box.key] ?? false}
          onChange={(checked) => onChange({ ...ticks, [box.key]: checked })}
          testID={`agreement-tick-${box.key}`}
        />
      ))}
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  wrap: { gap: spacing.md },
}));
