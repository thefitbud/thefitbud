package com.thefitbud.liveactivity

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * The ongoing workout notification (Z14-5, D-W14-12; redrawn in DPF-8, D-DPF-6..11).
 * Expo web does not compile this file; a dev build does, through the local Expo
 * module (modules/live-activity/android, LA3), which puts this directory on its
 * source path.
 *
 * It is one opaque dark rounded card, as on iOS
 * (targets/FitBudLiveActivity/FitBudLiveActivity.swift). There is no
 * DecoratedCustomViewStyle: the card draws its own header, in a collapsed view
 * (lock screen) and an expanded view (shade), so the card is the whole
 * notification:
 * - header: FitBud mark, workout name ("Lower body B"), elapsed workout timer
 *   (a chronometer counting up from the workout's start);
 * - "Romanian deadlift" with "Set 3 of 3" under it in grey;
 * - bottom row: the load to log ("40 kg × 10", or "12 reps") and a grey
 *   rounded-square checkbox that logs the set.
 * No Open button: the content intent (a tap anywhere else on the card) opens
 * the workout. No Last / Target line, no progress line, no exercise thumbnail
 * (the state carries no image), no ± steppers: the checkbox logs the load shown.
 *
 * It is posted on its own "Live workout" channel (`workout_live_v2`, created here,
 * natively; the older `workout_live` is deleted, DPF-5): IMPORTANCE_DEFAULT so it shows on the lock screen and in the
 * shade, silent, no vibration, lock-screen visibility PUBLIC. The "Workout
 * reminders" channel (`workout`) is for reminders only and is no longer used
 * here. There is no foreground service (D-W14-12: it needs a Play
 * health-service declaration; a follow-up if a lock screen still hides this).
 *
 * The checkbox is a PendingIntent, not LiveActivityIntent:
 * - Log writes workout.log_set and advances to the next set
 * - the card opens the fitbud://workout/{assignmentId} deep link
 *
 * With rest on (LA3c, D-W3-3, frame 27-android-rest.png) the same notification
 * shows a rest countdown with Skip rest instead of the set controls, and goes
 * back to the next set when the trainee skips. The countdown is a Chronometer
 * counting down to `restEndsAt`: the device counts, so rest costs no repost
 * per second and no timer in JS. Rest itself is decided by the app, exactly as
 * on iOS (27c) - the notification never starts a rest of its own.
 * Rest shows the countdown only: no progress bar and no foreground service
 * (D-W3-13, frame 27-android-rest.png).
 *
 * A logged set collapses to one line ("Set 2 logged · 22.5 kg × 10"), shown as
 * its own short notification while the ongoing one moves to the next set.
 */
object WorkoutSetNotification {
    /**
     * The "Live workout" channel (D-W14-12). Its own id, not the reminders'
     * `workout`, so the trainee can keep reminders quiet and still see the
     * running workout, and so the channel's lock-screen setting is its own.
     */
    const val CHANNEL_ID = "workout_live_v2"

    /**
     * The first Live workout channel (Z14-5). Android never changes an existing
     * channel's settings, so a phone holding it with other lock-screen settings
     * could not be fixed in place: it moved to `_v2` and this one is deleted.
     */
    const val LEGACY_CHANNEL_ID = "workout_live"
    const val CHANNEL_NAME = "Live workout"
    const val CHANNEL_DESCRIPTION = "Your workout while it runs, with a checkbox to log each set on the lock screen."

    const val ACTION_LOG_SET = "com.thefitbud.mobile.workout.LOG_SET"
    const val ACTION_SKIP_REST = "com.thefitbud.mobile.workout.SKIP_REST"

    /** The ongoing set notification; one workout at a time, so one id. */
    const val NOTIFICATION_ID = 7301

    /** The short "Set n logged · …" confirmation that follows a logged set. */
    const val LOGGED_NOTIFICATION_ID = 7302

    /** Header text when the app sent no workout name. */
    const val SUB_TEXT = "Workout"

    /** The rest state's collapsed title; the countdown sits in the header. */
    const val REST_TITLE = "Rest"

    data class SetState(
        val exerciseName: String,
        val setIndex: Int,
        val setCount: Int,
        val kilograms: Double,
        val reps: Int,
        val planKilograms: Double,
        val planReps: Int,
        /** Null when there is no previous value: no "Last" line is shown. */
        val lastKilograms: Double?,
        val lastReps: Int?,
        val loggedLine: String?,
        val finished: Boolean,
        val openUrl: String,
        /** "Lower body B": the header, next to the app name. */
        val workoutName: String = "",
        /**
         * End of the running rest, epoch ms, or null when there is no rest
         * (LA1c's field, same meaning on both platforms). The app sends one
         * update when rest starts and one when it ends or is skipped.
         */
        val restEndsAt: Long? = null,
        /** Full rest length in seconds, as the app set it. */
        val restSeconds: Int? = null,
        /**
         * From JS (`lastExercise === false`). While true, logSet must not set
         * finished (Z12-48 / Z12-57).
         */
        val moreExercisesRemain: Boolean = false,
        /**
         * When the workout notification was first posted, epoch ms: the
         * TR-15d elapsed timer counts up from it (iOS: `startedAt`). Null for
         * a state stored by a build before Z14-5; then no timer is shown.
         */
        val startedAt: Long? = null,
    )

    /** True while a rest countdown is still running at `now` (epoch ms). */
    fun resting(state: SetState, now: Long = System.currentTimeMillis()): Boolean {
        if (state.finished) return false
        val endsAt = state.restEndsAt ?: return false
        return endsAt > now
    }

    /**
     * Skip rest, from the notification's own button. It clears rest and
     * nothing else: the set, the values and the outbox are untouched, so the
     * trainee lands on the next set exactly as the countdown running out would
     * have left them.
     */
    fun skipRest(state: SetState): SetState = state.copy(restEndsAt = null, restSeconds = null)

    fun logSet(state: SetState): SetState {
        if (state.finished) return state
        val effectiveReps = if (state.reps > 0) state.reps else state.planReps
        val logged =
            if (effectiveReps > 0) {
                "Set ${state.setIndex} logged · ${formatLoad(state.kilograms, effectiveReps)}"
            } else {
                state.loggedLine
            }
        val next = state.setIndex + 1
        val pastLastSet = next > state.setCount
        // Never end the workout while more exercises remain; JS owns advance.
        val finished = pastLastSet && !state.moreExercisesRemain
        return state.copy(
            loggedLine = logged,
            lastKilograms = if (effectiveReps > 0) state.kilograms else state.lastKilograms,
            lastReps = if (effectiveReps > 0) effectiveReps else state.lastReps,
            setIndex = if (pastLastSet) state.setIndex else next,
            kilograms = state.planKilograms,
            reps = state.planReps,
            finished = finished,
            // A new set never inherits the previous set's countdown; the app
            // sends the next rest, as it does for a set logged in the app.
            restEndsAt = null,
            restSeconds = null,
        )
    }

    /** "Set 3 of 3" (TR-15d). */
    fun setLine(state: SetState): String = "Set ${state.setIndex} of ${state.setCount}"

    /** "Romanian deadlift · Set 3 of 3": the collapsed title and the rest view's next line. */
    fun titleLine(state: SetState): String = "${state.exerciseName} · ${setLine(state)}"

    /** "22.5 kg × 10" or "12 reps": what Log will record. */
    fun valuesLine(state: SetState): String {
        val reps = if (state.reps > 0) state.reps else state.planReps
        return formatLoad(state.kilograms, reps)
    }

    /** "Next · Romanian deadlift · Set 3 of 3" (frame 27-android-rest). */
    fun nextLine(state: SetState): String = "Next · ${titleLine(state)}"

    /** The Skip rest button's label for TalkBack: what skipping leads to. */
    fun skipRestDescription(state: SetState): String =
        "Skip rest, next: ${titleLine(state)}, ${valuesLine(state)}"

    /** "Log 40 kg × 10" / "Log 12 reps" (TR-15d; the iOS button's words). */
    fun logSetLabel(state: SetState): String = "Log ${valuesLine(state)}"

    /**
     * The ongoing notification. Not dismissible while the workout runs, no
     * sound (silent post on a silent channel), and it opens the workout when
     * tapped.
     */
    fun build(context: Context, state: SetState): Notification {
        if (resting(state)) return buildResting(context, state)
        val expanded = RemoteViews(context.packageName, R.layout.fitbud_workout_set)
        val collapsed = RemoteViews(context.packageName, R.layout.fitbud_workout_set_collapsed)
        for (views in listOf(expanded, collapsed)) bindSet(context, views, state)

        val open = openIntent(context, state.openUrl)
        val builder =
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(smallIcon(context))
                // Text for surfaces that ignore the custom views (and accessibility).
                .setContentTitle(titleLine(state))
                .setContentText(valuesLine(state))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                // No DecoratedCustomViewStyle: the dark card draws its own header.
                .setCustomContentView(collapsed)
                .setCustomBigContentView(expanded)
        if (open != null) builder.setContentIntent(open)
        return builder.build()
    }

    /** One binding for the collapsed and the expanded set layout (same view ids). */
    private fun bindSet(context: Context, views: RemoteViews, state: SetState) {
        views.setTextViewText(R.id.fitbud_workout_name, state.workoutName.ifBlank { SUB_TEXT })
        bindElapsed(views, state.startedAt)
        views.setTextViewText(R.id.fitbud_workout_exercise, state.exerciseName)
        views.setTextViewText(R.id.fitbud_workout_set, setLine(state))
        views.setTextViewText(R.id.fitbud_workout_load, valuesLine(state))
        if (state.finished) {
            // Finished: the load only, no checkbox.
            views.setViewVisibility(R.id.fitbud_workout_log, android.view.View.GONE)
        } else {
            views.setViewVisibility(R.id.fitbud_workout_log, android.view.View.VISIBLE)
            views.setContentDescription(R.id.fitbud_workout_log, logSetLabel(state))
            views.setOnClickPendingIntent(
                R.id.fitbud_workout_log,
                action(context, ACTION_LOG_SET, REQUEST_LOG_SET),
            )
        }
    }

    /** The header's elapsed workout time: the device counts up from `startedAt`. */
    private fun bindElapsed(views: RemoteViews, startedAt: Long?) {
        if (startedAt == null) {
            views.setViewVisibility(R.id.fitbud_workout_timer, android.view.View.GONE)
            return
        }
        views.setViewVisibility(R.id.fitbud_workout_timer, android.view.View.VISIBLE)
        // The Chronometer counts on the elapsed-realtime clock, so the wall clock
        // start is carried over to it once, here.
        val base = android.os.SystemClock.elapsedRealtime() - (System.currentTimeMillis() - startedAt)
        views.setChronometer(R.id.fitbud_workout_timer, base, null, true)
        views.setChronometerCountDown(R.id.fitbud_workout_timer, false)
    }

    /**
     * The same ongoing notification during rest (frame 27-android-rest.png):
     * the countdown, what was just logged, what comes next and Skip rest
     * (no Open button: the card opens the workout). No set controls — the trainee is resting, not entering a set.
     *
     * The countdown is a Chronometer in both custom views: the device
     * counts down on its own, so one post covers the whole rest. Nothing here
     * reposts per second, and no JS timer drives it.
     *
     * There is no progress bar and no foreground service, by decision
     * (D-W3-13, Firoz, 3 Nov 2026), and the redrawn frame
     * 27-android-rest.png shows none. A notification bar only moves when the
     * app reposts, and a rest cannot be reposted reliably: alarms while the
     * device is idle are inexact and rate limited (see RestAlarm), and a
     * foreground service costs battery and needs a declared service type for
     * Play. The Chronometer is kept exact by the system from this one post.
     * Do not add a ProgressBar, setProgress or another alarm for rest.
     */
    private fun buildResting(context: Context, state: SetState): Notification {
        val endsAt = state.restEndsAt ?: return build(context, skipRest(state))
        val expanded = RemoteViews(context.packageName, R.layout.fitbud_workout_rest)
        val collapsed = RemoteViews(context.packageName, R.layout.fitbud_workout_rest_collapsed)
        // The Chronometer counts on the elapsed-realtime clock, so the wall
        // clock end is carried over to it once, here.
        val base = android.os.SystemClock.elapsedRealtime() + (endsAt - System.currentTimeMillis())
        val skip = action(context, ACTION_SKIP_REST, REQUEST_SKIP_REST)
        for (views in listOf(expanded, collapsed)) {
            views.setTextViewText(R.id.fitbud_rest_name, state.workoutName.ifBlank { SUB_TEXT })
            views.setChronometer(R.id.fitbud_rest_timer, base, null, true)
            views.setChronometerCountDown(R.id.fitbud_rest_timer, true)
            views.setContentDescription(R.id.fitbud_rest_skip, skipRestDescription(state))
            views.setOnClickPendingIntent(R.id.fitbud_rest_skip, skip)
        }

        val logged = state.loggedLine
        if (logged == null) {
            expanded.setViewVisibility(R.id.fitbud_rest_logged, android.view.View.GONE)
        } else {
            expanded.setViewVisibility(R.id.fitbud_rest_logged, android.view.View.VISIBLE)
            expanded.setTextViewText(R.id.fitbud_rest_logged, logged)
        }

        expanded.setTextViewText(R.id.fitbud_rest_next, nextLine(state))
        expanded.setTextViewText(R.id.fitbud_rest_next_weight, formatKg(state.kilograms))
        expanded.setTextViewText(R.id.fitbud_rest_next_reps, "× ${state.reps}")
        expanded.setContentDescription(
            R.id.fitbud_rest_next_row,
            "${nextLine(state)}, ${valuesLine(state)}",
        )

        val open = openIntent(context, state.openUrl)
        val builder =
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(smallIcon(context))
                .setContentTitle(REST_TITLE)
                .setContentText(logged ?: nextLine(state))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                // No DecoratedCustomViewStyle: the dark card draws its own header.
                .setCustomContentView(collapsed)
                .setCustomBigContentView(expanded)
        if (open != null) builder.setContentIntent(open)
        return builder.build()
    }

    /** "Set 1 logged · 20 kg × 10" on its own line, dismissible (frame 27-android). */
    fun buildLogged(context: Context, state: SetState, loggedLine: String): Notification {
        val open = openIntent(context, state.openUrl)
        val builder =
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(smallIcon(context))
                .setContentTitle(loggedLine)
                .setAutoCancel(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        if (open != null) builder.setContentIntent(open)
        return builder.build()
    }

    /** No-op when the trainee has notifications off, which is never worked around. */
    @SuppressLint("MissingPermission")
    fun show(context: Context, state: SetState) {
        if (!notificationsEnabled(context)) return
        ensureChannel(context)
        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, build(context, state))
    }

    @SuppressLint("MissingPermission")
    fun showLogged(context: Context, state: SetState, loggedLine: String) {
        if (!notificationsEnabled(context)) return
        ensureChannel(context)
        NotificationManagerCompat.from(context)
            .notify(LOGGED_NOTIFICATION_ID, buildLogged(context, state, loggedLine))
    }

    /** Takes the ongoing notification down; the logged line stays, as in the frame. */
    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }

    /**
     * Takes both down. The session is over — after the last set the ongoing
     * notification goes but the confirmation stays until here, so the trainee
     * is never left with a card to swipe away by hand.
     */
    fun cancelAll(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        manager.cancel(NOTIFICATION_ID)
        manager.cancel(LOGGED_NOTIFICATION_ID)
    }

    /**
     * False when the trainee turned FitBud's notifications — or the Live
     * workout channel — off, or has not granted POST_NOTIFICATIONS on
     * Android 13+.
     */
    fun notificationsEnabled(context: Context): Boolean {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return false
        // Absent is not "off": ensureChannel creates it on the way to posting.
        val channel = manager.getNotificationChannel(CHANNEL_ID) ?: return true
        return channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    /** The channel's settings, separate from posting so a unit test can read them. */
    fun channel(): NotificationChannel =
        NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = CHANNEL_DESCRIPTION
            // Silent: a running workout never rings or buzzes on an update.
            setSound(null, null)
            enableVibration(false)
            enableLights(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

    /**
     * Created natively, here, because the button receiver runs with no JS
     * runtime — after a force-stop it is the first thing to post — and a
     * notification on a channel that does not exist is dropped. Creating one
     * that already exists changes nothing, and re-creating a channel the
     * trainee turned off does not turn it back on: the system keeps their
     * settings. minSdk is 26, so NotificationChannel always exists.
     */
    private fun ensureChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        // Deleting a channel that does not exist is a no-op.
        manager.deleteNotificationChannel(LEGACY_CHANNEL_ID)
        manager.createNotificationChannel(channel())
    }

    private const val REQUEST_LOG_SET = 7315
    private const val REQUEST_OPEN = 7316
    private const val REQUEST_SKIP_REST = 7317

    /** An explicit, app-private broadcast: no other app can press these buttons. */
    private fun action(context: Context, action: String, requestCode: Int): PendingIntent {
        val intent =
            Intent(context, WorkoutSetActionReceiver::class.java)
                .setAction(action)
                .setPackage(context.packageName)
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** fitbud://workout/{assignmentId}, handled by the app's deep link routing. */
    private fun openIntent(context: Context, openUrl: String): PendingIntent? {
        if (openUrl.isBlank()) return null
        val intent =
            Intent(Intent.ACTION_VIEW, Uri.parse(openUrl))
                .setPackage(context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(
            context,
            REQUEST_OPEN,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /**
     * The FitBud mark, white on transparent (res/drawable/ic_fitbud_notification).
     *
     * It ships with the module rather than being resolved by name: the app has
     * no generated `notification_icon` for this module to rely on, and the
     * launcher icon is an adaptive icon with an opaque background layer, which
     * the shade — which draws a small icon as an alpha silhouette — would
     * render as a solid blob. The launcher icon stays as a last resort only,
     * because a notification without a small icon throws.
     */
    private fun smallIcon(context: Context): Int {
        val icon = R.drawable.ic_fitbud_notification
        return try {
            context.resources.getResourceTypeName(icon)
            icon
        } catch (error: android.content.res.Resources.NotFoundException) {
            context.applicationInfo.icon
        }
    }

    internal fun formatKg(value: Double): String {
        val rounded = kotlin.math.round(value * 10.0) / 10.0
        return if (rounded % 1.0 == 0.0) rounded.toInt().toString() else rounded.toString()
    }

    /** Bodyweight (kg ≤ 0) → "12 reps"; weighted → "40 kg × 10". Never "0 kg". */
    internal fun formatLoad(kilograms: Double, reps: Int): String =
        if (kilograms <= 0.0) "$reps reps" else "${formatKg(kilograms)} kg × $reps"
}
