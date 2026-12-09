// The iOS 27 SDK ends an app at launch unless it uses scenes. Expo 57 has the scene delegate (ExpoAppSceneDelegate), but the
// project it generates does not use it yet. When it does, this fails with a message: take it out of app.json then.
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const CLASS = 'class AppDelegate: ExpoAppDelegate {';
const WINDOW = /#if os\(iOS\) \|\| os\(tvOS\)\n    window = UIWindow[\s\S]*?#endif\n\n/;

module.exports = (config) => {
  config = withInfoPlist(config, (c) => {
    c.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          { UISceneConfigurationName: 'Default', UISceneDelegateClassName: 'EXExpoAppSceneDelegate' },
        ],
      },
    };
    return c;
  });
  return withAppDelegate(config, (c) => {
    const swift = c.modResults.contents;
    if (swift.includes('ExpoReactNativeFactoryProvider')) return c; // done by an earlier prebuild
    if (!swift.includes(CLASS) || !WINDOW.test(swift)) throw new Error("plugins/withScenes.js: Expo's AppDelegate has changed; see if this plugin is still needed");
    c.modResults.contents = swift.replace(CLASS, 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {').replace(WINDOW, '');
    return c;
  });
};
