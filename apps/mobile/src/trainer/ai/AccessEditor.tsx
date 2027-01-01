import { useState } from "react";
import { View } from "react-native";
import {
  MCP_CAPABILITY_IDS,
  MCP_PRESET_CAPABILITIES,
  type McpCapabilities,
  type McpCapabilityId,
  type McpPresetId,
} from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { Card } from "../../components/Card";
import { ChoiceRow } from "../../components/ChoiceRow";
import { ListRow } from "../../components/ListRow";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { Tick } from "../../components/Tick";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { AREAS, LEVEL_LABEL, PRESETS, presetOf } from "./aiAccess";

/**
 * What an AI app may do: a ready-made level, then each area on its own row.
 * An area opens a sheet that says what every level lets the app do.
 */
export function AccessEditor({
  access,
  onChange,
  messagingAck,
  onMessagingAck,
}: {
  access: McpCapabilities;
  onChange: (next: McpCapabilities) => void;
  /** The coach has read what sending to clients can lead to; null when it is already allowed. */
  messagingAck: boolean | null;
  onMessagingAck: (next: boolean) => void;
}) {
  const styles = useStyles();
  // "Custom" can be picked before anything differs from a ready-made level.
  const [picked, setPicked] = useState<McpPresetId>(() => presetOf(access));
  const [area, setArea] = useState<McpCapabilityId | null>(null);
  // The sheet keeps its words while it slides away.
  const [shown, setShown] = useState<McpCapabilityId>("clients_activity");

  function apply(next: McpCapabilities) {
    if (next.client_messaging !== "write") onMessagingAck(false);
    onChange(next);
  }

  return (
    <View>
      <SectionTitle title="What it can do" style={styles.section} />
      <Card style={styles.card}>
        <View accessibilityRole="radiogroup" accessibilityLabel="What it can do">
          {PRESETS.map((preset, index) => (
            <ChoiceRow
              key={preset.id}
              testID={`ai-preset-${preset.id}`}
              divider={index > 0}
              label={preset.label}
              detail={preset.detail}
              selected={picked === preset.id}
              onPress={() => {
                setPicked(preset.id);
                if (preset.id !== "custom") apply({ ...MCP_PRESET_CAPABILITIES[preset.id] });
              }}
            />
          ))}
        </View>
      </Card>

      <SectionTitle title="Area by area" style={styles.section} />
      <Card flush>
        {MCP_CAPABILITY_IDS.map((id, index) => (
          <ListRow
            key={id}
            testID={`ai-area-${id}`}
            divider={index > 0}
            title={AREAS[id].label}
            value={LEVEL_LABEL[access[id]]}
            onPress={() => {
              setShown(id);
              setArea(id);
            }}
          />
        ))}
      </Card>

      {access.client_messaging === "write" ? (
        <Card style={styles.callout} testID="ai-messaging-callout">
          <Text variant="body">
            Client questions and meal names can try to steer the AI. If you allow send, a steered
            model can reach your client through FitBud.
          </Text>
          {messagingAck === null ? null : (
            <Tick
              testID="ai-messaging-ack"
              label="I understand client text can steer the AI, and sending still reaches the client."
              checked={messagingAck}
              onChange={onMessagingAck}
            />
          )}
        </Card>
      ) : null}

      <BottomSheet
        visible={area !== null}
        title={AREAS[shown].label}
        onDismiss={() => setArea(null)}
      >
        <View accessibilityRole="radiogroup" accessibilityLabel={`${AREAS[shown].label} access`}>
          {AREAS[shown].levels.map(({ level, detail }, index) => (
            <ChoiceRow
              key={level}
              testID={`ai-level-${level}`}
              divider={index > 0}
              label={LEVEL_LABEL[level]}
              detail={detail}
              selected={access[shown] === level}
              onPress={() => {
                const next = { ...access, [shown]: level };
                setPicked(presetOf(next));
                apply(next);
                setArea(null);
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  section: { marginTop: t.layout.section },
  card: { paddingVertical: 4 },
  callout: { backgroundColor: t.colors.warnTint, borderColor: "transparent", gap: 12, marginTop: 12 },
}));
