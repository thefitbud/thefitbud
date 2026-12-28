const fs = require("fs");
const { IOSConfig, withFinalizedMod } = require("expo/config-plugins");

/**
 * iPhone is 1, iPad is 2. Expo's `ios.supportsTablet: false` writes
 * TARGETED_DEVICE_FAMILY = 1 on the host app during the xcodeproj mod.
 * @bacons/apple-targets 0.2.1 then adds FitBudLiveActivity in a later
 * `xcodeProjectBeta2` mod and hardcodes TARGETED_DEVICE_FAMILY "1,2".
 * This finalized mod runs after both and pins every family in the pbxproj
 * to iPhone, so the App Store binary has no iPad device family.
 */

const UNIVERSAL_DEVICE_FAMILY = /TARGETED_DEVICE_FAMILY = "?1,2"?;/g;

/** @param {import('@expo/config').ExpoConfig} config */
function isIphoneOnly(config) {
  return config.ios?.supportsTablet !== true && config.ios?.isTabletOnly !== true;
}

/** @param {string} contents */
function pinPbxprojToIphone(contents) {
  return contents.replace(UNIVERSAL_DEVICE_FAMILY, "TARGETED_DEVICE_FAMILY = 1;");
}

/**
 * @param {import('@expo/config').ExpoConfig} config
 */
function withIosDeviceFamily(config) {
  if (!isIphoneOnly(config)) return config;
  return withFinalizedMod(config, [
    "ios",
    async (cfg) => {
      const projectPath = IOSConfig.Paths.getPBXProjectPath(cfg.modRequest.projectRoot);
      const contents = fs.readFileSync(projectPath, "utf8");
      const next = pinPbxprojToIphone(contents);
      if (next !== contents) fs.writeFileSync(projectPath, next);
      return cfg;
    },
  ]);
}

module.exports = withIosDeviceFamily;
module.exports.isIphoneOnly = isIphoneOnly;
module.exports.pinPbxprojToIphone = pinPbxprojToIphone;
