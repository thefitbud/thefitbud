import ActivityKit
import AppIntents
import Foundation
import SwiftUI
import WidgetKit

// Widget views only. FitBudWorkoutAttributes, the Live Activity intents
// (LogSetIntent, AdjustWeightIntent, AdjustRepsIntent, SkipRestIntent), the
// App Group outbox and the load formatting live in _shared/, which is
// compiled into this widget AND the app target (Z14-5, D-W14-12).

// MARK: - Colours (v3 tokens; Live Activity cannot import packages/tokens)

private enum FitBudLA {
  /// dark.card (#1A1A20): the opaque card, used in light and dark system appearance (D-DPF-6).
  static let card = Color(red: 26 / 255, green: 26 / 255, blue: 32 / 255)
  /// dark.ink (#F2F2F6).
  static let ink = Color(red: 242 / 255, green: 242 / 255, blue: 246 / 255)
  /// dark.ink3 (#92929F).
  static let ink3 = Color(red: 146 / 255, green: 146 / 255, blue: 159 / 255)
  /// dark.fill2 (#33333C): the checkbox.
  static let fill2 = Color(red: 51 / 255, green: 51 / 255, blue: 60 / 255)
  /// light.coralStrong (#EE456E): rest countdown bar.
  static let coral = Color(red: 238 / 255, green: 69 / 255, blue: 110 / 255)
}

/// True while rest has time left. The app sends restEndsAt as the activity's
/// staleDate, so iOS redraws when it passes and the set view comes back
/// without the app running.
func isResting(_ context: ActivityViewContext<FitBudWorkoutAttributes>) -> Bool {
  guard let endsAt = context.state.restEndsAt, !context.state.finished else { return false }
  return !context.isStale && endsAt > Date()
}

/// Frame 27c: rest countdown, progress, logged line, next set, Skip.
struct LiveActivityRestView: View {
  let context: ActivityViewContext<FitBudWorkoutAttributes>

  var body: some View {
    let state = context.state
    let endsAt = state.restEndsAt ?? Date()
    let startedAt = endsAt.addingTimeInterval(-Double(state.restSeconds ?? 0))
    VStack(alignment: .leading, spacing: 6) {
      Text("FitBud · \(context.attributes.workoutName)")
        .font(.caption)
        .foregroundStyle(FitBudLA.ink3)
        .lineLimit(2)
      HStack(spacing: 0) {
        Text("Rest · ")
        Text(timerInterval: Date()...max(endsAt, Date()), countsDown: true)
          .monospacedDigit()
      }
      .font(.headline)
      .foregroundStyle(FitBudLA.ink)
      .lineLimit(2)
      Text(restLoggedLine(state))
        .font(.subheadline)
        .foregroundStyle(FitBudLA.ink3)
        .lineLimit(2)
      ProgressView(timerInterval: min(startedAt, endsAt)...endsAt, countsDown: false) {
        EmptyView()
      } currentValueLabel: {
        EmptyView()
      }
      .tint(FitBudLA.coral)
      HStack {
        Text("Next \(formatLoad(kilograms: state.kilograms, reps: state.reps))")
          .font(.title2.bold())
          .foregroundStyle(FitBudLA.ink)
          .lineLimit(2)
        Spacer()
        if #available(iOS 17.0, *) {
          Button(intent: SkipRestIntent()) {
            // Touch target at least 44 pt (CLAUDE.md); 27c draws a ~50 pt circle.
            Text("Skip")
              .frame(minWidth: 44, minHeight: 44)
              .padding(.horizontal, 4)
          }
          .buttonStyle(.bordered)
          .buttonBorderShape(.circle)
          .tint(FitBudLA.ink)
          .accessibilityLabel("Skip rest")
        }
      }
    }
  }
}

/// Show JS's `loggedLine` as sent (including crossing). Do not invent a
/// "Next: set n of m" that drops the exercise name (ISSUE-MAP #11).
func restLoggedLine(_ state: FitBudWorkoutAttributes.ContentState) -> String {
  if let logged = state.loggedLine, !logged.isEmpty {
    return logged
  }
  return "Next: \(state.exerciseName), set \(state.setIndex) of \(state.setCount)"
}

