import { Navigate, Route, Routes } from "react-router-dom";
import { Suspense, lazy, Component, type ComponentType, type ReactNode } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { ErrorState, LoadingCards } from "./components/StatePanels";
import { AuthProvider } from "./auth/AuthProvider";
import { CodeSignInPage } from "./auth/CodeSignInPage";
import { ForgotPasswordPage } from "./auth/ForgotPasswordPage";
import { SetPasswordPage } from "./auth/SetPasswordPage";
import { SignInCurtain } from "./auth/SignInCurtain";
import { SignInPage } from "./auth/SignInPage";
import { RequireAuth } from "./layout/RequireAuth";
import { ClientActivityPage } from "./pages/ClientActivityPage";
import { ClientCheckinsPage } from "./pages/ClientCheckinsPage";
import { ClientHistoryPage } from "./pages/ClientHistoryPage";
import { ClientOverviewPage } from "./pages/ClientOverviewPage";
import { ClientPlanPage } from "./pages/ClientPlanPage";
import { GoResolverPage } from "./pages/GoResolverPage";
import { ClientWorkspaceLayout } from "./pages/ClientWorkspaceLayout";
import { ClientsPage } from "./pages/ClientsPage";
import { ExceptionDetailPage } from "./pages/ExceptionDetailPage";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { WelcomePage } from "./pages/WelcomePage";

/**
 * Route-level code splitting (TWL-16, D-TWLAT-10). Home, Clients and the client
 * workspace stay in the entry chunk; everything else loads on first visit.
 */
type RouteBoundaryProps = { children: ReactNode; onRetry: () => void };
type RouteBoundaryState = { error: unknown; failed: boolean };

/** Shows a recoverable state when a route chunk fails to load (offline, stale deploy). */
export class RouteBoundary extends Component<RouteBoundaryProps, RouteBoundaryState> {
  state: RouteBoundaryState = { error: null, failed: false };

  static getDerivedStateFromError(error: unknown): RouteBoundaryState {
    return { error, failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="centered-status">
        <ErrorState
          message={userFacingMessage(this.state.error, {
            fallback: "Something went wrong on our side. Try again.",
          })}
          onRetry={() => {
            this.props.onRetry();
            this.setState({ error: null, failed: false });
          }}
        />
      </main>
    );
  }
}

