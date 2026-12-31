import { View } from "react-native";
import { AgreementBoxes, type AgreementItem, type AgreementTicks } from "../../components/AgreementBoxes";
import { BrandMark } from "../../components/BrandMark";
import { Button } from "../../components/Button";
import { InviteHeroCard } from "../../components/m2";
import { SectionTitle } from "../../components/Mast";
import type { LegalPath } from "../../lib/legalLinks";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { AuthInput, AuthPage, InlineError, PasswordInput } from "../auth/authParts";
import { SignInLine, type InviteExit } from "./InvitePages";
import {
  coachFirstName,
  mobileDigits,
  mobileText,
  type InviteForm,
  type InviteFormErrors,
} from "./inviteForm";

type Props = {
  coach: { name: string | null; loading: boolean };
  /** Signed in already: the account exists, so only a name and the documents are asked. */
  signedIn: boolean;
  /** The account is a client's already: it has a name too. */
  named: boolean;
  form: InviteForm;
  /** The email came with the invite and cannot be another one. */
  emailLocked: boolean;
  errors: InviteFormErrors;
  /** What went wrong after "Join", when it is not about one field. */
  failure: string | null;
  loading: boolean;
  onChange: (patch: Partial<InviteForm>) => void;
  agreements: { items: readonly AgreementItem[]; ticks: AgreementTicks };
  onTicks: (ticks: AgreementTicks) => void;
  onOpenDocument: (path: LegalPath) => void;
  onJoin: () => void;
  onSignIn?: (() => void) | undefined;
  exit?: InviteExit | undefined;
};

/** TR-02a: who invited you, your details, the documents, and one button. */
export function InviteDetailsPage({
  coach,
  signedIn,
  named,
  form,
  emailLocked,
  errors,
  failure,
  loading,
  onChange,
  agreements,
  onTicks,
  onOpenDocument,
  onJoin,
  onSignIn,
  exit,
}: Props) {
  const styles = useStyles();
  const first = coachFirstName(coach.name);
  // The field at fault can be off screen; the bar never is.
  const barError =
    failure ?? (Object.values(errors).some(Boolean) ? "Check the details marked above." : null);
  return (
    <AuthPage
      testID="invite-details"
      bar={
        <>
          {barError ? (
            <View style={styles.barError}>
              <InlineError message={barError} testID="invite-error" />
            </View>
          ) : null}
          <Button label={first ? `Join ${first}` : "Join"} loading={loading} onPress={onJoin} />
          {onSignIn ? <SignInLine onSignIn={onSignIn} /> : null}
          {exit ? <Button {...exit} variant="tertiary" disabled={loading} /> : null}
        </>
      }
    >
      <View style={styles.brand}>
        <BrandMark wordmark size={40} />
      </View>
      <InviteHeroCard coachName={coach.name} loading={coach.loading} />

      {named ? null : (
        <>
          <SectionTitle title="Your details" style={styles.first} />
          <AuthInput
            label="Your name"
            value={form.name}
            onChangeText={(name) => onChange({ name })}
            placeholder={first ? `How ${first} should address you` : "How to address you"}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            error={errors.name}
          />
        </>
      )}
      {signedIn ? null : (
        <>
          <AuthInput
            label="Mobile number"
            prefix="+91"
            value={mobileText(form.mobile)}
            onChangeText={(text) => onChange({ mobile: mobileDigits(text) })}
            placeholder="98201 45632"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            hint={`${first ?? "Your coach"} will see this. We never show it to anyone else.`}
            error={errors.mobile}
          />
          <AuthInput
            label="Email"
            value={form.email}
            locked={emailLocked}
            onChangeText={(email) => onChange({ email })}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            hint={
              emailLocked
                ? "We'll email you a 6-digit code to confirm it's you."
                : "Use the email your coach invited. We'll send it a 6-digit code."
            }
            error={errors.email}
          />
          <PasswordInput
            label="Create a password"
            value={form.password}
            onChangeText={(password) => onChange({ password })}
            autoComplete="new-password"
            textContentType="newPassword"
            hint="At least 8 characters. You'll sign in with this and your number or email."
            error={errors.password}
          />
        </>
      )}

      {agreements.items.length > 0 ? (
        <>
          <SectionTitle title="Read and agree" {...(named ? { style: styles.first } : {})} />
          <AgreementBoxes
            role="trainee"
            items={agreements.items}
            ticks={agreements.ticks}
            onChange={onTicks}
            onOpen={onOpenDocument}
          />
          {errors.agreements ? (
            <View style={styles.agreementError}>
              <InlineError message={errors.agreements} testID="agreement-missing" />
            </View>
          ) : null}
        </>
      ) : null}
    </AuthPage>
  );
}

const useStyles = createThemedStyles((t) => ({
  brand: { marginBottom: 18 },
  first: { marginTop: 22 },
  // `InlineError` pulls itself up under a field; here it stands on its own.
  barError: { marginTop: t.spacing.sm },
  agreementError: { marginTop: 18 },
}));
