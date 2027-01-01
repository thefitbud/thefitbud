/**
 * An invite for someone who has an account already (D-MFX1-37), through the
 * real AuthProvider, AppRouter, AuthScreen and AcceptInviteScreen: only the
 * network client, storage, push and the screens behind are replaced.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { ApiClientError } from "@fitbud/api-client";
import { accountReactivationCopy as copy } from "@fitbud/core";
import type { CoachingRelationship, MeResponse, Role } from "@fitbud/contracts";
import { inviteFromPaste } from "../lib/inviteLink";
import { act, fireEvent, render, screen, waitFor } from "../test/render";

const h = vi.hoisted(() => ({
  client: {
    me: vi.fn(),
    listRelationships: vi.fn(),
    refreshAuth: vi.fn(),
    acceptInvitation: vi.fn(),
    getInvitationPreview: vi.fn(),
    startOtp: vi.fn(),
    verifyOtp: vi.fn(),
    login: vi.fn(),
  },
}));

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, createMobileApiClient: () => h.client };
});
vi.mock("../notifications/register", () => ({
  registerDeviceTokenForPush: vi.fn(async () => ({ status: "permission_denied" })),
  signOutPushRegistration: vi.fn(),
  watchPushTokenChanges: vi.fn(async () => () => undefined),
}));
vi.mock("../components/notice/ForegroundPushNotices", () => ({
  ForegroundPushNotices: () => null,
}));
/** The two ways out that every app has, from its More page, and Enter code. */
function WaysOut() {
  const { signOut, finishAccountDeletion, keepInvite } = useAuth();
  return (
    <>
      <button onClick={() => keepInvite(inviteFromPaste("K7Q2PM"))}>Enter code</button>
      <button onClick={signOut}>Sign out</button>
      <button onClick={() => finishAccountDeletion("2027-01-28T04:30:00.000Z")}>
        Delete my account
      </button>
    </>
  );
}
vi.mock("../trainee/TraineeShell", () => ({
  TraineeShell: ({ relationship }: { relationship: CoachingRelationship }) => (
    <>
      <p>Client app: {relationship.trainerDisplayName}</p>
      <WaysOut />
    </>
  ),
}));
vi.mock("../trainer/TrainerShell", () => ({
  TrainerShell: () => (
    <>
      <p>Coach app</p>
      <WaysOut />
    </>
  ),
}));
vi.mock("../screens/IntakeScreen", () => ({
  IntakeScreen: ({ relationshipId }: { relationshipId: string }) => <p>Intake: {relationshipId}</p>,
}));
vi.mock("../providers/ConfigProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../providers/ConfigProvider");
  return {
    ...actual,
    useConfig: () => ({ config: null, loading: false, refresh: async () => undefined }),
  };
});

const { AuthProvider, useAuth } = await import("../auth/AuthProvider");
const { AppRouter } = await import("./AppRouter");

const EMAIL = "meera@example.com";
const PASSWORD = "Str0ng-enough";
const LINK = `fitbud://invite/rahul-token?email=${encodeURIComponent(EMAIL)}`;
const USER = "7a2d4c1e-5b3f-4d6a-9e8c-2f1a0b9c8d7e";

function me(...roles: Role[]): MeResponse {
  return {
    userId: USER,
    firebaseUid: "firebase-meera",
    accountState: "active",
    timezone: "Asia/Kolkata",
    email: EMAIL,
    permittedRoles: roles,
    selectedRole: null,
    surface: "mobile",
    trainerProfileId: roles.includes("trainer") ? USER : null,
    traineeProfileId: roles.includes("trainee") ? USER : null,
    trainerProfile: roles.includes("trainer")
      ? { displayName: "Meera Coach", whatsappE164: "+919000000099" }
      : null,
    agreementsDue: [],
  };
}

