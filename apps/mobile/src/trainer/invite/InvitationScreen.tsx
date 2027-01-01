import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import type { Invitation } from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { ListRow } from "../../components/ListRow";
import { Mast, SectionTitle } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { WhatsAppGlyph } from "../../components/m2/WhatsAppGlyph";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { isNetworkFailure } from "../attention/offline";
import { InfoLine } from "../clientStatus/ClientInfoScreen";
import { SectionLoading } from "../clientStatus/SectionState";
import { StepList } from "../StepList";
import { openContextualWhatsApp } from "../whatsapp";
import { ShareInvite } from "./ShareInvite";
import {
  firstNameOf,
  inviteDay,
  inviteState,
  invitedFormName,
  phoneText,
  reminderMessage,
} from "./inviteModel";
import { layout } from "../../components/pagePadding";

type Ask = "newLink" | "revoke";

/** One invite that is waiting: remind them, send a new link, or take it back. */
export function InvitationScreen({
  invitationId,
  displayName,
  backLabel,
  onBack,
  onOpenClient,
}: {
  invitationId: string;
  displayName: string;
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  onBack: () => void;
  onOpenClient: (relationshipId: string) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [invite, setInvite] = useState<Invitation | null>(null);
  // A link is readable only in the answer that made it.
  const [link, setLink] = useState<string | null>(null);
  const [formName, setFormName] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<Ask>("newLink");
  const [confirming, setConfirming] = useState(false);
  const [acting, setActing] = useState<Ask | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A tapped notification can replace this page while an answer is on its way.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const next = await api.getInvitation(invitationId);
      setInvite(next);
      // Only a name: without it the row stays away.
      invitedFormName(api, next.onboardingFormTemplateVersionId).then(setFormName, (err: unknown) =>
        reportError("invitation.form", err),
      );
    } catch (err) {
      reportError("invitation.load", err);
      setFailed(userFacingMessage(err, { fallback: "Couldn’t load the invite. Try again." }));
    }
  }, [api, invitationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const name = formatPersonName(invite?.recipientDisplayName || displayName);
  const first = firstNameOf(name);
  const state = invite ? inviteState(invite) : null;

  async function act(what: Ask) {
    if (!invite || acting) return;
    setActing(what);
    setError(null);
    try {
      // They may have joined, or the invite may be gone, since this page was read.
      const now = await api.getInvitation(invite.id);
      const usable = inviteState(now) === "waiting" || inviteState(now) === "expired";
      if (!usable) {
        setInvite(now);
      } else if (what === "newLink") {
        const next = await api.reissueInvitation(invite.id);
        setInvite(next);
        setLink(next.inviteUrl);
      } else {
        await api.revokeInvitation(invite.id);
        if (open.current) onBack();
        return;
      }
      setConfirming(false);
    } catch (err) {
      reportError(`invitation.${what}`, err);
      setError(
        isNetworkFailure(err)
          ? "You’re offline. Try again when you’re back."
          : userFacingMessage(err, {
              fallback:
                what === "newLink"
                  ? "Couldn’t create a new link. Try again."
                  : "Couldn’t revoke the invite. Try again.",
            }),
      );
    } finally {
      setActing(null);
    }
  }

  function ask(what: Ask) {
    setError(null);
    setAsking(what);
    setConfirming(true);
  }

  async function remind() {
    if (!invite) return;
    setError(null);
    const opened = await openContextualWhatsApp({
      phoneE164: invite.recipientWhatsappE164,
      draftText: reminderMessage(first),
    });
    if (!opened) setError("Couldn’t open WhatsApp.");
  }

  const back = <HeaderBack onPress={onBack} label={backLabel} />;

  if (invite && (state === "joined" || state === "closed")) {
    const relationshipId = invite.coachingRelationshipId;
    return (
      <Screen
        v3
        title=""
        showHeader={false}
        chrome="app"
        footer={
          state === "joined" && relationshipId ? (
            <Button label={`Open ${first}’s page`} onPress={() => onOpenClient(relationshipId)} />
          ) : (
            <Button label="Done" onPress={onBack} />
          )
        }
      >
        {back}
        <StateHero
          icon={state === "joined" ? "check" : "mail"}
          tone={state === "joined" ? "good" : "brand"}
          title={state === "joined" ? `${first} has joined` : "This invite is closed"}
          body={
            state === "joined"
              ? "Their page shows where the intake is."
              : `It was revoked, or a newer link replaced it. If ${first} still has an invite, it’s in your client list.`
          }
          style={styles.state}
        />
      </Screen>
    );
  }

  const expired = state === "expired";
  return (
    <Screen v3 title="" showHeader={false} chrome="app">
      <Mast
        plain
        title={name}
        subtitle={invite ? `Invited ${inviteDay(invite.createdAt)}` : undefined}
        leading={back}
      >
        {invite ? (
          <View style={styles.chip}>
            <StatusChip
              label={expired ? "Link expired" : "Invite pending"}
              tone={expired ? "attention" : "info"}
            />
          </View>
        ) : null}
      </Mast>
      {failed && !invite ? (
        <StateHero icon="cloudAlert" title="Couldn’t load the invite" body={failed} style={styles.state}>
          <Button
            label="Try again"
            variant="tint"
            onPress={() => void load()}
            style={styles.stateButton}
          />
        </StateHero>
      ) : !invite ? (
        <View style={styles.loading}>
          <SectionLoading label="Invite" lines={3} />
          <SectionLoading label="Details" lines={4} />
        </View>
      ) : (
        <>
          {link ? (
            <>
              <SectionTitle first title={`New link for ${first}`} />
              <ShareInvite
                first={first}
                phoneE164={invite.recipientWhatsappE164}
                inviteUrl={link}
                expiresAt={invite.expiresAt}
              />
            </>
          ) : (
            <Card>
              <Text variant="headline">
                {expired ? "The link has expired" : `Waiting for ${first} to join`}
              </Text>
              <Text variant="body" tone="ink2" style={styles.body}>
                {expired
                  ? `It stopped working ${inviteDay(invite.expiresAt)}. Create a new one to send ${first}.`
                  : `The link works until ${inviteDay(invite.expiresAt)}.`}
              </Text>
              {expired ? (
                <Button
                  testID="invitation-new-link"
                  label="Create a new link"
                  loading={acting === "newLink"}
                  onPress={() => void act("newLink")}
                />
              ) : (
                <Button
                  label="Remind on WhatsApp"
                  variant="tint"
                  icon={<WhatsAppGlyph size={18} />}
                  onPress={() => void remind()}
                />
              )}
              {error && !confirming ? (
                <Text variant="subhead" tone="crit" accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
            </Card>
          )}

          <SectionTitle title="Steps" style={styles.section} />
          <StepList
            steps={[
              { id: "invited", label: "Invited", done: true },
              { id: "joined", label: "Accepted invite", done: false },
              { id: "intake", label: "Intake form", done: false },
              { id: "ready", label: "Ready to coach", done: false },
            ]}
          />

          <SectionTitle title="Details" style={styles.section} />
          <Card flush>
            <InfoLine row={{ label: "Email", value: invite.recipientEmail }} divider={false} />
            <InfoLine
              row={{
                label: "WhatsApp",
                value: invite.recipientWhatsappE164
                  ? phoneText(invite.recipientWhatsappE164)
                  : "Not added",
              }}
              divider
            />
            {formName ? <InfoLine row={{ label: "Intake form", value: formName }} divider /> : null}
          </Card>

          <Card flush style={styles.section}>
            {link || expired ? null : (
              <ListRow
                testID="invitation-new-link"
                icon={(color) => <Glyph name="swap" size={18} color={color} />}
                title="Create a new link"
                subtitle="The current one stops working"
                onPress={() => ask("newLink")}
              />
            )}
            <ListRow
              danger
              divider={!link && !expired}
              testID="invitation-revoke"
              icon={(color) => <Glyph name="close" size={18} color={color} />}
              title="Revoke invite"
              subtitle={`${first} can’t join with it any more`}
              onPress={() => ask("revoke")}
            />
          </Card>
        </>
      )}

      <BottomSheet
        visible={confirming}
        title={asking === "revoke" ? `Revoke ${first}’s invite?` : "Create a new link?"}
        subtitle={
          asking === "revoke"
            ? `The link stops working right away. ${first} can’t join until you invite again.`
            : "The old link will stop working. You get a new one to send."
        }
        onDismiss={() => {
          if (!acting) setConfirming(false);
        }}
        footer={
          <>
            {error ? (
              <Text variant="subhead" tone="crit" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              testID="invitation-confirm"
              label={asking === "revoke" ? "Revoke invite" : "Create new link"}
              variant={asking === "revoke" ? "danger" : "primary"}
              loading={acting !== null}
              onPress={() => void act(asking)}
            />
            <Button
              label="Cancel"
              variant="text"
              disabled={acting !== null}
              onPress={() => setConfirming(false)}
            />
          </>
        }
      >
        {null}
      </BottomSheet>
    </Screen>
  );
}

const useStyles = createThemedStyles(() => ({
  chip: { marginTop: 10 },
  state: { marginTop: 44 },
  stateButton: { marginTop: 16, minWidth: 180 },
  loading: { gap: 14 },
  body: { marginBottom: 14, marginTop: 5 },
  error: { marginTop: 10 },
  section: { marginTop: layout.section },
}));
