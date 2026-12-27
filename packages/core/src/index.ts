export {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  envFlagOverride,
  type FeatureFlagKey,
} from "./config.js";

export {
  isRolePermittedOnSurface,
  resolveSelectedRole,
  rolesAllowedForSurface,
} from "./roles.js";

export {
  canMarkCoachingReady,
  canSaveOnboardingDraft,
  canSubmitOnboarding,
  deriveClientOnboardingStatus,
  isPastOnboardingReview,
  canTrainerReadOnboardingTemplate,
  formatOnboardingAnswer,
  isBlankOnboardingAnswer,
  latestOnboardingFormVersion,
  missingRequiredOnboardingFields,
  onboardingAnswerErrors,
  parseOnboardingFormFields,
  resolveOnboardingForm,
  type ClientOnboardingFacts,
  type OnboardingAnswerField,
  type OnboardingAnswerValue,
  type OnboardingFormCandidate,
  type OnboardingTemplateVersionCandidate,
} from "./onboarding.js";

export {
  COACHING_CONFIGURATION_DEFAULTS,
  CONFIGURATION_SECTION_IDS,
  canActivateConfiguration,
  canCreateConfigurationVersion,
  canEditCoachingConfiguration,
  canDiscardConfiguration,
  canSaveConfigurationDraft,
  hasGoalShort,
  missingConfigurationSections,
  resolveConfigurationDraftExpectations,
  type ConfigurationSectionId,
} from "./configuration.js";

export {
  RENEWAL_UPCOMING_WINDOW_DAYS,
  daysUntilLocalDate,
  deriveRenewalState,
  isSubscriptionRenewalReminderEligible,
  subscriptionRenewalDedupeKey,
} from "./subscription.js";

export {
  canEditPlanVersion,
  canPromoteScheduledPlanVersion,
  canPublishPlanVersion,
  isImmutablePlanVersion,
} from "./plan.js";

export {
  applyTemplateToPlan,
  planScheduleGaps,
  templateCoverage,
  type PlanHalves,
  copyPlanContent,
  copyPlanContentWithNewIds,
  exercisePrescriptionFromLibrary,
  inferPlanTemplateType,
  inferTemplateType,
  mealPrescriptionFromLibrary,
  planContentMatchesTemplateType,
} from "./template.js";

export {
  LibraryPrescriptionError,
  aggregateNutrients,
  calculateServingNutrients,
  dayMacrosFromScaledItems,
  displayNutrients,
  foodSnapshotFromLibrary,
  formatScaledQuantity,
  librarySourceIds,
  materializeFoodSnapshot,
  materializePlanContent,
  scaleNutrient,
  unscaleNutrient,
  type DayMacroTotals,
  type DisplayNutrients,
} from "./nutrition.js";

export { possessivePronoun } from "./pronouns.js";

export {
  checkinWindowForLocalDate,
  formatLocalDate,
  localDateTimeToUtcIso,
  mealWindowForLocalDate,
  workoutWindowForLocalDate,
} from "./timezone.js";

export {
  FALLBACK_DISPLAY_TIME_ZONE,
  UnsupportedTimeZoneError,
  clearTimeZoneResolutionCache,
  deviceTimeZone,
  resolveIntlTimeZone,
  timeZoneCandidates,
  zonedDateTimeFormat,
} from "./zone.js";

export { IST_TIME_ZONE, istDate, istInstantAt } from "./clock.js";
export { greetingFor } from "./greeting.js";

export {
  GLOBAL_CHECKIN_FORM_V2_DEFINITION_JSON,
  GLOBAL_CHECKIN_FORM_V2_FIELDS,
  GLOBAL_CHECKIN_FORM_V1_VERSION_ID,
  GLOBAL_CHECKIN_FORM_V2_VERSION_ID,
  GLOBAL_CHECKIN_FORM_FIELDS,
  GLOBAL_CHECKIN_FORM_TEMPLATE_ID,
  GLOBAL_CHECKIN_FORM_VERSION_ID,
  MVP_CHECKIN_DEFINITION_VERSION,
  canRecordCheckinReview,
  canSaveCheckinDraft,
  canSubmitCheckin,
  canTrainerReadCheckinFormTemplate,
  checkinAnswerEntries,
  type CheckinAnswerEntry,
  daysForCheckinCadence,
  deriveCheckinStatus,
  latestCheckinFormVersion,
  linkedMeasurementsForCheckin,
  missingRequiredCheckinAnswers,
  nextCheckinLocalDate,
  parseCheckinFormFields,
} from "./checkin.js";