function coaching(
  trainerDisplayName: string,
  id: string,
  onboardingStatus: CoachingRelationship["onboardingStatus"],
): CoachingRelationship {
  return {
    id,
    trainerUserId: id,
    traineeUserId: USER,
    status: "active",
    onboardingStatus,
    invitationId: null,
    startedAt: "2026-10-01T04:30:00.000Z",
    endedAt: null,
    createdAt: "2026-10-01T04:30:00.000Z",
    updatedAt: "2026-10-01T04:30:00.000Z",
    trainerDisplayName,
  };
}
const withAsha = coaching("Asha Rao", "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", "coaching_ready");
const withRahul = coaching("Rahul Verma", "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", "onboarding_pending");

const ashaEnded: CoachingRelationship = {
  ...withAsha,
  status: "ended",
  onboardingStatus: "ended",
  endedAt: "2026-12-20T04:30:00.000Z",
};

const refused = (status: number, code: string) =>
  new ApiClientError({ status, code, message: "Refused.", requestId: "r1" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** The app's own state on the server: what `/me` and the list answer. */
let account: { me: MeResponse; relationships: CoachingRelationship[] };
let listeners: Array<(event: { url: string }) => void>;
const tapLink = (url = LINK) => act(async () => listeners.forEach((hear) => hear({ url })));

function launch() {
  return render(
    <AuthProvider>
      <AppRouter />
    </AuthProvider>,
  );
}
/** An app that is signed in already, as its last run left it. */
function launchSignedIn(role: Role) {
  localStorage.setItem("fitbud.accessToken", "test-token-meera");
  localStorage.setItem("fitbud.selectedRole", role);
  return launch();
}

async function signIn() {
  type("Password", PASSWORD);
  press("Sign in");
  await waitFor(() => expect(h.client.login).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  localStorage.clear();
  listeners = [];
  vi.mocked(Linking.getInitialURL).mockResolvedValue(null);
  vi.mocked(Linking.addEventListener).mockImplementation(((_event: string, hear: never) => {
    listeners.push(hear);
    return { remove: () => (listeners = listeners.filter((one) => one !== hear)) };
  }) as never);
  for (const call of Object.values(h.client)) call.mockReset();
  account = { me: me("trainee"), relationships: [withAsha] };
  h.client.me.mockImplementation(async () => account.me);
  h.client.listRelationships.mockImplementation(async () => ({
    items: account.relationships,
    nextCursor: null,
  }));
  h.client.getInvitationPreview.mockResolvedValue({
    trainerDisplayName: "Rahul Verma",
    status: "pending",
  });
  h.client.startOtp.mockResolvedValue({ sent: true });
  h.client.verifyOtp.mockResolvedValue({ purpose: "invite", otpProof: "proof-1" });
  h.client.login.mockResolvedValue({ token: "test-token-meera", tokenKind: "test_id_token" });
  // The API's own answers: signed out it refuses, signed in it joins.
  h.client.acceptInvitation.mockImplementation(async (body: { otpProof?: string }) => {
    if (body.otpProof) throw refused(409, "ACCOUNT_EXISTS");
    if (account.relationships.some((one) => one.status === "active" && one.id !== withRahul.id)) {
      throw refused(409, "ALREADY_COACHED");
    }
    account = {
      me: { ...account.me, permittedRoles: [...new Set<Role>([...account.me.permittedRoles, "trainee"])] },
      relationships: [withRahul, ...account.relationships],
    };
    return {};
  });
});

async function untilAccountPage() {
  await signUpFromTheInvite();
  await screen.findByRole("heading", { name: "You already have an account" });
}

async function signUpFromTheInvite() {
  await screen.findByRole("button", { name: "Join Rahul" });
  type("Your name", "Meera Iyer");
  type("Create a password", "An0ther-password");
  fireEvent.click(screen.getByTestId("agreement-tick-terms"));
  fireEvent.click(screen.getByTestId("agreement-tick-privacy"));
  press("Join Rahul");
  await screen.findByRole("heading", { name: "Enter your code" });
  type("6-digit code", "482913");
}

describe("signed out, with an email that has an account", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
  });

  it("says so, signs in with that email, and the same invite opens and joins", async () => {
    account.relationships = [ashaEnded];
    launch();
    await untilAccountPage();
    press("Sign in");
    expect((screen.getByLabelText("Mobile number or email") as HTMLInputElement).value).toBe(EMAIL);
    await signIn();

    // Asha coached this client before: the invite still comes first.
    await screen.findByRole("button", { name: "Join Rahul" });
    expect(screen.queryByText("Client app: Asha Rao")).toBeNull();
    // The account has a name, a password and an email.
    for (const label of ["Your name", "Mobile number", "Create a password"]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    press("Join Rahul");
    expect(await screen.findByText(`Intake: ${withRahul.id}`)).toBeTruthy();
    expect(h.client.acceptInvitation).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: "rahul-token" }),
    );
    expect(h.client.acceptInvitation.mock.lastCall![0]).not.toHaveProperty("otpProof");
  });

  it("'Already have an account? Sign in' keeps the invite too, and Not now lets it go", async () => {
    account.relationships = [ashaEnded];
    launch();
    await screen.findByRole("button", { name: "Join Rahul" });
    press("Sign in");
    type("Mobile number or email", EMAIL);
    await signIn();
    await screen.findByRole("button", { name: "Join Rahul" });
    press("Not now");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
    expect(h.client.acceptInvitation).not.toHaveBeenCalled();
  });

  it("a coach's account joins as a client and lands on the client side", async () => {
    account = { me: me("trainer"), relationships: [] };
    launch();
    await untilAccountPage();
    press("Sign in");
    await signIn();
    await screen.findByRole("button", { name: "Join Rahul" });
    // The same link tapped again does not close the page they are on.
    await tapLink();
    await screen.findByRole("button", { name: "Join Rahul" });
    // New as a client: the name and the client documents are still open.
    type("Your name", "Meera");
    fireEvent.click(screen.getByTestId("agreement-tick-terms"));
    fireEvent.click(screen.getByTestId("agreement-tick-privacy"));
    press("Join Rahul");
    expect(await screen.findByText(`Intake: ${withRahul.id}`)).toBeTruthy();
  });

  it("an invite that is over does not follow them in", async () => {
    h.client.getInvitationPreview.mockResolvedValue({
      trainerDisplayName: "Rahul Verma",
      status: "expired",
    });
    launch();
    await screen.findByRole("heading", { name: "This invite has expired" });
    press("Sign in");
    type("Mobile number or email", EMAIL);
    await signIn();
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
  });
});

