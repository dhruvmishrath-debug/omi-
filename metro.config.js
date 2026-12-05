const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);
const macOSReactNativePath = path.resolve(
  __dirname,
  'node_modules/react-native-macos',
);

const config = {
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
  serializer: {
    getModulesRunBeforeMainModule: () => [
      path.join(macOSReactNativePath, 'Libraries/Core/InitializeCore.js'),
    ],
  },
};

module.exports = mergeConfig(defaultConfig, config);
