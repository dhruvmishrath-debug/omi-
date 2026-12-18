// Expo's generated project ships a different debug signing key. Use the
// developer's Android debug certificate for the registered Google client.
const {withAppBuildGradle} = require('expo/config-plugins');

module.exports = config => withAppBuildGradle(config, result => {
  const gradle = result.modResults;
  const localKey = 'storeFile new File(System.getProperty("user.home"), ".android/debug.keystore")';
  if (!gradle.contents.includes(localKey)) {
    const updated = gradle.contents.replace(/storeFile\s+file\(['"]debug\.keystore['"]\)/, localKey);
    if (updated === gradle.contents) throw new Error('Check the Expo debug signing configuration for Google login.');
    gradle.contents = updated;
  }
  return result;
});