export {
  CHECKIN_STANDARD_KEYS,
  findCheckinFormKeyProblem,
  invalidCheckinKeyedAnswers,
  validateCheckinAnswer,
  type CheckinStandardKey,
} from "./checkin-keys.js";

export {
  addDaysToLocalDate,
  canCompleteWorkoutExecution,
  canMutateOpenWorkoutExecution,
  canPauseWorkoutExecution,
  canResumeWorkoutExecution,
  canSkipAssignedWorkout,
  canSkipOpenWorkoutExecution,
  canStartWorkoutAssignment,
  compareLocalDates,
  deriveWorkoutAssignmentStatus,
  eachLocalDateInclusive,
  isOpenWorkoutExecution,
  isQualifyingWorkoutExecution,
  resolveCompletedWorkoutStatus,
  setCompletionIsModified,
  weekdayFromLocalDate,
} from "./workout.js";

export {
  clipInclusiveLocalRange,
  consistencyFingerprint,
  localDatesInRange,
  mealsOnDates,
  nextCalendarWeekRange,
  nextSevenDayRange,
  planConsistencyWarnings,
  resolveAssignmentWindow,
  supersedeFromLocalDate,
  workoutScheduleSignature,
  workoutSchedulesMatch,
  workoutSessionsOnDates,
  type AssignmentWindowMode,
  type ConsistencyWarning,
  type ConsistencyWarningCode,
  type DietAdjustmentScope,
  type LocalDateRange,
} from "./schedule.js";

export {
  canRecordMealCompliance,
  deriveMealAssignmentStatus,
  isTerminalMealCompliance,
  mealPhotoIntentSatisfied,
  resolveMealPhotoRequired,
} from "./meal.js";

export {
  ADHERENCE_EXCEPTION_SEVERITIES,
  ADHERENCE_OPEN_EXCEPTION_STATUSES,
  MVP_EXCEPTION_RULE_VERSION,
  attentionReviewBucket,
  canAcknowledgeException,
  canActivateException,
  canResolveException,
  canUndoAcknowledge,
  restoredStatusAfterUndo,
  exceptionCountsTowardNeedsAttention,
  exceptionKey,
  filterNewExceptionCandidates,
  isOpenExceptionStatus,
  mealActivitySeverity,
  mealAdherenceCandidate,
  mealDeviationCandidate,
  mealLoggedLaterCandidate,
  missedWorkoutCandidate,
  overdueCheckinCandidate,
  SILENT_OVERDUE_MEAL_PAUSE_AT,
  overdueMealCandidate,
  skippedMealCandidate,
  skippedWorkoutCandidate,
  workoutActivitySeverity,
  workoutAdherenceCandidate,
  type ActivitySeverity,
  type AttentionReviewBucket,
  type ExceptionCandidate,
} from "./exception.js";

export {
  ALLOWED_MEDIA_CONTENT_TYPES,
  defaultUnitForMeasurementType,
  isAllowedMediaContentType,
  type AllowedMediaContentType,
} from "./progress.js";

export {
  compareHistoryItemsNewestFirst,
  isHistoryItemAfterCursor,
} from "./history.js";

export {
  OFFLINE_MUTATION_OPERATIONS,
  SYNC_CONFLICT_RULES,
  conflictRuleForEntity,
  isDuplicateMutationDelivery,
  shouldAdvanceSyncCursor,
  type OutboxMutationStatus,
} from "./sync.js";

