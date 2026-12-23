// C-696: what Android needs that app.json cannot say without changing the iPhone. The app turns with the device there (a
// handheld is held on its side; app.json's portrait is the iPhone's), and it may speak plain http, as the companion at home
// does -- iOS has its own exceptions for the same in app.json.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = (config) => withAndroidManifest(config, (c) => {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
  app.$['android:usesCleartextTraffic'] = 'true';
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
  main.$['android:screenOrientation'] = 'fullUser';
  // a controller coming or going must not start the app again, which would lose what was played since the last save
  const kept = new Set((main.$['android:configChanges'] ?? '').split('|').filter(Boolean));
  ['keyboard', 'keyboardHidden', 'navigation', 'orientation', 'screenSize', 'smallestScreenSize', 'screenLayout', 'uiMode', 'density'].forEach((k) => kept.add(k));
  main.$['android:configChanges'] = [...kept].join('|');
  return c;
});
