/**
 * An invite for someone who has an account already (D-MFX1-37), through the
 * real AuthProvider, AppRouter, AuthScreen and AcceptInviteScreen: only the
 * network client, storage, push and the screens behind are replaced.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { ApiClientError } from "@fitbud/api-client";
import type { CoachingRelationship, MeResponse, Role } from "@fitbud/contracts";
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
vi.mock("../trainee/TraineeShell", () => ({
  TraineeShell: ({ relationship }: { relationship: CoachingRelationship }) => (
    <p>Client app: {relationship.trainerDisplayName}</p>
  ),
}));
vi.mock("../trainer/TrainerShell", () => ({ TrainerShell: () => <p>Coach app</p> }));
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

const { AuthProvider } = await import("../auth/AuthProvider");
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
    account = {
      me: { ...account.me, permittedRoles: [...new Set<Role>([...account.me.permittedRoles, "trainee"])] },
      relationships: [withRahul, ...account.relationships],
    };
    return {};
  });
});

async function untilAccountPage() {
  await screen.findByRole("button", { name: "Join Rahul" });
  type("Your name", "Meera Iyer");
  type("Create a password", "An0ther-password");
  fireEvent.click(screen.getByTestId("agreement-tick-terms"));
  fireEvent.click(screen.getByTestId("agreement-tick-privacy"));
  press("Join Rahul");
  await screen.findByRole("heading", { name: "Enter your code" });
  type("6-digit code", "482913");
  await screen.findByRole("heading", { name: "You already have an account" });
}

describe("signed out, with an email that has an account", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(Linking.getInitialURL).mockResolvedValue(LINK);
  });

  it("says so, signs in with that email, and the same invite opens and joins", async () => {
    launch();
    await untilAccountPage();
    press("Sign in");
    expect((screen.getByLabelText("Mobile number or email") as HTMLInputElement).value).toBe(EMAIL);
    await signIn();

    // Asha coaches this client already: the invite still comes first.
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