describe("a link tapped while signed in", () => {
  it("opens over the client app and joins", async () => {
    account.relationships = [ashaEnded];
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    await tapLink();
    fireEvent.click(await screen.findByRole("button", { name: "Join Rahul" }));
    expect(await screen.findByText(`Intake: ${withRahul.id}`)).toBeTruthy();
  });

  it("the link they joined with just opens the app", async () => {
    h.client.getInvitationPreview.mockResolvedValue({
      trainerDisplayName: "Asha Rao",
      status: "accepted",
    });
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
    launchSignedIn("trainee");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
    expect(h.client.getInvitationPreview).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("This invite was already used")).toBeNull();
  });

  it("a used code they typed is answered, not closed without a word (D-MFX1-45)", async () => {
    h.client.getInvitationPreview.mockResolvedValue({
      trainerDisplayName: "Rahul Verma",
      status: "accepted",
    });
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    press("Enter code");
    await screen.findByRole("heading", { name: "This invite was already used" });
    // Signed in already, so it does not ask them to sign in.
    expect(screen.getByText("Ask Rahul to send you a new one.")).toBeTruthy();
    press("Not now");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
  });

  it("an expired one says so and has a way back", async () => {
    h.client.getInvitationPreview.mockResolvedValue({
      trainerDisplayName: "Rahul Verma",
      status: "expired",
    });
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    await tapLink();
    await screen.findByRole("heading", { name: "This invite has expired" });
    press("Not now");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
  });

  it("leaves a coach's own view alone", async () => {
    account = { me: me("trainer"), relationships: [] };
    launchSignedIn("trainer");
    await screen.findByText("Coach app");
    await tapLink();
    expect(screen.getByText("Coach app")).toBeTruthy();
    expect(h.client.getInvitationPreview).not.toHaveBeenCalled();
  });
});