struct FitBudLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: FitBudWorkoutAttributes.self) { context in
      Group {
        if isResting(context) {
          LiveActivityRestView(context: context)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        } else {
          LiveActivityLockView(context: context)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .foregroundStyle(FitBudLA.ink)
      .activityBackgroundTint(FitBudLA.card)
      .activitySystemActionForegroundColor(FitBudLA.ink)
      .widgetURL(openLink(context.attributes.openUrl))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 6) {
            Image("AppIcon")
              .resizable()
              .frame(width: 18, height: 18)
              .clipShape(RoundedRectangle(cornerRadius: 4))
            Text(context.attributes.workoutName)
              .font(.caption2)
              .lineLimit(2)
          }
        }
        DynamicIslandExpandedRegion(.trailing) {
          if isResting(context), let endsAt = context.state.restEndsAt {
            Text(timerInterval: Date()...max(endsAt, Date()), countsDown: true)
              .monospacedDigit()
              .font(.caption)
              .lineLimit(2)
          } else {
            Text(context.attributes.startedAt, style: .timer)
              .monospacedDigit()
              .font(.caption)
              .lineLimit(2)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if isResting(context) {
            LiveActivityRestView(context: context)
          } else {
            LiveActivityExpandedView(context: context)
          }
        }
      } compactLeading: {
        Image("AppIcon")
          .resizable()
          .frame(width: 22, height: 22)
          .clipShape(RoundedRectangle(cornerRadius: 5))
      } compactTrailing: {
        if isResting(context), let endsAt = context.state.restEndsAt {
          Text(timerInterval: Date()...max(endsAt, Date()), countsDown: true)
            .monospacedDigit()
            .frame(maxWidth: 44)
            .lineLimit(2)
        } else {
          Text("Set \(context.state.setIndex)/\(context.state.setCount)")
            .lineLimit(2)
        }
      } minimal: {
        Text("\(context.state.setIndex)")
          .lineLimit(2)
      }
    }
  }
}

private func openLink(_ raw: String) -> URL {
  URL(string: raw) ?? URL(string: "fitbud://today/self")!
}

/// The set about to be logged: kilograms and reps (plan reps when none set yet).
private func setToLog(_ state: FitBudWorkoutAttributes.ContentState) -> (load: String, reps: Int) {
  let reps = state.reps > 0 ? state.reps : state.planReps
  return (formatLoad(kilograms: state.kilograms, reps: reps), reps)
}

/// Exercise name with "Set X of Y" under it, then the load to log and the checkbox
/// (D-DPF-7). Shared by the lock-screen card and the Dynamic Island expanded region.
private struct SetRows: View {
  let context: ActivityViewContext<FitBudWorkoutAttributes>

  var body: some View {
    let state = context.state
    let toLog = setToLog(state)
    let logLabel = "Log \(toLog.load)"

    VStack(alignment: .leading, spacing: 2) {
      Text(state.exerciseName)
        .font(.headline)
        .foregroundStyle(FitBudLA.ink)
        .lineLimit(2)
      Text("Set \(state.setIndex) of \(state.setCount)")
        .font(.subheadline)
        .foregroundStyle(FitBudLA.ink3)
        .lineLimit(1)
    }
    .accessibilityElement(children: .combine)

    HStack(spacing: 12) {
      Text(toLog.load)
        .font(.title3.weight(.semibold))
        .foregroundStyle(FitBudLA.ink)
        .lineLimit(2)
      Spacer(minLength: 8)
      if !state.finished {
        if #available(iOS 17.0, *) {
          Button(intent: LogSetIntent(
            exerciseName: state.exerciseName,
            setIndex: state.setIndex,
            kilograms: state.kilograms,
            reps: toLog.reps
          )) {
            Image(systemName: "checkmark")
              .font(.headline.weight(.bold))
              .foregroundStyle(Color.white)
              .frame(width: 44, height: 44)
              .background(FitBudLA.fill2, in: RoundedRectangle(cornerRadius: 10))
          }
          .buttonStyle(.plain)
          .accessibilityLabel(logLabel)
        }
      }
    }
  }
}

/// Lock-screen and banner card: header, exercise + set, load + checkbox.
private struct LiveActivityLockView: View {
  let context: ActivityViewContext<FitBudWorkoutAttributes>

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 8) {
        Image("AppIcon")
          .resizable()
          .frame(width: 20, height: 20)
          .clipShape(RoundedRectangle(cornerRadius: 5))
        Text(context.attributes.workoutName)
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(FitBudLA.ink)
          .lineLimit(1)
        Spacer(minLength: 8)
        Text(context.attributes.startedAt, style: .timer)
          .font(.subheadline)
          .monospacedDigit()
          .foregroundStyle(FitBudLA.ink3)
          .multilineTextAlignment(.trailing)
          .lineLimit(1)
      }
      SetRows(context: context)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
  }
}

/// Dynamic Island expanded bottom region. The weight steppers were removed: with the
/// load and the checkbox on one row they would crowd it (D-DPF-7).
private struct LiveActivityExpandedView: View {
  let context: ActivityViewContext<FitBudWorkoutAttributes>

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      SetRows(context: context)
    }
  }
}