/** Lazy route component for a named export. Retry re-requests the chunk (React.lazy caches a rejection). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = ComponentType<any>;

export function page<M extends Record<K, AnyComponent>, K extends string>(
  load: () => Promise<M>,
  name: K,
): M[K] {
  const make = () => lazy(() => load().then((m) => ({ default: m[name] as AnyComponent })));
  let Lazy = make();
  function Inner(props: object) {
    return <Lazy {...props} />;
  }
  function LazyPage(props: object) {
    return (
      <RouteBoundary
        onRetry={() => {
          Lazy = make();
        }}
      >
        <Suspense fallback={<LoadingCards label="Loading…" />}>
          <Inner {...props} />
        </Suspense>
      </RouteBoundary>
    );
  }
  return LazyPage as unknown as M[K];
}

const PlanBuilderPage = page(() => import("./pages/plan/PlanBuilderPage"), "PlanBuilderPage");
const LogEntryRoutes = page(() => import("./pages/log-entry/LogEntryRoutes"), "LogEntryRoutes");
const LogWorkoutCreateRoute = page(() => import("./pages/log-workout/LogWorkoutPage"), "LogWorkoutCreateRoute");
const LogWorkoutEditRoute = page(() => import("./pages/log-workout/LogWorkoutPage"), "LogWorkoutEditRoute");
const ClientSettingsPage = page(() => import("./pages/client-settings/ClientSettingsPage"), "ClientSettingsPage");
const ClientSettingsRedirect = page(() => import("./pages/client-settings/SettingsRedirect"), "ClientSettingsRedirect");
const ClientProgressPage = page(() => import("./pages/ClientProgressPage"), "ClientProgressPage");
const TemplatesHub = page(() => import("./pages/TemplatesHub"), "TemplatesHub");
const ExerciseDetailPage = page(() => import("./pages/library/ExerciseDetailPage"), "ExerciseDetailPage");
const BusinessPackagesPage = page(() => import("./pages/settings/BusinessPackagesPage"), "BusinessPackagesPage");
const EndedClientsSettingsPage = page(() => import("./pages/settings/EndedClientsSettingsPage"), "EndedClientsSettingsPage");
const McpSettingsPage = page(() => import("./pages/settings/McpSettingsPage"), "McpSettingsPage");
const NotificationSettingsPage = page(() => import("./pages/settings/NotificationSettingsPage"), "NotificationSettingsPage");
const ProfileSettingsPage = page(() => import("./pages/settings/ProfileSettingsPage"), "ProfileSettingsPage");
const PrivacyDataPage = page(() => import("./pages/settings/PrivacyDataPage"), "PrivacyDataPage");
const HelpPage = page(() => import("./pages/help/HelpPage"), "HelpPage");
const HelpTopicPage = page(() => import("./pages/help/HelpTopicPage"), "HelpTopicPage");
const SettingsLayout = page(() => import("./pages/settings/SettingsLayout"), "SettingsLayout");
const CoachingDefaultsPage = page(() => import("./pages/settings/CoachingDefaultsPage"), "CoachingDefaultsPage");
const UnitsLanguagePage = page(() => import("./pages/settings/UnitsLanguagePage"), "UnitsLanguagePage");
const SpecimensPage = page(() => import("./pages/SpecimensPage"), "SpecimensPage");
const DesignSystemPage = page(() => import("./pages/DesignSystemPage"), "DesignSystemPage");
const AcceptableUsePage = page(() => import("./pages/legal/LegalPage"), "AcceptableUsePage");
const CreditsPage = page(() => import("./pages/legal/LegalPage"), "CreditsPage");
const HealthPage = page(() => import("./pages/legal/LegalPage"), "HealthPage");
const PrivacyPage = page(() => import("./pages/legal/LegalPage"), "PrivacyPage");
const TermsPage = page(() => import("./pages/legal/LegalPage"), "TermsPage");
const TraineeTermsPage = page(() => import("./pages/legal/LegalPage"), "TraineeTermsPage");
const TrainerTermsPage = page(() => import("./pages/legal/LegalPage"), "TrainerTermsPage");

const AddClientPage = page(() => import("./pages/AddClientPage"), "AddClientPage");
const CheckinReviewPage = page(() => import("./pages/CheckinReviewPage"), "CheckinReviewPage");
const CheckinsPage = page(() => import("./pages/CheckinsPage"), "CheckinsPage");
const PendingInvitationPage = page(() => import("./pages/PendingInvitationPage"), "PendingInvitationPage");
const AsksViewPage = page(() => import("./pages/home-views/AsksViewPage"), "AsksViewPage");
const AttentionViewPage = page(() => import("./pages/home-views/AttentionViewPage"), "AttentionViewPage");
const GettingStartedViewPage = page(() => import("./pages/home-views/GettingStartedViewPage"), "GettingStartedViewPage");
const NotedViewPage = page(() => import("./pages/home-views/NotedViewPage"), "NotedViewPage");
const ReengageViewPage = page(() => import("./pages/home-views/ReengageViewPage"), "ReengageViewPage");
const RenewalsViewPage = page(() => import("./pages/home-views/RenewalsViewPage"), "RenewalsViewPage");

export function App() {
  return (
    <AuthProvider>
      <SignInCurtain />
      <Routes>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/sign-in/code" element={<CodeSignInPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-password" element={<SetPasswordPage />} />
        <Route path="/__specimens" element={<SpecimensPage />} />
        {import.meta.env.DEV ? <Route path="/__ds" element={<DesignSystemPage />} /> : null}
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/terms/trainer" element={<TrainerTermsPage />} />
        <Route path="/terms/trainee" element={<TraineeTermsPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="/acceptable-use" element={<AcceptableUsePage />} />
        <Route path="/credits" element={<CreditsPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/" element={<HomePage />} />
          <Route path="/home/attention" element={<AttentionViewPage />} />
          <Route path="/home/renewals" element={<RenewalsViewPage />} />
          <Route path="/home/asks" element={<AsksViewPage />} />
          <Route path="/home/getting-started" element={<GettingStartedViewPage />} />
          <Route path="/home/re-engage" element={<ReengageViewPage />} />
          <Route path="/home/noted" element={<NotedViewPage />} />
          <Route path="/exceptions/:exceptionId" element={<ExceptionDetailPage />} />
          <Route path="/checkins" element={<CheckinsPage />} />
          <Route path="/links/resolve" element={<GoResolverPage />} />
          <Route
            path="/clients/:relationshipId/plan/:planId/versions/:versionId/edit"
            element={<PlanBuilderPage />}
          />
          <Route path="/templates/*" element={<TemplatesHub />} />
          <Route path="/library" element={<Navigate to="/templates/libraries/exercises" replace />} />
          <Route path="/library/exercises/:id" element={<ExerciseDetailPage />} />
          <Route path="/clients" element={<ClientsPage />} />
          <Route path="/clients/add" element={<AddClientPage />} />
          <Route path="/clients/new" element={<Navigate to="/clients/add" replace />} />
          <Route path="/invitations/:invitationId" element={<PendingInvitationPage />} />
          <Route path="/settings/help" element={<HelpPage />} />
          <Route path="/settings/help/:topic" element={<HelpTopicPage />} />
          <Route path="/settings" element={<SettingsLayout />}>
            <Route index element={<Navigate to="profile" replace />} />
            <Route path="profile" element={<ProfileSettingsPage />} />
            <Route path="notifications" element={<NotificationSettingsPage />} />
            <Route path="business" element={<BusinessPackagesPage />} />
            <Route path="ended" element={<EndedClientsSettingsPage />} />
            <Route path="defaults" element={<CoachingDefaultsPage />} />
            <Route path="units" element={<UnitsLanguagePage />} />
            <Route path="ai" element={<McpSettingsPage />} />
            <Route path="privacy" element={<PrivacyDataPage />} />
          </Route>
          <Route
            path="/clients/:relationshipId"
            element={<ClientWorkspaceLayout />}
          >
            <Route index element={<ClientOverviewPage />} />
            <Route path="overview" element={<ClientOverviewPage />} />
            <Route path="plan" element={<ClientPlanPage />} />
            <Route path="activity" element={<ClientActivityPage />} />
            <Route path="progress" element={<ClientProgressPage />} />
            <Route path="check-ins" element={<ClientCheckinsPage />} />
            <Route path="check-ins/:checkinId" element={<CheckinReviewPage />} />
            <Route path="history" element={<ClientHistoryPage />} />
            {/* D-W13-15: the old pages are Settings tab sections now. */}
            <Route path="onboarding" element={<ClientSettingsRedirect section="onboarding" />} />
            <Route path="configure" element={<ClientSettingsRedirect section="coaching" />} />
            <Route path="settings" element={<ClientSettingsPage />} />
            <Route path="log-workout" element={<LogWorkoutCreateRoute />} />
            <Route path="log-workout/:assignmentId" element={<LogWorkoutCreateRoute />} />
            <Route path="workouts/:executionId/edit" element={<LogWorkoutEditRoute />} />
            <Route path="log-entry/*" element={<LogEntryRoutes />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AuthProvider>
  );
}