export {
  ACTIVITY_NUDGE_HOURLY_LIMIT,
  ACTIVITY_NUDGE_ITEM_COOLDOWN_HOURS,
  DAILY_PUSH_CAP,
  DAILY_SUMMARY_CAP_LOCAL_TIME,
  DEFAULT_QUIET_HOURS_END,
  DEFAULT_QUIET_HOURS_START,
  DEFAULT_REMINDER_TYPES,
  HARD_STOP_LOCAL_TIME,
  MEAL_REMINDER_AFTER_MINUTES,
  MEAL_REMINDER_SNOOZE_MINUTES,
  REMINDER_MERGE_WINDOW_MINUTES,
  WORKOUT_FALLBACK_ANCHOR,
  WORKOUT_REMINDER_AFTER_MINUTES,
  WORKOUT_REMINDER_OFFSET_MINUTES,
  WORKOUT_REMINDER_SLOT,
  REMINDER_PAUSE_DURATION_DAYS,
  REMINDER_PAUSE_IGNORE_THRESHOLD,
  REMINDER_SOFT_IGNORER_THRESHOLD,
  compareLocalTimeHhMm,
  latestWorkoutReminderFireBeforeQuiet,
  nextReminderStateAfterIgnore,
  workoutReminderFireClock,
  activityNudgeDedupeKey,
  addMinutesToLocalClock,
  buildSafePushPayload,
  dailySummaryDedupeKey,
  deferredReminderDedupeKey,
  deliveryDedupeKeyFromDeferred,
  domainEntityTypeForActivity,
  domainEntityTypeForReminder,
  dueMealReminderPhases,
  dueWorkoutReminderTimes,
  isActivityUnresolved,
  isCategoryEnabled,
  isCheckinReminderEligible,
  isAtOrAfterHardStopLocal,
  isDailySummaryClockDue,
  isWithinQuietHours,
  reminderDeliveryPriority,
  shouldSkipReminderForBackoff,
  isWorkoutResolved,
  localClockToUtcIso,
  localDateFromDailySummaryKey,
  localTimeHhMm,
  mealReminderDedupeKey,
  pushPayloadContainsSensitiveKeys,
  pushPayloadHasOnlySafeKeys,
  reminderDeliveryDecision,
  reminderDedupeKey,
  reminderPreferenceForActivity,
  reminderPreferenceForNotification,
  routeTargetFromPushPayload,
  notificationInboxRoute,
  workoutReminderDedupeKey,
  type MealReminderPhase,
  type NudgeActivityType,
  type ReminderDeliveryDecision,
  type WorkoutReminderLocalTime,
} from "./reminder.js";

export {
  entityTypeForRealtimeChange,
  entityTypeForRealtimeEvent,
  isAuthorizedRealtimeChannel,
} from "./realtime.js";

export {
  askCoachGoLink,
  buildAskCoachMessage,
  normalizeWhatsappE164,
  whatsappHref,
} from "./whatsapp.js";

export {
  ADHERENCE_WINDOW_DAYS,
  adherenceWindowStart,
  deriveAdherenceState,
  isQualifyingAdherenceObservation,
  isWithinAdherenceWindow,
  type AdherenceObservationKind,
} from "./adherence.js";

export { deriveAge } from "./profile.js";

export {
  formatCivilDate,
  formatClockTime,
  formatHhMmTime,
  formatCount,
  formatDateRange,
  formatInstant,
  formatKcal,
  formatNumber,
  formatPersonName,
  formatRelative,
  formatTimeDiff,
  formatTimeRange,
  formatWeight,
  formatWindow,
} from "./format.js";
export {
  LABELS,
  allLabelEntries,
  enumLabel,
  labelFor,
  sentenceCaseEnum,
  type LabelNamespace,
} from "./labels.js";
export {
  clientDisplayLabel,
  clientLogEditCopy,
  mealEditedByLine,
  mealRemovedActivityLine,
  mealWasLine,
  isTrainerClientNotificationType,
  trainerNotificationCopy,
  type TrainerClientNotificationType,
} from "./notification-copy.js";
export { routeForLinkKind, type LinkKind } from "./links.js";
export { canLog, type LogDecision } from "./late-logging.js";
export { TEST_OTP_IDENTIFIER_RE } from "./test-otp-identifier.js";
export { scaleMacro, sumMacros, type MacroLine } from "./macros.js";
export {
  ACCOUNT_DELETION_CONFIRM_WORD,
  ACCOUNT_DELETION_EMAIL,
  ACCOUNT_DELETION_EMAIL_SUBJECT,
  ACCOUNT_DELETION_MAILTO,
  accountDeletionCopy,
  accountReactivationCopy,
  formatPurgeDate,
} from "./account-deletion-copy.js";
export {
  LEGAL_BANNER,
  LEGAL_COUNSEL_SIGNOFF,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_LAST_UPDATED,
  LEGAL_SUPPORT_EMAIL,
  LEGAL_VALUES,
  TO_BE_CONFIRMED,
  assertLegalPublishable,
  fillLegalTokens,
  isLegalInForce,
  missingLegalValues,
  type LegalKey,
  type LegalSignoff,
  type LegalValues,
} from "./legal-config.js";
export { MCP_CONSENT_COPY, MCP_CONSENT_TEXT_VERSION } from "./mcp-consent.js";
export {
  LEGAL_AGREEMENT_COPY,
  LEGAL_AGREEMENT_DOCUMENTS,
  LEGAL_AGREEMENTS_BY_ROLE,
  legalAgreementBoxes,
  legalAgreementsDue,
  type LegalAgreementDocument,
  type LegalAgreementDue,
  type LegalAgreementRef,
  type LegalAgreementRole,
} from "./legal-agreements.js";