describe("an invite while another coach coaches them (D-MFX1-51)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  const TITLE = "You already have a coach";

  it("says so at once, with what to do, and goes back to the app", async () => {
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    await tapLink();
    await screen.findByRole("heading", { name: TITLE });
    expect(
      screen.getByText(
        "Asha coaches you now. To join Rahul, ask Asha to end your coaching first. Then open this invite again.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join Rahul" })).toBeNull();
    press("Got it");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
    expect(h.client.acceptInvitation).not.toHaveBeenCalled();
  });

  it("signed out: said once they are signed in", async () => {
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
    launch();
    await untilAccountPage();
    press("Sign in");
    await signIn();
    expect(await screen.findByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("signed out, a sign-up that stopped halfway once: says so and leads to sign-in", async () => {
    h.client.acceptInvitation.mockRejectedValue(refused(409, "ALREADY_COACHED"));
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
    launch();
    await signUpFromTheInvite();
    await screen.findByRole("heading", { name: TITLE });
    press("Sign in");
    await signIn();
    expect(await screen.findByText(/^Asha coaches you now\. To join Rahul/)).toBeTruthy();
    press("Got it");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
  });

  it("once Asha has ended it, the same invite joins, before the app has heard", async () => {
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    account.relationships = [ashaEnded];
    await tapLink();
    fireEvent.click(await screen.findByRole("button", { name: "Join Rahul" }));
    expect(await screen.findByText(`Intake: ${withRahul.id}`)).toBeTruthy();
  });

  it("an invite from Asha herself is not refused here", async () => {
    h.client.getInvitationPreview.mockResolvedValue({
      trainerDisplayName: "Asha Rao",
      status: "pending",
    });
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    await tapLink();
    expect(await screen.findByRole("button", { name: "Join Asha" })).toBeTruthy();
  });

  it("when only the API knows, its answer to Join says the same", async () => {
    launchSignedIn("trainee");
    await screen.findByText("Client app: Asha Rao");
    h.client.listRelationships.mockRejectedValue(new TypeError("Network request failed"));
    await tapLink();
    fireEvent.click(await screen.findByRole("button", { name: "Join Rahul" }));
    await screen.findByRole("heading", { name: TITLE });
    expect(
      screen.getByText(
        "To join Rahul, ask your coach to end your coaching first. Then open this invite again.",
      ),
    ).toBeTruthy();
    press("Got it");
    expect(await screen.findByText("Client app: Asha Rao")).toBeTruthy();
  });
});

describe("the link that launched the app opens its invite once", () => {
  const EMPTY_SIGN_IN = "Sign in with a code instead";
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The system gives the same link back for as long as the app runs.
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
    withRahulReady = false;
    h.client.listRelationships.mockImplementation(async () => ({
      items: account.relationships.map((one) =>
        withRahulReady ? { ...one, onboardingStatus: "coaching_ready" as const } : one,
      ),
      nextCursor: null,
    }));
  });
  let withRahulReady = false;

  /** Someone new joins from the link, and their coach has made them ready. */
  async function joinFromTheLink() {
    account = { me: me(), relationships: [] };
    withRahulReady = true;
    h.client.acceptInvitation.mockImplementation(async () => {
      account = { me: me("trainee"), relationships: [withRahul] };
      h.client.getInvitationPreview.mockResolvedValue({
        trainerDisplayName: "Rahul Verma",
        status: "accepted",
      });
      return { token: "test-token-meera", tokenKind: "test_id_token" };
    });
    launch();
    await screen.findByRole("button", { name: "Join Rahul" });
    type("Your name", "Meera Iyer");
    type("Create a password", "An0ther-password");
    fireEvent.click(screen.getByTestId("agreement-tick-terms"));
    fireEvent.click(screen.getByTestId("agreement-tick-privacy"));
    press("Join Rahul");
    await screen.findByRole("heading", { name: "Enter your code" });
    type("6-digit code", "482913");
    await screen.findByText("Client app: Rahul Verma");
  }

  it("after joining and deleting the account, the app is at Sign in", async () => {
    await joinFromTheLink();
    press("Delete my account");
    expect(await screen.findByText(EMPTY_SIGN_IN)).toBeTruthy();
    await act(async () => undefined);
    expect(screen.queryByText("This invite was already used")).toBeNull();
    expect(h.client.getInvitationPreview).toHaveBeenCalledTimes(1);
  });

  it("after joining and signing out too, and a tap on the link still opens it", async () => {
    await joinFromTheLink();
    press("Sign out");
    expect(await screen.findByText(EMPTY_SIGN_IN)).toBeTruthy();
    await act(async () => undefined);
    expect(screen.queryByText("This invite was already used")).toBeNull();
    await tapLink();
    expect(await screen.findByText("This invite was already used")).toBeTruthy();
  });

  it("a client who left the invite, and a coach who checked their own, sign out to Sign in", async () => {
    account.relationships = [ashaEnded];
    const app = launchSignedIn("trainee");
    await screen.findByRole("button", { name: "Join Rahul" });
    press("Not now");
    await screen.findByText("Client app: Asha Rao");
    press("Sign out");
    expect(await screen.findByText(EMPTY_SIGN_IN)).toBeTruthy();
    await act(async () => undefined);
    expect(screen.queryByRole("button", { name: "Join Rahul" })).toBeNull();
    app.unmount();

    account = { me: me("trainer"), relationships: [] };
    launchSignedIn("trainer");
    await screen.findByText("Coach app");
    press("Sign out");
    expect(await screen.findByText(EMPTY_SIGN_IN)).toBeTruthy();
    await act(async () => undefined);
    expect(screen.queryByRole("button", { name: "Join Rahul" })).toBeNull();
  });

  it("a session that has ended by itself does not take the invite with it", async () => {
    h.client.me.mockRejectedValue(refused(401, "UNAUTHENTICATED"));
    h.client.refreshAuth.mockRejectedValue(refused(401, "UNAUTHENTICATED"));
    launchSignedIn("trainee");
    expect(await screen.findByRole("button", { name: "Join Rahul" })).toBeTruthy();
  });
});

describe("signing in again after deleting the account", () => {
  it.each([
    ["trainer", "Coach app"],
    ["trainee", "Client app: Asha Rao"],
  ] as const)("a %s reads what bringing it back means for them", async (role, home) => {
    account = { me: me(role), relationships: role === "trainee" ? [withAsha] : [] };
    launchSignedIn(role);
    await screen.findByText(home);
    press("Delete my account");
    h.client.me.mockRejectedValue(
      new ApiClientError({
        status: 403,
        code: "ACCOUNT_ARCHIVED",
        message: "Refused.",
        requestId: "r1",
        details: { accountState: "archived", purgeAfter: "2027-01-28T04:30:00.000Z" },
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "OK" }));
    type("Mobile number or email", EMAIL);
    await signIn();
    await screen.findByTestId("reactivate-account");
    expect(screen.queryByText(copy.trainerNote) !== null).toBe(role === "trainer");
    expect(screen.queryByText(copy.traineeNote) !== null).toBe(role === "trainee");
  });
});
