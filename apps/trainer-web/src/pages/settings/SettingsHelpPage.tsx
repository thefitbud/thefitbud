import { CardRow } from "../../components/card/Card";
import { useConfig } from "../../lib/config";
import { LEGAL_NAV } from "../legal/content";
import { SettingsCard, SettingsRow } from "./SettingsLayout";

const APP_VERSION = "0.0.0";
const SCREEN_NAME = "Help";
const SCREEN_ID = "TW-28";

function supportMailto(supportEmail: string): string {
  const subject = encodeURIComponent(
    `FitBud support · Trainer web · ${SCREEN_ID} ${SCREEN_NAME}`,
  );
  const body = encodeURIComponent(
    `\n\n---\nApp: Trainer web\nVersion: ${APP_VERSION}\nRole: trainer\nScreen: ${SCREEN_ID} ${SCREEN_NAME}\nLocal time: ${new Date().toISOString()}`,
  );
  return `mailto:${supportEmail}?subject=${subject}&body=${body}`;
}

export function SettingsHelpPage() {
  const { config } = useConfig();
  const supportEmail = config?.supportEmail ?? "tech@thefitbud.com";
  return (
    <>
      <SettingsCard title="Help" testId="screen-settings-help">
        <SettingsRow
          label="Email support"
          help={`${supportEmail}. We'll get back to you within a day.`}
          inline
        >
          <a className="ui-btn ui-btn-secondary" href={supportMailto(supportEmail)}>
            Email FitBud support
          </a>
        </SettingsRow>
      </SettingsCard>
      <SettingsCard title="Legal" aside="What you and your clients agree to">
        <nav aria-label="Legal">
          <ul className="fc-list">
            {LEGAL_NAV.map((item) => (
              <li key={item.path}>
                <CardRow to={item.path} title={item.label} />
              </li>
            ))}
          </ul>
        </nav>
      </SettingsCard>
    </>
  );
}
