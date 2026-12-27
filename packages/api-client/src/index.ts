import { z } from "zod";
import { queryString } from "./query-string.js";
import {
  ApiClientError,
  toApiClientError,
} from "./errors.js";
export {
  ApiClientError,
  UserSafeError,
  toApiClientError,
  userFacingError,
  userFacingMessage,
  isTechnicalErrorMessage,
  isNetworkFailure,
  API_CLIENT_UNKNOWN_MESSAGE,
  USER_FACING_OFFLINE,
  USER_FACING_SERVER,
  USER_FACING_GENERIC,
  type UserFacingError,
  type UserFacingErrorAction,
  type UserFacingErrorOptions,
} from "./errors.js";
import {
  acceptInvitationRequestSchema,
  agreeToLegalRequestSchema,
  agreeToLegalResponseSchema,
  authOtpStartRequestSchema,
  authOtpStartResponseSchema,
  authOtpVerifyRequestSchema,
  authRefreshRequestSchema,
  authRefreshResponseSchema,
  authOtpVerifyResponseSchema,
  acceptInvitationResponseSchema,
  acceptInvitationWithTokenResponseSchema,
  activateConfigurationRequestSchema,
  coachingConfigurationSchema,
  configureConfigurationRequestSchema,
  copyConfigurationDraftRequestSchema,
  createInvitationRequestSchema,
  createInvitationResponseSchema,
  createOnboardingReviewRequestSchema,
  createOnboardingReviewResponseSchema,
  acknowledgeExceptionRequestSchema,
  undoExceptionAcknowledgeRequestSchema,
  attentionFeedResponseSchema,
  createInterventionRequestSchema,
  createPlanDraftFromVersionRequestSchema,
  createPlanRequestSchema,
  createPlanResponseSchema,
  applyPlanTemplateRequestSchema,
  applyPlanTemplateResponseSchema,
  createPlanTemplateFromVersionRequestSchema,
  createPlanTemplateRequestSchema,
  createExerciseLibraryItemRequestSchema,
  createFoodLibraryItemRequestSchema,
  createWebSessionRequestSchema,
  createWebSessionResponseSchema,
  effectivePlanResponseSchema,
  evaluateExceptionsResponseSchema,
  exceptionDetailSchema,
  exceptionListResponseSchema,
  exceptionSchema,
  clientDirectoryListResponseSchema,
  exerciseLibraryItemSchema,
  exerciseLibraryAlternativesResponseSchema,
  exerciseLibraryDetailResponseSchema,
  exerciseLibraryListResponseSchema,
  foodLibraryItemSchema,
  foodLibraryListResponseSchema,
  clientWorkspaceSchema,
  configResponseSchema,
  healthResponseSchema,
  historyListResponseSchema,
  workspaceActivityListResponseSchema,
  createOnboardingFormTemplateRequestSchema,
  createOnboardingFormTemplateVersionRequestSchema,
  forkOnboardingFormTemplateRequestSchema,
  forkPlanTemplateRequestSchema,
  onboardingFormResponseSchema,
  onboardingFormTemplateDetailSchema,
  onboardingFormTemplateListResponseSchema,
  onboardingFormVersionSchema,
  invitationListResponseSchema,
  invitationSchema,
  interventionListResponseSchema,
  interventionSchema,
  meResponseSchema,
  traineeProfileSchema,
  updateTraineeProfileRequestSchema,
  acknowledgePlanConsistencyRequestSchema,
  planConsistencyResponseSchema,
  planListResponseSchema,
  planTemplateListResponseSchema,
  planTemplateSchema,
  planVersionSchema,
  planWithVersionsSchema,
  publishPlanRequestSchema,
  resolveExceptionRequestSchema,
  relationshipListResponseSchema,
  coachingRelationshipSchema,
  saveConfigurationDraftRequestSchema,
  saveOnboardingDraftRequestSchema,
  saveSubscriptionRequestSchema,
  submitOnboardingRequestSchema,
  subscriptionAttentionResponseSchema,
  subscriptionSchema,
  syncPullResponseSchema,
  syncPushRequestSchema,
  syncPushResponseSchema,
  evaluateRemindersResponseSchema,
  nudgeActivityRequestSchema,
  nudgeActivityResponseSchema,
  notificationListResponseSchema,
  notificationPreferencesSchema,
  registerDeviceTokenRequestSchema,
  registerDeviceTokenResponseSchema,
  reminderRulesResponseSchema,
  updateReminderRulesRequestSchema,
  updateNotificationPreferencesRequestSchema,
  updatePlanTemplateRequestSchema,
  updateExerciseLibraryItemRequestSchema,
  updateFoodLibraryItemRequestSchema,
  realtimeEventSchema,
  realtimeSubscriptionTargetSchema,
  relationshipRealtimePath,
  updatePlanDraftRequestSchema,
  completeSetRequestSchema,
  completeWorkoutRequestSchema,
  assignPreferredCheckinFormRequestSchema,
  assignPreferredCheckinFormResponseSchema,
  checkinFormTemplateDetailSchema,
  checkinFormTemplateListResponseSchema,
  checkinFormVersionSchema,
  checkinListResponseSchema,
  checkinReviewContextSchema,
  checkinSchema,
  createCheckinFormTemplateRequestSchema,
  createCheckinFormTemplateVersionRequestSchema,
  forkCheckinFormTemplateRequestSchema,
  confirmMealRequestSchema,
  createTrainerNoteRequestSchema,
  deleteTrainerNoteResponseSchema,
  createMeasurementRequestSchema,
  createProgressEntryRequestSchema,
  createUploadTargetRequestSchema,
  createUploadTargetResponseSchema,
  deviateMealRequestSchema,
  downloadTargetResponseSchema,
  generateMealAssignmentsRequestSchema,
  generateMealAssignmentsResponseSchema,
  generateWorkoutAssignmentsRequestSchema,
  generateWorkoutAssignmentsResponseSchema,
  mealAssignmentListResponseSchema,
  mealAssignmentSchema,
  mealComplianceSchema,
  mealComplianceSummaryResponseSchema,
  measurementListResponseSchema,
  measurementSchema,
  mediaAssetSchema,
  progressEntryListResponseSchema,
  progressEntrySchema,
  progressSummarySchema,
  recordCheckinReviewRequestSchema,
  saveCheckinDraftRequestSchema,
  scheduleCheckinRequestSchema,
  scheduleCheckinResponseSchema,
  scheduleNextCheckinRequestSchema,
  skipMealRequestSchema,
  submitCheckinRequestSchema,
  trainerCheckinInboxResponseSchema,
  trainerNoteListResponseSchema,
  trainerNoteSchema,
  workoutAdherenceResponseSchema,
  workoutAssignmentListResponseSchema,
  workoutAssignmentSchema,
  workoutExecutionSchema,
  type AuthOtpStartRequest,
  type AuthOtpStartResponse,
  type AuthOtpVerifyRequest,
  type AuthOtpVerifyResponse,
  type AuthRefreshResponse,
  type AcceptInvitationRequest,
  type AgreeToLegalRequest,
  type AgreeToLegalResponse,
  type AcceptInvitationResponse,
  type AcceptInvitationWithTokenResponse,
  type AcknowledgeExceptionRequest,
  type ActivateConfigurationRequest,
  type AttentionFeedResponse,
  type CoachingConfiguration,
  type CoachingRelationship,
  type Checkin,
  type CheckinListResponse,
  type CheckinReviewContext,
  type CompleteSetRequest,
  type CompleteWorkoutRequest,
  type ConfirmMealRequest,
  type CheckinFormTemplateDetail,
  type CheckinFormTemplateListResponse,
  type CheckinFormVersion,
  type ConfigureConfigurationRequest,
  type CopyConfigurationDraftRequest,
  type CreateCheckinFormTemplateRequest,
  type CreateCheckinFormTemplateVersionRequest,
  type ForkCheckinFormTemplateRequest,
  type CreateInterventionRequest,
  type CreateInvitationRequest,
  type CreateInvitationResponse,
  type CreateMeasurementRequest,
  type CreateOnboardingReviewRequest,
  type CreateOnboardingReviewResponse,
  type CreatePlanDraftFromVersionRequest,
  type CreatePlanRequest,
  type CreatePlanResponse,
  type ApplyPlanTemplateRequest,
  type ApplyPlanTemplateResponse,
  type CreatePlanTemplateFromVersionRequest,
  type CreatePlanTemplateRequest,
  type CreateExerciseLibraryItemRequest,
  type CreateFoodLibraryItemRequest,
  type CreateProgressEntryRequest,
  type CreateTrainerNoteRequest,
  type DeleteTrainerNoteResponse,
  type CreateUploadTargetRequest,
  type CreateUploadTargetResponse,
  type CreateWebSessionRequest,
  type CreateWebSessionResponse,
  type DeviateMealRequest,
  type DownloadTargetResponse,
  type EffectivePlanResponse,
  type EvaluateExceptionsResponse,
  type Exception,
  type ExceptionDetail,
  type ExceptionListResponse,
  type AdherenceState,
  type ClientDirectoryListResponse,
  type ExerciseDifficulty,
  type ExerciseLibraryItem,
  type ExerciseLibraryAlternativesResponse,
  type ExerciseLibraryDetailResponse,
  type ExerciseLibraryListResponse,
  type FoodLibraryItem,
  type FoodLibraryListResponse,
  type GenerateMealAssignmentsRequest,
  type GenerateMealAssignmentsResponse,
  type GenerateWorkoutAssignmentsRequest,
  type GenerateWorkoutAssignmentsResponse,
  type ClientWorkspace,
  type HistoryItemKind,
  type HistoryListResponse,
  type PlanVersionStatus,
  type WorkspaceActivityListResponse,
  type WorkspaceActivityType,
  type HealthResponse,
  type CreateOnboardingFormTemplateRequest,
  type CreateOnboardingFormTemplateVersionRequest,
  type ForkOnboardingFormTemplateRequest,
  type ForkPlanTemplateRequest,
  type OnboardingStatus,
  type OnboardingFormResponse,
  type OnboardingFormTemplateDetail,
  type OnboardingFormTemplateListResponse,
  type OnboardingFormVersion,
  type Intervention,
  type InterventionListResponse,
  type Invitation,
  type InvitationListResponse,
  type MealAssignment,
  type MealAssignmentListResponse,
  type MealCompliance,
  type MealComplianceSummaryResponse,
  type Measurement,
  type MeasurementListResponse,
  type MediaAsset,
  type MeResponse,
  type AcknowledgePlanConsistencyRequest,
  type PlanConsistencyResponse,
  type PlanListResponse,
  type PlanTemplate,
  type PlanTemplateListResponse,
  type PlanVersion,
  type PlanWithVersions,
  type ProgressEntry,
  type ProgressEntryListResponse,
  type ProgressSummary,
  type PublishPlanRequest,
  type RecordCheckinReviewRequest,
  type RelationshipListResponse,
  type ResolveExceptionRequest,
  type SaveCheckinDraftRequest,
  type SaveConfigurationDraftRequest,
  type SaveOnboardingDraftRequest,
  type SaveSubscriptionRequest,
  type AssignPreferredCheckinFormRequest,
  type AssignPreferredCheckinFormResponse,
  type ScheduleCheckinRequest,
  type ScheduleCheckinResponse,
  type ScheduleNextCheckinRequest,
  type SkipMealRequest,
  type SubmitCheckinRequest,
  type SubmitOnboardingRequest,
  type Subscription,
  type SubscriptionAttentionResponse,
  type SyncPullResponse,
  type SyncPushRequest,
  type SyncPushResponse,
  type EvaluateRemindersResponse,
  type NudgeActivityRequest,
  type NudgeActivityResponse,
  type NotificationListResponse,
  type NotificationPreferences,
  type RegisterDeviceTokenRequest,
  type RegisterDeviceTokenResponse,
  type ReminderRulesResponse,
  type UpdateReminderRulesRequest,
  type UpdateNotificationPreferencesRequest,
  type RealtimeEvent,
  type RealtimeSubscriptionTarget,
  type TraineeProfile,
  type UpdateTraineeProfileRequest,
  type TrainerCheckinInboxResponse,
  type TrainerCheckinInboxSegment,
  type TrainerNote,
  type TrainerNoteListResponse,
  type UpdateExerciseLibraryItemRequest,
  type UpdateFoodLibraryItemRequest,
  type UpdatePlanDraftRequest,
  type UpdatePlanTemplateRequest,
  type WorkoutAdherenceResponse,
  type WorkoutAssignment,
  type WorkoutAssignmentListResponse,
  type WorkoutExecution,
} from "@fitbud/contracts";

