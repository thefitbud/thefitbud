import {
  MCP_CAPABILITY_IDS,
  MCP_PRESET_CAPABILITIES,
  type McpCapabilities,
  type McpCapabilityId,
  type McpCapabilityLevel,
  type McpPresetId,
} from "@fitbud/contracts";
import {
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  Eye,
  LayoutGrid,
  Library,
  MessageCircle,
  NotebookPen,
  PencilRuler,
  Send,
  SlidersHorizontal,
  Trophy,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type Ref } from "react";
import { Checkbox, Pill, Seg } from "../../components/ui";
import {
  AREAS,
  LEVEL_LABEL,
  PRESETS,
  describeLevel,
  presetFromCapabilities,
  reachesClients,
} from "./mcpAccess";

const PRESET_ICON: Record<McpPresetId, LucideIcon> = {
  look_only: Eye,
  look_and_notes: NotebookPen,
  coaching_drafts: PencilRuler,
  full_coaching: Trophy,
  custom: SlidersHorizontal,
};

const AREA_ICON: Record<McpCapabilityId, LucideIcon> = {
  clients_activity: Users,
  exceptions_reviews: ClipboardCheck,
  libraries: Library,
  templates: LayoutGrid,
  plans: ClipboardList,
  onboarding: UserPlus,
  client_messaging: MessageCircle,
};

type Props = {
  capabilities: McpCapabilities;
  onChange: (next: McpCapabilities) => void;
  messagingAck: boolean;
  onMessagingAckChange: (on: boolean) => void;
  /** Shown at the tick once the trainer tried to go on without it. */
  ackError?: string | null;
  ackRef?: Ref<HTMLDivElement>;
};

/** A ready-made access level, then the seven areas it sets, each in plain words. */
export function McpAccessEditor({
  capabilities,
  onChange,
  messagingAck,
  onMessagingAckChange,
  ackError,
  ackRef,
}: Props) {
  const name = useId();
  const presetsId = useId();
  const areasId = useId();
  const matching = presetFromCapabilities(capabilities);
  /** Custom can be picked while the areas still match a ready-made level. */
  const [custom, setCustom] = useState(matching === "custom");
  const chosen: McpPresetId = custom ? "custom" : matching;

  function pick(id: McpPresetId) {
    setCustom(id === "custom");
    if (id === "custom") return;
    onChange({ ...MCP_PRESET_CAPABILITIES[id] });
    onMessagingAckChange(false);
  }

  function setArea(id: McpCapabilityId, level: McpCapabilityLevel) {
    const next = { ...capabilities, [id]: level };
    setCustom(presetFromCapabilities(next) === "custom");
    onChange(next);
    if (id === "client_messaging" && level !== "write") onMessagingAckChange(false);
  }

  return (
    <div className="mcp-access">
      <h3 id={presetsId}>What it can do</h3>
      <div className="mcp-presets" role="radiogroup" aria-labelledby={presetsId}>
        {PRESETS.map(({ value, title, detail }) => {
          const Icon = PRESET_ICON[value];
          const on = chosen === value;
          return (
            <label
              key={value}
              className={`mcp-preset${on ? " is-on" : ""}`}
              data-testid={`mcp-preset-${value}`}
            >
              <input type="radio" name={name} checked={on} onChange={() => pick(value)} />
              <span className="mcp-tile">
                <Icon className="ui-i" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="mcp-preset-t">
                <b>{title}</b>
                <span>{detail}</span>
              </span>
              <i aria-hidden />
            </label>
          );
        })}
      </div>

      <h3 id={areasId}>Area by area</h3>
      <ul className="mcp-areas" aria-labelledby={areasId} data-testid="mcp-areas">
        {MCP_CAPABILITY_IDS.map((id) => {
          const { label, levels } = AREAS[id];
          const level = capabilities[id];
          const Icon = AREA_ICON[id];
          return (
            <li
              key={id}
              className={level === "off" ? "mcp-area is-off" : "mcp-area"}
              data-testid={`mcp-area-${id}`}
            >
              <span className="mcp-tile">
                <Icon className="ui-i" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="mcp-area-t">
                <b>{label}</b>
                {reachesClients(id, level) ? (
                  <Pill tone="warn" icon={<Send className="ui-i" aria-hidden />}>
                    Reaches clients
                  </Pill>
                ) : null}
                <p key={level}>{describeLevel(id, level)}</p>
              </div>
              <Seg
                full
                aria-label={`${label} access`}
                options={levels.map(([value]) => ({ value, label: LEVEL_LABEL[value] }))}
                value={level}
                onChange={(value) => setArea(id, value)}
              />
              {id === "client_messaging" && level === "write" ? (
                <div
                  ref={ackRef}
                  className={ackError ? "mcp-ack is-invalid" : "mcp-ack"}
                  data-testid="mcp-messaging-callout"
                >
                  <p>
                    What a client writes, in a question or a meal name, can try to steer the AI. With
                    Write on, a steered AI could send that client a message through FitBud.
                  </p>
                  <Checkbox checked={messagingAck} onChange={onMessagingAckChange}>
                    <span>
                      I understand client text can steer the AI, and sending still reaches the client.
                    </span>
                  </Checkbox>
                  {ackError ? (
                    <p className="mcp-ack-error" role="alert">
                      <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
                      {ackError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
