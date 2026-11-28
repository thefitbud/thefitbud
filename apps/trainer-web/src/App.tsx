import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { CodeSignInPage } from "./auth/CodeSignInPage";
import { ForgotPasswordPage } from "./auth/ForgotPasswordPage";
import { SetPasswordPage } from "./auth/SetPasswordPage";
import { SignInPage } from "./auth/SignInPage";
import { RequireAuth } from "./layout/RequireAuth";
import { AddClientPage } from "./pages/AddClientPage";
import { CheckinReviewPage } from "./pages/CheckinReviewPage";
import { CheckinsPage } from "./pages/CheckinsPage";
import { ClientActivityPage } from "./pages/ClientActivityPage";
import { ClientCheckinsPage } from "./pages/ClientCheckinsPage";
import { ClientHistoryPage } from "./pages/ClientHistoryPage";
import { ClientOverviewPage } from "./pages/ClientOverviewPage";
import { ClientPlanPage } from "./pages/ClientPlanPage";
import { PlanBuilderPage } from "./pages/plan/PlanBuilderPage";
import { GoResolverPage } from "./pages/GoResolverPage";
import { LogEntryRoutes } from "./pages/log-entry/LogEntryRoutes";
import { LogWorkoutCreateRoute, LogWorkoutEditRoute } from "./pages/log-workout/LogWorkoutPage";
import { ClientSettingsPage } from "./pages/client-settings/ClientSettingsPage";
import { ClientSettingsRedirect } from "./pages/client-settings/SettingsRedirect";
import { ClientProgressPage } from "./pages/ClientProgressPage";
import { ClientWorkspaceLayout } from "./pages/ClientWorkspaceLayout";
import { ClientsPage } from "./pages/ClientsPage";
import { ExceptionDetailPage } from "./pages/ExceptionDetailPage";
import { HomePage } from "./pages/HomePage";
import { AsksViewPage } from "./pages/home-views/AsksViewPage";
import { AttentionViewPage } from "./pages/home-views/AttentionViewPage";
import { RenewalsViewPage } from "./pages/home-views/RenewalsViewPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PendingInvitationPage } from "./pages/PendingInvitationPage";
import { TemplatesHub } from "./pages/TemplatesHub";
import { ExerciseDetailPage } from "./pages/library/ExerciseDetailPage";
import { WelcomePage } from "./pages/WelcomePage";
import { BusinessPackagesPage } from "./pages/settings/BusinessPackagesPage";
import { EndedClientsSettingsPage } from "./pages/settings/EndedClientsSettingsPage";
import { NotificationSettingsPage } from "./pages/settings/NotificationSettingsPage";
import { ProfileSettingsPage } from "./pages/settings/ProfileSettingsPage";
import { PrivacyDataPage } from "./pages/settings/PrivacyDataPage";
import { SettingsHelpPage } from "./pages/settings/SettingsHelpPage";
import { SettingsLayout } from "./pages/settings/SettingsLayout";
import { UnitsLanguagePage } from "./pages/settings/UnitsLanguagePage";
import { SpecimensPage } from "./pages/SpecimensPage";
import { DesignSystemPage } from "./pages/DesignSystemPage";
import {
  AcceptableUsePage,
  BetaTermsPage,
  CreditsPage,
  HealthPage,
  PrivacyPage,
  TermsPage,
  TraineeTermsPage,
  TrainerTermsPage,
} from "./pages/legal/LegalPage";

export function App() {
  return (
    <AuthProvider>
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
        <Route path="/beta" element={<BetaTermsPage />} />
        <Route path="/credits" element={<CreditsPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/" element={<HomePage />} />
          <Route path="/home/attention" element={<AttentionViewPage />} />
          <Route path="/home/renewals" element={<RenewalsViewPage />} />
          <Route path="/home/asks" element={<AsksViewPage />} />
          <Route path="/exceptions/:exceptionId" element={<ExceptionDetailPage />} />
          <Route path="/checkins" element={<CheckinsPage />} />
          <Route path="/links/resolve" element={<GoResolverPage />} />
          <Route
            path="/clients/:relationshipId/plan/:planId/versions/:versionId/edit"
            element={<PlanBuilderPage />}
          />
          <Route path="/templates/*" element={<TemplatesHub />} />
          <Route path="/library/exercises/:id" element={<ExerciseDetailPage />} />
          <Route path="/clients" element={<ClientsPage />} />
          <Route path="/clients/add" element={<AddClientPage />} />
          <Route path="/clients/new" element={<Navigate to="/clients/add" replace />} />
          <Route path="/invitations/:invitationId" element={<PendingInvitationPage />} />
          <Route path="/settings" element={<SettingsLayout />}>
            <Route index element={<Navigate to="profile" replace />} />
            <Route path="profile" element={<ProfileSettingsPage />} />
            <Route path="notifications" element={<NotificationSettingsPage />} />
            <Route path="business" element={<BusinessPackagesPage />} />
            <Route path="ended" element={<EndedClientsSettingsPage />} />
            <Route path="units" element={<UnitsLanguagePage />} />
            <Route path="help" element={<SettingsHelpPage />} />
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
