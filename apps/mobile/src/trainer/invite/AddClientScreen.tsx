import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  CreateInvitationResponse,
  OnboardingFormTemplateSummary,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ChoiceRow } from "../../components/ChoiceRow";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { ListRow } from "../../components/ListRow";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { useBackRef, type BackRef } from "../../lib/useBackRef";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { isNetworkFailure } from "../attention/offline";
import { SectionLoading } from "../clientStatus/SectionState";
import { useDiscardGuard } from "../clientlog/useDiscardGuard";
import { StepList } from "../StepList";
import { IntakeQuestionsSheet } from "./IntakeQuestionsSheet";
import { ShareInvite } from "./ShareInvite";
import {
  FITBUD_INTAKE,
  NAME_MAX,
  firstNameOf,
  intakeFormName,
  inviteErrors,
  inviteRequest,
  loadIntakeForms,
  type InviteFieldErrors,
  type InviteForm,
} from "./inviteModel";
import { layout } from "../../components/pagePadding";

const EMPTY: InviteForm = { name: "", email: "", phone: "", templateId: null };

type Problem = { text: string; action?: { label: string; run: () => void } };

/** Add client: who they are and which intake they fill, then a link to send them. */
export function AddClientScreen({
  backLabel,
  backRef,
  active = true,
  onBack,
  onOpenInvitation,
  onOpenClient,
}: {
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  /** Filled with this screen's own way back, for VoiceOver's scrub gesture. */
  backRef?: BackRef | undefined;
  /** False while another screen lies on top. */
  active?: boolean;
  onBack: () => void;
  onOpenInvitation: (invitationId: string, displayName: string) => void;
  onOpenClient: (relationshipId: string) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [form, setForm] = useState<InviteForm>(EMPTY);
  const [errors, setErrors] = useState<InviteFieldErrors>({});
  const [forms, setForms] = useState<OnboardingFormTemplateSummary[] | "failed" | null>(null);
  const [picking, setPicking] = useState(false);
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [made, setMade] = useState<CreateInvitationResponse | null>(null);
  // One key per set of answers: a retry after a lost answer makes one invite.
  const sent = useRef<{ body: string; key: string } | null>(null);

  const loadForms = useCallback(async () => {
    setForms(null);
    try {
      const items = await loadIntakeForms(api);
      setForms(items);
      setForm((current) => ({
        ...current,
        templateId: current.templateId ?? items[0]?.id ?? null,
      }));
    } catch (err) {
      reportError("add-client.forms", err);
      setForms("failed");
    }
  }, [api]);

  useEffect(() => {
    void loadForms();
  }, [loadForms]);

  const typed = Boolean(form.name.trim() || form.email.trim() || form.phone.trim());
  const { requestBack, dialog } = useDiscardGuard(
    typed && !made,
    onBack,
    // An invite on its way is not undone by leaving: wait for the answer.
    () => sending,
    {
      title: "Leave without inviting?",
      body: "What you entered won’t be saved.",
      keepLabel: "Keep editing",
      discardLabel: "Leave",
    },
    active,
  );
  useBackRef(backRef, requestBack, active);

  const first = firstNameOf(form.name);

  function change(patch: Partial<InviteForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setProblem(null);
    const cleared = Object.fromEntries(Object.keys(patch).map((key) => [key, undefined]));
    setErrors((current) => ({ ...current, ...cleared }));
  }

  async function create() {
    if (sending) return;
    const found = inviteErrors(form);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length > 0) return;
    const request = inviteRequest(form);
    const body = JSON.stringify(request);
    if (sent.current?.body !== body) sent.current = { body, key: createIdempotencyKey() };
    setSending(true);
    try {
      setMade(await api.createInvitation(request, sent.current.key));
      sent.current = null;
    } catch (err) {
      setProblem(problemFor(err));
    } finally {
      setSending(false);
    }
  }

  function problemFor(err: unknown): Problem {
    if (isNetworkFailure(err)) {
      return { text: "You’re offline. Try again when you’re back; what you typed stays here." };
    }
    if (err instanceof ApiClientError) {
      const { invitationId, relationshipId } = err.details ?? {};
      if (err.code === "INVITE_PENDING" && typeof invitationId === "string") {
        return {
          text: `${first} already has an invite.`,
          action: {
            label: "Open it",
            run: () => {
              // It may be revoked there, so this line would be out of date on the way back.
              setProblem(null);
              onOpenInvitation(invitationId, form.name.trim());
            },
          },
        };
      }
      if (err.code === "CLIENT_ENDED" && typeof relationshipId === "string") {
        return {
          text: `You’ve coached ${first} before. Reactivate instead, and the history and your notes come back.`,
          action: {
            label: "Open client",
            run: () => {
              setProblem(null);
              onOpenClient(relationshipId);
            },
          },
        };
      }
      if (err.code === "TEMPLATE_NOT_FOUND") {
        change({ templateId: null });
        void loadForms();
        return { text: "That intake form is gone. Check the form below, then try again." };
      }
    }
    reportError("add-client.create", err);
    return { text: userFacingMessage(err, { fallback: "Couldn’t create the invite. Try again." }) };
  }

  const back = <HeaderBack onPress={requestBack} label={backLabel} />;

  if (made) {
    return (
      <Screen
        v3
        title=""
        showHeader={false}
        chrome="app"
        footer={
          <View style={styles.footer}>
            <Button label="Done" variant="tint" onPress={onBack} />
            <Button
              label="Invite another client"
              variant="text"
              onPress={() => {
                setForm({ ...EMPTY, templateId: form.templateId });
                setMade(null);
              }}
            />
          </View>
        }
      >
        {back}
        <StateHero
          icon="check"
          tone="good"
          title={`Invite ready for ${first}`}
          body="Send it from your WhatsApp. You can edit the message before you press Send."
          style={styles.hero}
        />
        <ShareInvite
          first={first}
          phoneE164={made.recipientWhatsappE164}
          inviteUrl={made.inviteUrl}
          expiresAt={made.expiresAt}
        />
        <SectionTitle title="What happens next" style={styles.section} />
        <StepList
          steps={[
            { id: "invite", label: "Invite created", done: true },
            { id: "join", label: `${first} joins and fills the intake`, done: false },
            { id: "review", label: "You review it and set up coaching", done: false },
            { id: "plan", label: "You publish a plan and reminders start", done: false },
          ]}
        />
      </Screen>
    );
  }

  const list = Array.isArray(forms) ? forms : [];
  const picked = list.find((item) => item.id === form.templateId) ?? list[0];
  const pickedName = picked ? intakeFormName(picked) : FITBUD_INTAKE;

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        <View style={styles.footer}>
          {problem ? (
            <Notice
              testID="add-client-problem"
              icon="alert"
              tone="attention"
              text={problem.text}
              {...(problem.action
                ? { actionLabel: problem.action.label, onAction: problem.action.run }
                : {})}
            />
          ) : null}
          <Button
            testID="add-client-create"
            label="Create invite"
            loading={sending}
            onPress={() => void create()}
          />
        </View>
      }
    >
      <Mast
        plain
        title="Add client"
        subtitle="You get a link to send them. Their intake comes to you."
        leading={back}
      />
      <View pointerEvents={sending ? "none" : "auto"}>
        <Card style={styles.fields}>
          <Field
            testID="add-client-name"
            label="Name"
            value={form.name}
            maxLength={NAME_MAX}
            autoCapitalize="words"
            autoComplete="off"
            autoCorrect={false}
            error={errors.name}
            onChangeText={(name) => change({ name })}
          />
          <Field
            testID="add-client-email"
            label="Email"
            hint="Used to sign in and for sign-in codes."
            value={form.email}
            maxLength={320}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
            keyboardType="email-address"
            error={errors.email}
            onChangeText={(email) => change({ email })}
          />
          <Field
            testID="add-client-phone"
            label="Mobile / WhatsApp (optional)"
            hint={`${first || "Your client"} can sign in with this number, and you can message them on WhatsApp from FitBud.`}
            placeholder="98765 43210"
            value={form.phone}
            maxLength={20}
            autoComplete="off"
            keyboardType="phone-pad"
            error={errors.phone}
            onChangeText={(phone) => change({ phone })}
          />
        </Card>

        <SectionTitle title="Intake form" style={styles.section} />
        {forms === null ? (
          <SectionLoading label="Intake forms" lines={2} />
        ) : forms === "failed" ? (
          <Notice
            icon="cloudAlert"
            text="Couldn’t load your intake forms."
            actionLabel="Try again"
            onAction={() => void loadForms()}
          />
        ) : (
          <Card flush>
            {list.length > 1 ? (
              <ListRow
                testID="add-client-form"
                icon={(color) => <Glyph name="note" size={18} color={color} />}
                title={pickedName}
                subtitle="Choose another form"
                onPress={() => setPicking(true)}
              />
            ) : null}
            {picked ? (
              <ListRow
                testID="add-client-questions"
                divider={list.length > 1}
                icon={(color) => <Glyph name="help" size={18} color={color} />}
                title={list.length > 1 ? "See the questions" : pickedName}
                subtitle={
                  list.length > 1
                    ? `What ${first || "your client"} will be asked`
                    : `See what ${first || "your client"} will be asked`
                }
                onPress={() => setReading(true)}
              />
            ) : null}
          </Card>
        )}
      </View>

      <BottomSheet
        visible={picking}
        title="Intake form"
        subtitle={`What ${first || "your client"} fills in after joining`}
        onDismiss={() => setPicking(false)}
      >
        <View accessibilityRole="radiogroup" accessibilityLabel="Intake form">
          {list.map((item, index) => (
            <ChoiceRow
              key={item.id}
              divider={index > 0}
              label={intakeFormName(item)}
              detail={item.ownership === "global" ? "From FitBud" : "Your form"}
              selected={item.id === picked?.id}
              onPress={() => {
                change({ templateId: item.id });
                setPicking(false);
              }}
            />
          ))}
        </View>
      </BottomSheet>
      {picked ? (
        <IntakeQuestionsSheet
          visible={reading}
          templateId={picked.id}
          title={pickedName}
          onDismiss={() => setReading(false)}
        />
      ) : null}
      {dialog}
    </Screen>
  );
}

const useStyles = createThemedStyles(() => ({
  footer: { gap: 9 },
  fields: { paddingBottom: 0 },
  section: { marginTop: layout.section },
  hero: { marginBottom: 18, marginTop: 14 },
}));
