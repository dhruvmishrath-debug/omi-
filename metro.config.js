const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');
const fs = require('fs');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);
const linkedMacOSReactNativePath = path.resolve(
  __dirname,
  'node_modules/react-native-macos',
);
// Some Omi checkouts reuse a shared node_modules folder through symlinks.
// Metro resolves the symlinked package only when its real node_modules root is
// part of the file map.
const macOSReactNativePath = fs.realpathSync(linkedMacOSReactNativePath);

const config = {
  watchFolders: [path.dirname(macOSReactNativePath)],
  resolver: {
    platforms: [...defaultConfig.resolver.platforms, 'macos'],
    resolveRequest(context, moduleName, platform) {
      if (
        platform === 'macos' &&
        (moduleName === 'react-native' || moduleName.startsWith('react-native/'))
      ) {
        const subpath = moduleName.slice('react-native'.length).replace(/^\//, '');
        return context.resolveRequest(
          context,
          path.join(macOSReactNativePath, subpath || 'index.js'),
          platform,
        );
      }

      return context.resolveRequest(context, moduleName, platform);
    },
  },
};

module.exports = mergeConfig(defaultConfig, config);