export type ApiClientOptions = {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  getIdempotencyKey?: () => string | null | Promise<string | null>;
  getSelectedRole?: () => string | null | Promise<string | null>;
  fetch?: typeof fetch;
  /**
   * Called when an authenticated request gets HTTP 401. Return a fresh access
   * token to retry that request once, or null to give up. Concurrent 401s share
   * one in-flight call. Leave unset to keep the old behavior (no retry).
   */
  refreshAccessToken?: () => Promise<string | null>;
};

export class FitBudApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: ApiClientOptions["getAccessToken"];
  private readonly getIdempotencyKey?: ApiClientOptions["getIdempotencyKey"];
  private readonly getSelectedRole?: ApiClientOptions["getSelectedRole"];
  private readonly refreshAccessToken?: ApiClientOptions["refreshAccessToken"];
  private refreshInFlight: Promise<string | null> | null = null;
  private readonly fetchImpl: typeof fetch;
  private configCache: { fetchedAt: number; value: import("@fitbud/contracts").ConfigResponse } | null =
    null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.getAccessToken = options.getAccessToken;
    this.getIdempotencyKey = options.getIdempotencyKey;
    this.getSelectedRole = options.getSelectedRole;
    this.refreshAccessToken = options.refreshAccessToken;
    // Bind to globalThis so calling `this.fetchImpl(...)` does not throw Illegal invocation.
    this.fetchImpl =
      options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async health(): Promise<HealthResponse> {
    return this.request("GET", "/health", healthResponseSchema);
  }

  /** Public feature flags; cached for 1 hour unless `force` is true. */
  async getConfig(force = false): Promise<import("@fitbud/contracts").ConfigResponse> {
    const ttlMs = 60 * 60 * 1000;
    if (
      !force &&
      this.configCache &&
      Date.now() - this.configCache.fetchedAt < ttlMs
    ) {
      return this.configCache.value;
    }
    const value = await this.request("GET", "/config", configResponseSchema);
    this.configCache = { fetchedAt: Date.now(), value };
    return value;
  }

  async me(): Promise<MeResponse> {
    return this.request("GET", "/me", meResponseSchema, { auth: true });
  }

  /** Records the document versions this person agreed to. Safe to repeat. */
  async agreeToLegal(body: AgreeToLegalRequest): Promise<AgreeToLegalResponse> {
    return this.request("POST", "/me/agreements", agreeToLegalResponseSchema, {
      auth: true,
      body: agreeToLegalRequestSchema.parse(body),
    });
  }

  async createWebSession(
    body: CreateWebSessionRequest,
  ): Promise<CreateWebSessionResponse> {
    const parsed = createWebSessionRequestSchema.parse(body);
    return this.request(
      "POST",
      "/auth/session",
      createWebSessionResponseSchema,
      { body: parsed },
    );
  }

  /** Exchange a refresh token for a new ID token (Firebase mode only). */
  async refreshAuth(refreshToken: string): Promise<AuthRefreshResponse> {
    const parsed = authRefreshRequestSchema.safeParse({ refreshToken });
    if (!parsed.success) {
      // Never echo the token back in an error.
      throw new ApiClientError({
        code: "VALIDATION_ERROR",
        message: "Refresh token is missing or malformed.",
        requestId: "client",
        status: 400,
      });
    }
    return this.request("POST", "/auth/refresh", authRefreshResponseSchema, {
      body: parsed.data,
    });
  }

  async endWebSession(): Promise<void> {
    await this.request("DELETE", "/auth/session", undefined, { auth: true });
  }

  async startOtp(body: AuthOtpStartRequest): Promise<AuthOtpStartResponse> {
    const parsed = authOtpStartRequestSchema.parse(body);
    return this.request("POST", "/auth/otp/start", authOtpStartResponseSchema, {
      body: parsed,
    });
  }

  async verifyOtp(body: AuthOtpVerifyRequest): Promise<AuthOtpVerifyResponse> {
    const parsed = authOtpVerifyRequestSchema.parse(body);
    return this.request("POST", "/auth/otp/verify", authOtpVerifyResponseSchema, {
      body: parsed,
    });
  }

  async createInvitation(
    body: CreateInvitationRequest,
    idempotencyKey: string,
  ): Promise<CreateInvitationResponse> {
    const parsed = createInvitationRequestSchema.parse(body);
    return this.request(
      "POST",
      "/invitations",
      createInvitationResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listInvitations(query?: {
    cursor?: string;
    limit?: number;
  }): Promise<InvitationListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/invitations${suffix}`,
      invitationListResponseSchema,
      { auth: true },
    );
  }

  async getInvitation(invitationId: string): Promise<Invitation> {
    return this.request(
      "GET",
      `/invitations/${invitationId}`,
      invitationSchema,
      { auth: true },
    );
  }

  async reissueInvitation(
    invitationId: string,
  ): Promise<CreateInvitationResponse> {
    return this.request(
      "POST",
      `/invitations/${encodeURIComponent(invitationId)}/reissue`,
      createInvitationResponseSchema,
      { auth: true },
    );
  }

  async revokeInvitation(invitationId: string): Promise<Invitation> {
    return this.request(
      "POST",
      `/invitations/${encodeURIComponent(invitationId)}/revoke`,
      invitationSchema,
      { auth: true },
    );
  }

  async cancelReactivation(relationshipId: string): Promise<{ status: "cancelled" }> {
    return this.request(
      "POST",
      `/relationships/${encodeURIComponent(relationshipId)}/reactivate/cancel`,
      z.object({ status: z.literal("cancelled") }),
      { auth: true },
    );
  }

  async confirmReactivation(
    relationshipId: string,
  ): Promise<CoachingRelationship> {
    return this.request(
      "POST",
      `/relationships/${encodeURIComponent(relationshipId)}/reactivate/confirm`,
      coachingRelationshipSchema,
      { auth: true },
    );
  }

  async acceptInvitation(
    body: AcceptInvitationRequest,
  ): Promise<AcceptInvitationResponse | AcceptInvitationWithTokenResponse> {
    const parsed = acceptInvitationRequestSchema.parse(body);
    // New accounts accept with password + otpProof (no session yet).
    // Returning trainees accept while authenticated.
    const needsSession = !(parsed.password && parsed.otpProof);
    const unionSchema = {
      parse: (value: unknown) => {
        const withToken = acceptInvitationWithTokenResponseSchema.safeParse(value);
        if (withToken.success) return withToken.data;
        return acceptInvitationResponseSchema.parse(value);
      },
    };
    return this.request("POST", "/invitations/accept", unionSchema, {
      auth: needsSession,
      body: parsed,
    });
  }

  async listRelationships(query?: {
    cursor?: string;
    limit?: number;
  }): Promise<RelationshipListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/relationships${suffix}`,
      relationshipListResponseSchema,
      { auth: true },
    );
  }

  async getRelationship(relationshipId: string): Promise<CoachingRelationship> {
    return this.request(
      "GET",
      `/relationships/${relationshipId}`,
      coachingRelationshipSchema,
      { auth: true },
    );
  }

  async getCurrentOnboardingForm(
    relationshipId?: string,
  ): Promise<OnboardingFormVersion> {
    const suffix = relationshipId
      ? `?relationshipId=${encodeURIComponent(relationshipId)}`
      : "";
    return this.request(
      "GET",
      `/onboarding/forms/current${suffix}`,
      onboardingFormVersionSchema,
      { auth: true },
    );
  }

  async getOnboardingResponse(
    relationshipId: string,
  ): Promise<OnboardingFormResponse> {
    return this.request(
      "GET",
      `/onboarding/relationships/${relationshipId}`,
      onboardingFormResponseSchema,
      { auth: true },
    );
  }

  async saveOnboardingDraft(
    relationshipId: string,
    body: SaveOnboardingDraftRequest,
  ): Promise<OnboardingFormResponse> {
    const parsed = saveOnboardingDraftRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/onboarding/relationships/${relationshipId}/draft`,
      onboardingFormResponseSchema,
      { auth: true, body: parsed },
    );
  }

  async submitOnboarding(
    relationshipId: string,
    body: SubmitOnboardingRequest,
    idempotencyKey: string,
  ): Promise<OnboardingFormResponse> {
    const parsed = submitOnboardingRequestSchema.parse(body);
    return this.request(
      "POST",
      `/onboarding/relationships/${relationshipId}/submit`,
      onboardingFormResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listOnboardingFormTemplates(query?: {
    cursor?: string;
    limit?: number;
  }): Promise<OnboardingFormTemplateListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/onboarding/form-templates${suffix}`,
      onboardingFormTemplateListResponseSchema,
      { auth: true },
    );
  }

  async getOnboardingFormTemplate(
    templateId: string,
  ): Promise<OnboardingFormTemplateDetail> {
    return this.request(
      "GET",
      `/onboarding/form-templates/${templateId}`,
      onboardingFormTemplateDetailSchema,
      { auth: true },
    );
  }

  async createOnboardingFormTemplate(
    body: CreateOnboardingFormTemplateRequest,
    idempotencyKey: string,
  ): Promise<OnboardingFormTemplateDetail> {
    const parsed = createOnboardingFormTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      "/onboarding/form-templates",
      onboardingFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async forkOnboardingFormTemplate(
    templateId: string,
    body: ForkOnboardingFormTemplateRequest,
    idempotencyKey: string,
  ): Promise<OnboardingFormTemplateDetail> {
    const parsed = forkOnboardingFormTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      `/onboarding/form-templates/${templateId}/fork`,
      onboardingFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async createOnboardingFormTemplateVersion(
    templateId: string,
    body: CreateOnboardingFormTemplateVersionRequest,
    idempotencyKey: string,
  ): Promise<OnboardingFormTemplateDetail> {
    const parsed = createOnboardingFormTemplateVersionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/onboarding/form-templates/${templateId}/versions`,
      onboardingFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async reviewOnboarding(
    relationshipId: string,
    body: CreateOnboardingReviewRequest,
    idempotencyKey: string,
  ): Promise<CreateOnboardingReviewResponse> {
    const parsed = createOnboardingReviewRequestSchema.parse(body);
    return this.request(
      "POST",
      `/onboarding/relationships/${relationshipId}/review`,
      createOnboardingReviewResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getCoachingConfiguration(
    relationshipId: string,
  ): Promise<CoachingConfiguration>;
  async getCoachingConfiguration(
    relationshipId: string,
    options: { notFoundAsNull: true },
  ): Promise<CoachingConfiguration | null>;
  async getCoachingConfiguration(
    relationshipId: string,
    options?: { notFoundAsNull?: boolean },
  ): Promise<CoachingConfiguration | null> {
    return this.request(
      "GET",
      `/configurations/relationships/${relationshipId}`,
      options?.notFoundAsNull
        ? coachingConfigurationSchema.nullable()
        : coachingConfigurationSchema,
      { auth: true, notFoundAsNull: options?.notFoundAsNull === true },
    );
  }

  async saveConfigurationDraft(
    relationshipId: string,
    body: SaveConfigurationDraftRequest,
  ): Promise<CoachingConfiguration> {
    const parsed = saveConfigurationDraftRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/configurations/relationships/${relationshipId}/draft`,
      coachingConfigurationSchema,
      { auth: true, body: parsed },
    );
  }

  async copyConfigurationDraft(
    relationshipId: string,
    body: CopyConfigurationDraftRequest,
    idempotencyKey: string,
  ): Promise<CoachingConfiguration> {
    const parsed = copyConfigurationDraftRequestSchema.parse(body);
    return this.request(
      "POST",
      `/configurations/relationships/${relationshipId}/copy`,
      coachingConfigurationSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async configureConfiguration(
    relationshipId: string,
    body: ConfigureConfigurationRequest,
    idempotencyKey: string,
  ): Promise<CoachingConfiguration> {
    const parsed = configureConfigurationRequestSchema.parse(body);
    return this.request(
      "POST",
      `/configurations/relationships/${relationshipId}/configure`,
      coachingConfigurationSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async createConfigurationVersion(
    relationshipId: string,
    body: ActivateConfigurationRequest,
    idempotencyKey: string,
  ): Promise<CoachingConfiguration> {
    const parsed = activateConfigurationRequestSchema.parse(body);
    return this.request(
      "POST",
      `/configurations/relationships/${relationshipId}/versions`,
      coachingConfigurationSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getSubscription(relationshipId: string): Promise<Subscription>;
  async getSubscription(
    relationshipId: string,
    options: { notFoundAsNull: true },
  ): Promise<Subscription | null>;
  async getSubscription(
    relationshipId: string,
    options?: { notFoundAsNull?: boolean },
  ): Promise<Subscription | null> {
    return this.request(
      "GET",
      `/relationships/${relationshipId}/subscription`,
      options?.notFoundAsNull
        ? subscriptionSchema.nullable()
        : subscriptionSchema,
      { auth: true, notFoundAsNull: options?.notFoundAsNull === true },
    );
  }

  async saveSubscription(
    relationshipId: string,
    body: SaveSubscriptionRequest,
    idempotencyKey: string,
  ): Promise<Subscription> {
    const parsed = saveSubscriptionRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/relationships/${relationshipId}/subscription`,
      subscriptionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listSubscriptionAttention(): Promise<SubscriptionAttentionResponse> {
    return this.request(
      "GET",
      "/subscriptions/attention",
      subscriptionAttentionResponseSchema,
      { auth: true },
    );
  }

  async activateConfiguration(
    relationshipId: string,
    body: ActivateConfigurationRequest,
    idempotencyKey: string,
  ): Promise<CoachingConfiguration> {
    const parsed = activateConfigurationRequestSchema.parse(body);
    return this.request(
      "POST",
      `/configurations/relationships/${relationshipId}/activate`,
      coachingConfigurationSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  /**
   * Discards the open draft. Resolves to the active version that remains, or
   * null when there is none. Pass the draft's recordVersion so a draft changed
   * elsewhere is not discarded (409 CONFIGURATION_VERSION_CONFLICT).
   */
  async discardConfigurationDraft(
    relationshipId: string,
    input?: { expectedVersion: number },
  ): Promise<CoachingConfiguration | null> {
    const query =
      input === undefined ? "" : `?expectedVersion=${input.expectedVersion}`;
    return this.request(
      "DELETE",
      `/configurations/relationships/${relationshipId}/draft${query}`,
      coachingConfigurationSchema.nullable(),
      { auth: true },
    );
  }

  async listPlans(
    relationshipId: string,
    query?: {
      cursor?: string;
      limit?: number;
      versionStatus?: PlanVersionStatus;
      effectiveFrom?: string;
      effectiveTo?: string;
    },
  ): Promise<PlanListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.versionStatus) params.set("versionStatus", query.versionStatus);
    if (query?.effectiveFrom) params.set("effectiveFrom", query.effectiveFrom);
    if (query?.effectiveTo) params.set("effectiveTo", query.effectiveTo);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/plans/relationships/${relationshipId}${suffix}`,
      planListResponseSchema,
      { auth: true },
    );
  }

  async getEffectivePlan(
    relationshipId: string,
  ): Promise<EffectivePlanResponse> {
    return this.request(
      "GET",
      `/plans/relationships/${relationshipId}/effective`,
      effectivePlanResponseSchema,
      { auth: true },
    );
  }

  async createPlan(
    relationshipId: string,
    body: CreatePlanRequest,
    idempotencyKey: string,
  ): Promise<CreatePlanResponse> {
    const parsed = createPlanRequestSchema.parse(body);
    return this.request(
      "POST",
      `/plans/relationships/${relationshipId}`,
      createPlanResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getPlan(planId: string): Promise<PlanWithVersions> {
    return this.request("GET", `/plans/${planId}`, planWithVersionsSchema, {
      auth: true,
    });
  }

  async getPlanVersion(
    planId: string,
    versionId: string,
  ): Promise<PlanVersion> {
    return this.request(
      "GET",
      `/plans/${planId}/versions/${versionId}`,
      planVersionSchema,
      { auth: true },
    );
  }

  async updatePlanDraft(
    planId: string,
    versionId: string,
    body: UpdatePlanDraftRequest,
  ): Promise<PlanVersion> {
    const parsed = updatePlanDraftRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/plans/${planId}/versions/${versionId}`,
      planVersionSchema,
      { auth: true, body: parsed },
    );
  }

  async discardPlanDraft(planId: string, versionId: string): Promise<void> {
    await this.request(
      "DELETE",
      `/plans/${planId}/versions/${versionId}`,
      undefined,
      { auth: true },
    );
  }

  async previewPlanVersion(
    planId: string,
    versionId: string,
  ): Promise<PlanVersion> {
    return this.request(
      "POST",
      `/plans/${planId}/versions/${versionId}/preview`,
      planVersionSchema,
      { auth: true, body: {} },
    );
  }

  async publishPlanVersion(
    planId: string,
    versionId: string,
    body: PublishPlanRequest,
    idempotencyKey: string,
  ): Promise<PlanVersion> {
    const parsed = publishPlanRequestSchema.parse(body);
    return this.request(
      "POST",
      `/plans/${planId}/versions/${versionId}/publish`,
      planVersionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getPlanConsistency(
    planId: string,
    versionId: string,
  ): Promise<PlanConsistencyResponse> {
    return this.request(
      "GET",
      `/plans/${planId}/versions/${versionId}/consistency`,
      planConsistencyResponseSchema,
      { auth: true },
    );
  }

  async acknowledgePlanConsistency(
    planId: string,
    versionId: string,
    body: AcknowledgePlanConsistencyRequest,
  ): Promise<PlanConsistencyResponse> {
    const parsed = acknowledgePlanConsistencyRequestSchema.parse(body);
    return this.request(
      "POST",
      `/plans/${planId}/versions/${versionId}/consistency-acknowledgement`,
      planConsistencyResponseSchema,
      { auth: true, body: parsed },
    );
  }

  async createPlanDraftFromVersion(
    planId: string,
    body: CreatePlanDraftFromVersionRequest,
    idempotencyKey: string,
  ): Promise<PlanVersion> {
    const parsed = createPlanDraftFromVersionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/plans/${planId}/versions`,
      planVersionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async applyPlanTemplate(
    relationshipId: string,
    body: ApplyPlanTemplateRequest,
    idempotencyKey: string,
  ): Promise<ApplyPlanTemplateResponse> {
    const parsed = applyPlanTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      `/plans/relationships/${relationshipId}/from-template`,
      applyPlanTemplateResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listPlanTemplates(query?: {
    cursor?: string;
    limit?: number;
    scope?: "all" | "bases" | "mine";
    templateType?: string;
    q?: string;
  }): Promise<PlanTemplateListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.scope) params.set("scope", query.scope);
    if (query?.templateType) params.set("templateType", query.templateType);
    if (query?.q) params.set("q", query.q);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/templates${suffix}`,
      planTemplateListResponseSchema,
      { auth: true },
    );
  }

  async getPlanTemplate(templateId: string): Promise<PlanTemplate> {
    return this.request(
      "GET",
      `/templates/${templateId}`,
      planTemplateSchema,
      { auth: true },
    );
  }

  async createPlanTemplate(
    body: CreatePlanTemplateRequest,
    idempotencyKey: string,
  ): Promise<PlanTemplate> {
    const parsed = createPlanTemplateRequestSchema.parse(body);
    return this.request("POST", "/templates", planTemplateSchema, {
      auth: true,
      body: parsed,
      idempotencyKey,
    });
  }

  async createPlanTemplateFromVersion(
    body: CreatePlanTemplateFromVersionRequest,
    idempotencyKey: string,
  ): Promise<PlanTemplate> {
    const parsed = createPlanTemplateFromVersionRequestSchema.parse(body);
    return this.request(
      "POST",
      "/templates/from-plan-version",
      planTemplateSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async updatePlanTemplate(
    templateId: string,
    body: UpdatePlanTemplateRequest,
  ): Promise<PlanTemplate> {
    const parsed = updatePlanTemplateRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/templates/${templateId}`,
      planTemplateSchema,
      { auth: true, body: parsed },
    );
  }

  async forkPlanTemplate(
    templateId: string,
    body: ForkPlanTemplateRequest,
    idempotencyKey: string,
  ): Promise<PlanTemplate> {
    const parsed = forkPlanTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      `/templates/${templateId}/fork`,
      planTemplateSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async deleteCheckinFormTemplate(templateId: string): Promise<void> {
    await this.request("DELETE", `/checkins/form-templates/${templateId}`, undefined, {
      auth: true,
    });
  }

  async deleteOnboardingFormTemplate(templateId: string): Promise<void> {
    await this.request("DELETE", `/onboarding/form-templates/${templateId}`, undefined, {
      auth: true,
    });
  }

  async deletePlanTemplate(templateId: string): Promise<void> {
    await this.request("DELETE", `/templates/${templateId}`, undefined, {
      auth: true,
    });
  }

  async listClients(query?: {
    q?: string;
    status?: OnboardingStatus[];
    adherenceState?: AdherenceState[];
    goal?: string[];
    renewal?: Array<"upcoming" | "due" | "expired">;
    updates?: boolean;
    paused?: boolean;
    sort?: "name" | "checkin";
    cursor?: string;
    limit?: number;
  }): Promise<ClientDirectoryListResponse> {
    const params = new URLSearchParams();
    if (query?.q) params.set("q", query.q);
    for (const status of query?.status ?? []) params.append("status", status);
    for (const state of query?.adherenceState ?? []) {
      params.append("adherenceState", state);
    }
    for (const goal of query?.goal ?? []) params.append("goal", goal);
    for (const renewal of query?.renewal ?? []) params.append("renewal", renewal);
    if (query?.updates) params.set("updates", "1");
    if (query?.paused) params.set("paused", "1");
    if (query?.sort) params.set("sort", query.sort);
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/clients${suffix}`,
      clientDirectoryListResponseSchema,
      { auth: true },
    );
  }

  async getTraineeProfile(): Promise<TraineeProfile> {
    return this.request("GET", "/me/trainee-profile", traineeProfileSchema, {
      auth: true,
    });
  }

  async updateTraineeProfile(
    body: UpdateTraineeProfileRequest,
  ): Promise<TraineeProfile> {
    const parsed = updateTraineeProfileRequestSchema.parse(body);
    return this.request("PUT", "/me/trainee-profile", traineeProfileSchema, {
      auth: true,
      body: parsed,
    });
  }

  async listExerciseLibrary(query?: {
    cursor?: string;
    limit?: number;
    q?: string;
    muscleGroup?: string;
    equipment?: string;
    difficulty?: ExerciseDifficulty;
    /** "suggested" lists own and `used` exercises first; ignored with `q`. */
    sort?: "suggested";
    used?: string[];
  }): Promise<ExerciseLibraryListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.q) params.set("q", query.q);
    if (query?.muscleGroup) params.set("muscleGroup", query.muscleGroup);
    if (query?.equipment) params.set("equipment", query.equipment);
    if (query?.difficulty) params.set("difficulty", query.difficulty);
    if (query?.sort) params.set("sort", query.sort);
    if (query?.used?.length) params.set("used", query.used.slice(0, 50).join(","));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/libraries/exercises${suffix}`,
      exerciseLibraryListResponseSchema,
      { auth: true },
    );
  }

  async getExerciseLibraryDetail(
    itemId: string,
  ): Promise<ExerciseLibraryDetailResponse> {
    return this.request(
      "GET",
      `/libraries/exercises/${encodeURIComponent(itemId)}`,
      exerciseLibraryDetailResponseSchema,
      { auth: true },
    );
  }

  async getExerciseAlternatives(
    itemId: string,
  ): Promise<ExerciseLibraryAlternativesResponse> {
    return this.request(
      "GET",
      `/libraries/exercises/${encodeURIComponent(itemId)}/alternatives`,
      exerciseLibraryAlternativesResponseSchema,
      { auth: true },
    );
  }

  async createExerciseLibraryItem(
    body: CreateExerciseLibraryItemRequest,
  ): Promise<ExerciseLibraryItem> {
    const parsed = createExerciseLibraryItemRequestSchema.parse(body);
    return this.request(
      "POST",
      "/libraries/exercises",
      exerciseLibraryItemSchema,
      { auth: true, body: parsed },
    );
  }

  async updateExerciseLibraryItem(
    itemId: string,
    body: UpdateExerciseLibraryItemRequest,
  ): Promise<ExerciseLibraryItem> {
    const parsed = updateExerciseLibraryItemRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/libraries/exercises/${itemId}`,
      exerciseLibraryItemSchema,
      { auth: true, body: parsed },
    );
  }

  async deleteExerciseLibraryItem(itemId: string): Promise<void> {
    await this.request(
      "DELETE",
      `/libraries/exercises/${itemId}`,
      undefined,
      { auth: true },
    );
  }

  async listFoodLibrary(query?: {
    cursor?: string;
    limit?: number;
    q?: string;
  }): Promise<FoodLibraryListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.q) params.set("q", query.q);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/libraries/foods${suffix}`,
      foodLibraryListResponseSchema,
      { auth: true },
    );
  }

  async createFoodLibraryItem(
    body: CreateFoodLibraryItemRequest,
  ): Promise<FoodLibraryItem> {
    const parsed = createFoodLibraryItemRequestSchema.parse(body);
    return this.request("POST", "/libraries/foods", foodLibraryItemSchema, {
      auth: true,
      body: parsed,
    });
  }

  async updateFoodLibraryItem(
    itemId: string,
    body: UpdateFoodLibraryItemRequest,
  ): Promise<FoodLibraryItem> {
    const parsed = updateFoodLibraryItemRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/libraries/foods/${itemId}`,
      foodLibraryItemSchema,
      { auth: true, body: parsed },
    );
  }

  async deleteFoodLibraryItem(itemId: string): Promise<void> {
    await this.request("DELETE", `/libraries/foods/${itemId}`, undefined, {
      auth: true,
    });
  }

  async listWorkoutAssignments(
    relationshipId: string,
    query?: { fromDate?: string; toDate?: string },
  ): Promise<WorkoutAssignmentListResponse> {
    const params = new URLSearchParams();
    if (query?.fromDate) params.set("fromDate", query.fromDate);
    if (query?.toDate) params.set("toDate", query.toDate);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/workouts/relationships/${relationshipId}/assignments${suffix}`,
      workoutAssignmentListResponseSchema,
      { auth: true },
    );
  }

  async generateWorkoutAssignments(
    relationshipId: string,
    body: GenerateWorkoutAssignmentsRequest,
    idempotencyKey: string,
  ): Promise<GenerateWorkoutAssignmentsResponse> {
    const parsed = generateWorkoutAssignmentsRequestSchema.parse(body);
    return this.request(
      "POST",
      `/workouts/relationships/${relationshipId}/assignments/generate`,
      generateWorkoutAssignmentsResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getWorkoutAdherence(
    relationshipId: string,
    query?: { fromDate?: string; toDate?: string },
  ): Promise<WorkoutAdherenceResponse> {
    const params = new URLSearchParams();
    if (query?.fromDate) params.set("fromDate", query.fromDate);
    if (query?.toDate) params.set("toDate", query.toDate);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/workouts/relationships/${relationshipId}/adherence${suffix}`,
      workoutAdherenceResponseSchema,
      { auth: true },
    );
  }

  async getWorkoutAssignment(assignmentId: string): Promise<WorkoutAssignment> {
    return this.request(
      "GET",
      `/workouts/assignments/${assignmentId}`,
      workoutAssignmentSchema,
      { auth: true },
    );
  }

  async startWorkout(
    assignmentId: string,
    idempotencyKey: string,
  ): Promise<WorkoutExecution> {
    return this.request(
      "POST",
      `/workouts/assignments/${assignmentId}/start`,
      workoutExecutionSchema,
      { auth: true, body: {}, idempotencyKey },
    );
  }

  async getWorkoutExecution(executionId: string): Promise<WorkoutExecution> {
    return this.request(
      "GET",
      `/workouts/executions/${executionId}`,
      workoutExecutionSchema,
      { auth: true },
    );
  }

  async pauseWorkout(executionId: string): Promise<WorkoutExecution> {
    return this.request(
      "POST",
      `/workouts/executions/${executionId}/pause`,
      workoutExecutionSchema,
      { auth: true, body: {} },
    );
  }

  async resumeWorkout(executionId: string): Promise<WorkoutExecution> {
    return this.request(
      "POST",
      `/workouts/executions/${executionId}/resume`,
      workoutExecutionSchema,
      { auth: true, body: {} },
    );
  }

  async completeWorkoutSet(
    executionId: string,
    setExecutionId: string,
    body: CompleteSetRequest = {},
  ): Promise<WorkoutExecution> {
    const parsed = completeSetRequestSchema.parse(body);
    return this.request(
      "POST",
      `/workouts/executions/${executionId}/sets/${setExecutionId}/complete`,
      workoutExecutionSchema,
      { auth: true, body: parsed },
    );
  }

  async skipWorkoutSet(
    executionId: string,
    setExecutionId: string,
  ): Promise<WorkoutExecution> {
    return this.request(
      "POST",
      `/workouts/executions/${executionId}/sets/${setExecutionId}/skip`,
      workoutExecutionSchema,
      { auth: true, body: {} },
    );
  }

  async completeWorkout(
    executionId: string,
    body: CompleteWorkoutRequest,
    idempotencyKey: string,
  ): Promise<WorkoutExecution> {
    const parsed = completeWorkoutRequestSchema.parse(body);
    return this.request(
      "POST",
      `/workouts/executions/${executionId}/complete`,
      workoutExecutionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async skipWorkoutAssignment(
    assignmentId: string,
    idempotencyKey: string,
  ): Promise<WorkoutExecution> {
    return this.request(
      "POST",
      `/workouts/assignments/${assignmentId}/skip`,
      workoutExecutionSchema,
      { auth: true, body: {}, idempotencyKey },
    );
  }

  async listMealAssignments(
    relationshipId: string,
    query?: { fromDate?: string; toDate?: string },
  ): Promise<MealAssignmentListResponse> {
    const params = new URLSearchParams();
    if (query?.fromDate) params.set("fromDate", query.fromDate);
    if (query?.toDate) params.set("toDate", query.toDate);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/meals/relationships/${relationshipId}/assignments${suffix}`,
      mealAssignmentListResponseSchema,
      { auth: true },
    );
  }

  async generateMealAssignments(
    relationshipId: string,
    body: GenerateMealAssignmentsRequest,
    idempotencyKey: string,
  ): Promise<GenerateMealAssignmentsResponse> {
    const parsed = generateMealAssignmentsRequestSchema.parse(body);
    return this.request(
      "POST",
      `/meals/relationships/${relationshipId}/assignments/generate`,
      generateMealAssignmentsResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getMealCompliance(
    relationshipId: string,
    query?: { fromDate?: string; toDate?: string },
  ): Promise<MealComplianceSummaryResponse> {
    const params = new URLSearchParams();
    if (query?.fromDate) params.set("fromDate", query.fromDate);
    if (query?.toDate) params.set("toDate", query.toDate);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/meals/relationships/${relationshipId}/compliance${suffix}`,
      mealComplianceSummaryResponseSchema,
      { auth: true },
    );
  }

  async getMealAssignment(assignmentId: string): Promise<MealAssignment> {
    return this.request(
      "GET",
      `/meals/assignments/${assignmentId}`,
      mealAssignmentSchema,
      { auth: true },
    );
  }

  async confirmMeal(
    assignmentId: string,
    body: ConfirmMealRequest,
    idempotencyKey: string,
  ): Promise<MealCompliance> {
    const parsed = confirmMealRequestSchema.parse(body);
    return this.request(
      "POST",
      `/meals/assignments/${assignmentId}/confirm`,
      mealComplianceSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async deviateMeal(
    assignmentId: string,
    body: DeviateMealRequest,
    idempotencyKey: string,
  ): Promise<MealCompliance> {
    const parsed = deviateMealRequestSchema.parse(body);
    return this.request(
      "POST",
      `/meals/assignments/${assignmentId}/deviate`,
      mealComplianceSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async skipMeal(
    assignmentId: string,
    body: SkipMealRequest,
    idempotencyKey: string,
  ): Promise<MealCompliance> {
    const parsed = skipMealRequestSchema.parse(body);
    return this.request(
      "POST",
      `/meals/assignments/${assignmentId}/skip`,
      mealComplianceSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listCheckins(
    relationshipId: string,
    query?: {
      fromDate?: string;
      toDate?: string;
      cursor?: string;
      limit?: number;
    },
  ): Promise<CheckinListResponse> {
    const params = new URLSearchParams();
    if (query?.fromDate) params.set("fromDate", query.fromDate);
    if (query?.toDate) params.set("toDate", query.toDate);
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/checkins/relationships/${relationshipId}${suffix}`,
      checkinListResponseSchema,
      { auth: true },
    );
  }

  /**
   * Z14-20: with no arguments, every due, overdue and submitted check-in
   * (`nextCursor: null`), as before. `segment` reads one Check-ins segment;
   * `limit`/`cursor` page it.
   */
  async listTrainerCheckinInbox(query?: {
    segment?: TrainerCheckinInboxSegment;
    limit?: number;
    cursor?: string;
  }): Promise<TrainerCheckinInboxResponse> {
    const params = new URLSearchParams();
    if (query?.segment) params.set("segment", query.segment);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.cursor) params.set("cursor", query.cursor);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/checkins/inbox${suffix}`,
      trainerCheckinInboxResponseSchema,
      { auth: true },
    );
  }

  async scheduleCheckin(
    relationshipId: string,
    body: ScheduleCheckinRequest,
    idempotencyKey: string,
  ): Promise<ScheduleCheckinResponse> {
    const parsed = scheduleCheckinRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/relationships/${relationshipId}/schedule`,
      scheduleCheckinResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async scheduleNextCheckin(
    relationshipId: string,
    body: ScheduleNextCheckinRequest,
    idempotencyKey: string,
  ): Promise<ScheduleCheckinResponse> {
    const parsed = scheduleNextCheckinRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/relationships/${relationshipId}/schedule-next`,
      scheduleCheckinResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async ensureDueCheckin(
    relationshipId: string,
    idempotencyKey: string,
  ): Promise<ScheduleCheckinResponse> {
    return this.request(
      "POST",
      `/checkins/relationships/${relationshipId}/ensure-due`,
      scheduleCheckinResponseSchema,
      { auth: true, body: {}, idempotencyKey },
    );
  }

  async assignPreferredCheckinForm(
    relationshipId: string,
    body: AssignPreferredCheckinFormRequest,
  ): Promise<AssignPreferredCheckinFormResponse> {
    const parsed = assignPreferredCheckinFormRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/checkins/relationships/${relationshipId}/preferred-form`,
      assignPreferredCheckinFormResponseSchema,
      { auth: true, body: parsed },
    );
  }

  async getCheckin(checkinId: string): Promise<Checkin> {
    return this.request("GET", `/checkins/${checkinId}`, checkinSchema, {
      auth: true,
    });
  }

  async saveCheckinDraft(
    checkinId: string,
    body: SaveCheckinDraftRequest,
  ): Promise<Checkin> {
    const parsed = saveCheckinDraftRequestSchema.parse(body);
    return this.request("PUT", `/checkins/${checkinId}/draft`, checkinSchema, {
      auth: true,
      body: parsed,
    });
  }

  async submitCheckin(
    checkinId: string,
    body: SubmitCheckinRequest,
    idempotencyKey: string,
  ): Promise<Checkin> {
    const parsed = submitCheckinRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/${checkinId}/submit`,
      checkinSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getCheckinReviewContext(
    checkinId: string,
  ): Promise<CheckinReviewContext> {
    return this.request(
      "GET",
      `/checkins/${checkinId}/review-context`,
      checkinReviewContextSchema,
      { auth: true },
    );
  }

  async getCheckinForm(checkinId: string): Promise<CheckinFormVersion> {
    return this.request(
      "GET",
      `/checkins/${checkinId}/form`,
      checkinFormVersionSchema,
      { auth: true },
    );
  }

  async listCheckinFormTemplates(query?: {
    cursor?: string;
    limit?: number;
    scope?: "all" | "bases" | "mine";
  }): Promise<CheckinFormTemplateListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.scope) params.set("scope", query.scope);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/checkins/form-templates${suffix}`,
      checkinFormTemplateListResponseSchema,
      { auth: true },
    );
  }

  async getCheckinFormTemplate(
    templateId: string,
  ): Promise<CheckinFormTemplateDetail> {
    return this.request(
      "GET",
      `/checkins/form-templates/${templateId}`,
      checkinFormTemplateDetailSchema,
      { auth: true },
    );
  }

  async createCheckinFormTemplate(
    body: CreateCheckinFormTemplateRequest,
    idempotencyKey: string,
  ): Promise<CheckinFormTemplateDetail> {
    const parsed = createCheckinFormTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      "/checkins/form-templates",
      checkinFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async forkCheckinFormTemplate(
    templateId: string,
    body: ForkCheckinFormTemplateRequest,
    idempotencyKey: string,
  ): Promise<CheckinFormTemplateDetail> {
    const parsed = forkCheckinFormTemplateRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/form-templates/${templateId}/fork`,
      checkinFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async createCheckinFormTemplateVersion(
    templateId: string,
    body: CreateCheckinFormTemplateVersionRequest,
    idempotencyKey: string,
  ): Promise<CheckinFormTemplateDetail> {
    const parsed = createCheckinFormTemplateVersionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/form-templates/${templateId}/versions`,
      checkinFormTemplateDetailSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async recordCheckinReview(
    checkinId: string,
    body: RecordCheckinReviewRequest,
    idempotencyKey: string,
  ): Promise<Checkin> {
    const parsed = recordCheckinReviewRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/${checkinId}/review`,
      checkinSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  /** Z14-20: with no `query`, every note (`nextCursor: null`), as before. */
  async listTrainerNotes(
    relationshipId: string,
    query?: { limit?: number; cursor?: string },
  ): Promise<TrainerNoteListResponse> {
    const params = new URLSearchParams();
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    if (query?.cursor) params.set("cursor", query.cursor);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/checkins/relationships/${relationshipId}/notes${suffix}`,
      trainerNoteListResponseSchema,
      { auth: true },
    );
  }

  async createTrainerNote(
    relationshipId: string,
    body: CreateTrainerNoteRequest,
    idempotencyKey: string,
  ): Promise<TrainerNote> {
    const parsed = createTrainerNoteRequestSchema.parse(body);
    return this.request(
      "POST",
      `/checkins/relationships/${relationshipId}/notes`,
      trainerNoteSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async deleteTrainerNote(
    relationshipId: string,
    noteId: string,
  ): Promise<DeleteTrainerNoteResponse> {
    return this.request(
      "DELETE",
      `/checkins/relationships/${relationshipId}/notes/${noteId}`,
      deleteTrainerNoteResponseSchema,
      { auth: true },
    );
  }

  async getAttentionFeed(query?: {
    limit?: number;
  }): Promise<AttentionFeedResponse> {
    const params = new URLSearchParams();
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/exceptions/attention${suffix}`,
      attentionFeedResponseSchema,
      { auth: true },
    );
  }

  async getException(exceptionId: string): Promise<ExceptionDetail> {
    return this.request(
      "GET",
      `/exceptions/${exceptionId}`,
      exceptionDetailSchema,
      { auth: true },
    );
  }

  async acknowledgeException(
    exceptionId: string,
    body: AcknowledgeExceptionRequest,
    idempotencyKey: string,
  ): Promise<Exception> {
    const parsed = acknowledgeExceptionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/exceptions/${exceptionId}/acknowledge`,
      exceptionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  /** Restores Mark reviewed (acknowledged) on the server. Resolve cannot be undone. */
  async undoExceptionAcknowledge(
    exceptionId: string,
    idempotencyKey: string,
  ): Promise<Exception> {
    const parsed = undoExceptionAcknowledgeRequestSchema.parse({});
    return this.request(
      "POST",
      `/exceptions/${exceptionId}/undo`,
      exceptionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async resolveException(
    exceptionId: string,
    body: ResolveExceptionRequest,
    idempotencyKey: string,
  ): Promise<Exception> {
    const parsed = resolveExceptionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/exceptions/${exceptionId}/resolve`,
      exceptionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async evaluateExceptions(
    relationshipId: string,
    idempotencyKey: string,
  ): Promise<EvaluateExceptionsResponse> {
    return this.request(
      "POST",
      `/exceptions/relationships/${relationshipId}/evaluate`,
      evaluateExceptionsResponseSchema,
      { auth: true, body: {}, idempotencyKey },
    );
  }

  async listExceptions(
    relationshipId: string,
    query?: { status?: string },
  ): Promise<ExceptionListResponse> {
    const params = new URLSearchParams();
    if (query?.status) params.set("status", query.status);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/exceptions/relationships/${relationshipId}${suffix}`,
      exceptionListResponseSchema,
      { auth: true },
    );
  }

  async listInterventions(
    relationshipId: string,
  ): Promise<InterventionListResponse> {
    return this.request(
      "GET",
      `/exceptions/relationships/${relationshipId}/interventions`,
      interventionListResponseSchema,
      { auth: true },
    );
  }

  async createIntervention(
    relationshipId: string,
    body: CreateInterventionRequest,
    idempotencyKey: string,
  ): Promise<Intervention> {
    const parsed = createInterventionRequestSchema.parse(body);
    return this.request(
      "POST",
      `/exceptions/relationships/${relationshipId}/interventions`,
      interventionSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async getClientWorkspace(relationshipId: string): Promise<ClientWorkspace> {
    return this.request(
      "GET",
      `/workspaces/relationships/${relationshipId}`,
      clientWorkspaceSchema,
      { auth: true },
    );
  }

  async listWorkspaceActivity(
    relationshipId: string,
    query: {
      type: WorkspaceActivityType;
      state?: string;
      occurredFrom?: string;
      occurredTo?: string;
      cursor?: string;
      limit?: number;
    },
  ): Promise<WorkspaceActivityListResponse> {
    const params = new URLSearchParams();
    params.set("type", query.type);
    if (query.state) params.set("state", query.state);
    if (query.occurredFrom) params.set("occurredFrom", query.occurredFrom);
    if (query.occurredTo) params.set("occurredTo", query.occurredTo);
    if (query.cursor) params.set("cursor", query.cursor);
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    return this.request(
      "GET",
      `/workspaces/relationships/${relationshipId}/activity?${params.toString()}`,
      workspaceActivityListResponseSchema,
      { auth: true },
    );
  }

  async getProgressSummary(relationshipId: string): Promise<ProgressSummary> {
    return this.request(
      "GET",
      `/progress/relationships/${relationshipId}`,
      progressSummarySchema,
      { auth: true },
    );
  }

  async listHistory(
    relationshipId: string,
    query?: {
      cursor?: string;
      limit?: number;
      kind?: HistoryItemKind;
      /** Several kinds at once. */
      kinds?: readonly HistoryItemKind[];
      occurredFrom?: string;
      occurredTo?: string;
    },
  ): Promise<HistoryListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit != null) params.set("limit", String(query.limit));
    if (query?.kind) params.set("kind", query.kind);
    if (query?.kinds?.length) params.set("kinds", query.kinds.join(","));
    if (query?.occurredFrom) params.set("occurredFrom", query.occurredFrom);
    if (query?.occurredTo) params.set("occurredTo", query.occurredTo);
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/history/relationships/${relationshipId}${suffix}`,
      historyListResponseSchema,
      { auth: true },
    );
  }

  async listMeasurements(
    relationshipId: string,
    query?: { cursor?: string; limit?: number },
  ): Promise<MeasurementListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/progress/relationships/${relationshipId}/measurements${suffix}`,
      measurementListResponseSchema,
      { auth: true },
    );
  }

  async createMeasurement(
    relationshipId: string,
    body: CreateMeasurementRequest,
    idempotencyKey: string,
  ): Promise<Measurement> {
    const parsed = createMeasurementRequestSchema.parse(body);
    return this.request(
      "POST",
      `/progress/relationships/${relationshipId}/measurements`,
      measurementSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async listProgressEntries(
    relationshipId: string,
    query?: { cursor?: string; limit?: number },
  ): Promise<ProgressEntryListResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request(
      "GET",
      `/progress/relationships/${relationshipId}/entries${suffix}`,
      progressEntryListResponseSchema,
      { auth: true },
    );
  }

  async createProgressEntry(
    relationshipId: string,
    body: CreateProgressEntryRequest,
    idempotencyKey: string,
  ): Promise<ProgressEntry> {
    const parsed = createProgressEntryRequestSchema.parse(body);
    return this.request(
      "POST",
      `/progress/relationships/${relationshipId}/entries`,
      progressEntrySchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async createUploadTarget(
    body: CreateUploadTargetRequest,
    idempotencyKey: string,
  ): Promise<CreateUploadTargetResponse> {
    const parsed = createUploadTargetRequestSchema.parse(body);
    return this.request(
      "POST",
      "/files/upload-targets",
      createUploadTargetResponseSchema,
      { auth: true, body: parsed, idempotencyKey },
    );
  }

  async uploadMediaContent(
    uploadUrlOrMediaAssetId: string,
    body: ArrayBuffer | Uint8Array | Blob,
    contentType: string,
  ): Promise<MediaAsset> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": contentType,
    };
    const usesSignedUrl =
      uploadUrlOrMediaAssetId.includes("exp=") &&
      uploadUrlOrMediaAssetId.includes("sig=");
    let sentToken: string | null = null;
    if (!usesSignedUrl) {
      const token = this.getAccessToken ? await this.getAccessToken() : null;
      sentToken = token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const role = this.getSelectedRole ? await this.getSelectedRole() : null;
      if (role) {
        headers["x-fitbud-role"] = role;
      }
    }

    const path = usesSignedUrl
      ? uploadUrlOrMediaAssetId
      : `/files/${uploadUrlOrMediaAssetId}/content`;
    const url = path.startsWith("http") ? path : `${this.baseUrl}${path}`;
    const send = () =>
      this.fetchImpl(url, {
        method: "PUT",
        headers,
        body,
        credentials: "include",
      });
    let response = await send();
    let json: unknown = await response.json().catch(() => null);
    if (response.status === 401 && !usesSignedUrl && this.refreshAccessToken) {
      const firstError = toApiClientError(response.status, json);
      const nextToken = await this.tokenAfter401(sentToken);
      if (!nextToken) throw firstError;
      headers.Authorization = `Bearer ${nextToken}`;
      response = await send();
      json = await response.json().catch(() => null);
      if (response.status === 401) throw firstError;
    }
    if (!response.ok) {
      throw toApiClientError(response.status, json);
    }
    const envelope = json as { data: unknown };
    return mediaAssetSchema.parse(envelope.data);
  }

  async getDownloadTarget(
    mediaAssetId: string,
  ): Promise<DownloadTargetResponse> {
    return this.request(
      "GET",
      `/files/${mediaAssetId}/download-target`,
      downloadTargetResponseSchema,
      { auth: true },
    );
  }

  async pushSync(body: SyncPushRequest): Promise<SyncPushResponse> {
    const parsed = syncPushRequestSchema.parse(body);
    return this.request("POST", "/sync/push", syncPushResponseSchema, {
      auth: true,
      body: parsed,
    });
  }

  async pullSync(query?: {
    cursor?: string | null;
    limit?: number;
  }): Promise<SyncPullResponse> {
    const params = new URLSearchParams();
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit !== undefined) params.set("limit", String(query.limit));
    const suffix = queryString(params);
    return this.request("GET", `/sync/pull${suffix}`, syncPullResponseSchema, {
      auth: true,
    });
  }

  async registerDeviceToken(
    body: RegisterDeviceTokenRequest,
  ): Promise<RegisterDeviceTokenResponse> {
    const parsed = registerDeviceTokenRequestSchema.parse(body);
    return this.request(
      "POST",
      "/notifications/device-tokens",
      registerDeviceTokenResponseSchema,
      { auth: true, body: parsed },
    );
  }

  async revokeDeviceToken(input: {
    token?: string;
    deviceTokenId?: string;
    installationId?: string;
  }): Promise<{ revoked: number }> {
    const result = await this.request<{ revoked: number }>(
      "DELETE",
      "/notifications/device-tokens",
      {
        parse: (value: unknown) => {
          const record = value as { revoked?: unknown };
          if (typeof record?.revoked !== "number") {
            throw new Error("Invalid revoke device token response");
          }
          return { revoked: record.revoked };
        },
      },
      { auth: true, body: input },
    );
    return result;
  }

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    return this.request(
      "GET",
      "/notifications/preferences",
      notificationPreferencesSchema,
      { auth: true },
    );
  }

  async updateNotificationPreferences(
    body: UpdateNotificationPreferencesRequest,
  ): Promise<NotificationPreferences> {
    const parsed = updateNotificationPreferencesRequestSchema.parse(body);
    return this.request(
      "PUT",
      "/notifications/preferences",
      notificationPreferencesSchema,
      { auth: true, body: parsed },
    );
  }

  async listNotifications(): Promise<NotificationListResponse> {
    return this.request("GET", "/notifications", notificationListResponseSchema, {
      auth: true,
    });
  }

  async evaluateReminders(): Promise<EvaluateRemindersResponse> {
    return this.request(
      "POST",
      "/notifications/reminders/evaluate",
      evaluateRemindersResponseSchema,
      { auth: true },
    );
  }

  async getReminderRules(
    relationshipId: string,
  ): Promise<ReminderRulesResponse> {
    return this.request(
      "GET",
      `/notifications/relationships/${relationshipId}/reminder-rules`,
      reminderRulesResponseSchema,
      { auth: true },
    );
  }

  async saveReminderRules(
    relationshipId: string,
    body: UpdateReminderRulesRequest,
  ): Promise<ReminderRulesResponse> {
    const parsed = updateReminderRulesRequestSchema.parse(body);
    return this.request(
      "PUT",
      `/notifications/relationships/${relationshipId}/reminder-rules`,
      reminderRulesResponseSchema,
      { auth: true, body: parsed },
    );
  }

  async nudgeActivity(
    relationshipId: string,
    body: NudgeActivityRequest,
  ): Promise<NudgeActivityResponse> {
    const parsed = nudgeActivityRequestSchema.parse(body);
    return this.request(
      "POST",
      `/notifications/relationships/${relationshipId}/nudges`,
      nudgeActivityResponseSchema,
      { auth: true, body: parsed },
    );
  }

  /**
   * Fetch authorized realtime subscription metadata.
   * Events are refetch/sync hints — REST and sync remain authoritative.
   */
  async getRealtimeConnection(
    relationshipId: string,
  ): Promise<RealtimeSubscriptionTarget> {
    return this.request(
      "GET",
      `/realtime/relationships/${relationshipId}/connection`,
      realtimeSubscriptionTargetSchema,
      { auth: true },
    );
  }

  /**
   * Resolve a request target that may sit behind a relative `baseUrl`.
   *
   * The trainer web app serves the API from the same origin under `/api`
   * (D-W2-2), so its `baseUrl` is the relative `/api` and `new URL(target)`
   * alone throws. A relative base resolves against the document location;
   * runtimes without one (Node, React Native) always configure an absolute
   * `baseUrl`, so the plain parse applies there.
   */
  private absoluteUrl(target: string): URL {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return new URL(target);
    const href = (globalThis as { location?: { href?: string } }).location?.href;
    if (href) return new URL(target, href);
    throw new Error(
      `Cannot build an absolute URL for "${target}": the API client baseUrl is relative and this runtime has no location to resolve it against. Pass an absolute baseUrl.`,
    );
  }

  /**
   * Build a WebSocket URL for a relationship room.
   * Pass accessToken as query for environments that cannot set WS headers.
   * On message: parse RealtimeEvent and refetch/sync — never treat as state.
   */
  realtimeWebSocketUrl(
    relationshipId: string,
    options?: { accessToken?: string | null; role?: string | null },
  ): string {
    const path = relationshipRealtimePath(relationshipId);
    const url = this.absoluteUrl(`${this.baseUrl}${path}`);
    if (options?.accessToken) {
      url.searchParams.set("access_token", options.accessToken);
    }
    if (options?.role) {
      url.searchParams.set("role", options.role);
    }
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }

  /**
   * Thin WebSocket listener. Calls onEvent with validated envelopes.
   * Caller must refetch/sync authoritative state — events are hints only.
   */
  subscribeRealtime(
    relationshipId: string,
    handlers: {
      onEvent: (event: RealtimeEvent) => void;
      onError?: (error: unknown) => void;
      onClose?: () => void;
      WebSocketImpl?: typeof WebSocket;
    },
  ): { close: () => void } {
    const WebSocketImpl = handlers.WebSocketImpl ?? globalThis.WebSocket;
    if (!WebSocketImpl) {
      handlers.onError?.(new Error("WebSocket is not available in this runtime."));
      return { close: () => undefined };
    }

    let closed = false;
    let socket: WebSocket | null = null;

    // A failed handshake must never reach the refresh hook. The hook is the
    // session's own refresh: on a refusal it clears the session and signs the
    // user out. A socket can fail for reasons that say nothing about the
    // token — a proxy that does not forward upgrades (the Vite dev proxy
    // needed `ws: true`), a network blip, a blocked port — and both
    // `useRealtimeHints` hooks already treat a socket failure as non-fatal
    // because REST and sync stay authoritative. Wiring the two together meant
    // one dropped upgrade logged the trainer out, so the socket no longer
    // refreshes or reconnects: a stale token simply means no realtime until
    // the next REST call refreshes it. (Owner's call, 31 Oct, after W2-FIX2.)
    const connect = (token: string | null, role: string | null) => {
      const url = this.realtimeWebSocketUrl(relationshipId, {
        accessToken: token,
        role,
      });
      const current = new WebSocketImpl(url);
      socket = current;
      current.addEventListener("message", (message) => {
        try {
          const data =
            typeof message.data === "string"
              ? JSON.parse(message.data)
              : message.data;
          const event = realtimeEventSchema.parse(data);
          handlers.onEvent(event);
        } catch (error) {
          handlers.onError?.(error);
        }
      });
      current.addEventListener("error", (error) => {
        handlers.onError?.(error);
      });
      current.addEventListener("close", () => {
        if (!closed) handlers.onClose?.();
      });
    };

    void (async () => {
      try {
        const token = this.getAccessToken ? await this.getAccessToken() : null;
        const role = this.getSelectedRole ? await this.getSelectedRole() : null;
        // The caller can close before the token resolves — a React effect
        // cleanup runs synchronously, so `close()` may already have run while
        // `socket` was still null and had nothing to close. Opening here would
        // leak a socket nobody holds a handle to. React StrictMode mounts,
        // cleans up and remounts every effect, so this is the common path in
        // development, not an edge case.
        if (closed) return;
        connect(token, role);
      } catch (error) {
        handlers.onError?.(error);
      }
    })();

    return {
      close: () => {
        closed = true;
        try {
          socket?.close();
        } catch {
          // ignore
        }
      },
    };
  }

  /**
   * After a 401: if another caller already refreshed (the stored token changed
   * since this request was sent), reuse that token; otherwise run the refresh
   * hook. Concurrent callers share one in-flight refresh. A throwing hook
   * counts as null.
   */
  private async tokenAfter401(sentToken: string | null): Promise<string | null> {
    if (!this.refreshAccessToken) return null;
    if (!this.refreshInFlight) {
      const current = this.getAccessToken ? await this.getAccessToken() : null;
      if (current && current !== sentToken) return current;
    }
    if (!this.refreshInFlight) {
      const hook = this.refreshAccessToken;
      this.refreshInFlight = (async () => {
        try {
          return await hook();
        } catch {
          return null;
        } finally {
          this.refreshInFlight = null;
        }
      })();
    }
    return this.refreshInFlight;
  }

  async request<T>(
    method: string,
    path: string,
    schema: { parse: (value: unknown) => T } | undefined,
    options: {
      auth?: boolean;
      body?: unknown;
      idempotencyKey?: string;
      /** When true, HTTP 404 returns null instead of throwing (empty resource). */
      notFoundAsNull?: boolean;
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    let sentToken: string | null = null;
    if (options.auth) {
      const token = this.getAccessToken ? await this.getAccessToken() : null;
      sentToken = token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const role = this.getSelectedRole ? await this.getSelectedRole() : null;
      if (role) {
        headers["x-fitbud-role"] = role;
      }
    }

    // Resolved once so a retry after refresh reuses the same key.
    const idempotencyKey =
      options.idempotencyKey ??
      (this.getIdempotencyKey ? await this.getIdempotencyKey() : null);
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    const send = () =>
      this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        credentials: "include",
      });

    let response = await send();
    let json: unknown = await response.json().catch(() => null);

    if (response.status === 401 && options.auth && this.refreshAccessToken) {
      const firstError = toApiClientError(response.status, json);
      const nextToken = await this.tokenAfter401(sentToken);
      if (!nextToken) throw firstError;
      headers.Authorization = `Bearer ${nextToken}`;
      response = await send();
      json = await response.json().catch(() => null);
      if (response.status === 401) throw firstError;
    }

    if (!response.ok) {
      if (options.notFoundAsNull && response.status === 404) {
        return null as T;
      }
      throw toApiClientError(response.status, json);
    }

    if (schema === undefined) {
      return undefined as T;
    }

    const envelope = json as { data?: unknown };
    return schema.parse(envelope.data);
  }
}

import { installStage1ClientMethods } from "./stage1-augment.js";
installStage1ClientMethods(FitBudApiClient);
import { installStrengthClientMethods } from "./strength-augment.js";
installStrengthClientMethods(FitBudApiClient);
import { installCheckinFormV2ClientMethods } from "./checkin-form-v2-augment.js";
installCheckinFormV2ClientMethods(FitBudApiClient);
import { installClientSettingsClientMethods } from "./client-settings-augment.js";
installClientSettingsClientMethods(FitBudApiClient);
import { installStepsClientMethods } from "./steps-augment.js";
installStepsClientMethods(FitBudApiClient);
import { installExceptionBulkClientMethods } from "./exception-bulk-augment.js";
installExceptionBulkClientMethods(FitBudApiClient);
import { installAccountClientMethods } from "./account-augment.js";
installAccountClientMethods(FitBudApiClient);
import { installWorkoutsClientMethods } from "./workouts-augment.js";
installWorkoutsClientMethods(FitBudApiClient);
import { installLogEditsClientMethods } from "./log-edits-augment.js";
installLogEditsClientMethods(FitBudApiClient);
import { installMcpClientMethods } from "./mcp-augment.js";
installMcpClientMethods(FitBudApiClient);
