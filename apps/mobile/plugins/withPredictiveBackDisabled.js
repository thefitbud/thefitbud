const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const ATTRIBUTE = "android:enableOnBackInvokedCallback";

/**
 * Keeps hardware back and the back gesture reaching React Native's BackHandler
 * on Android 16 (D-W14-24).
 *
 * The app targets SDK 36 (Play requirement, Z12-62e). For an app that targets
 * 36 on Android 16, predictive back is on by default: the system stops calling
 * `Activity.onBackPressed()` and no longer dispatches KEYCODE_BACK. React
 * Native 0.76's `ReactActivity` only hears back through `onBackPressed()`, so
 * every BackHandler listener (useHardwareBack, PushedScreen, both shells, the
 * active workout) went silent and back closed the app.
 *
 * `android:enableOnBackInvokedCallback="false"` on <application> is the
 * documented opt-out, and it is exactly what Expo SDK 54+ writes for its
 * `android.predictiveBackGestureEnabled: false` default. SDK 52 has no such key,
 * so this plugin writes the attribute until the SDK upgrade brings it.
 *
 * @param {import('@expo/config').ExpoConfig} config
 */
function withPredictiveBackDisabled(config) {
  return withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$ = { ...application.$, [ATTRIBUTE]: "false" };
    return mod;
  });
}

module.exports = withPredictiveBackDisabled;
module.exports.ATTRIBUTE = ATTRIBUTE;
