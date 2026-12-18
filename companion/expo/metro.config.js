const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const companionDirectory = path.resolve(__dirname, '..');
const assetsDirectory = path.resolve(companionDirectory, '../assets');
const entryPoint = path.join(__dirname, 'index.js');
const sharedEntryPoint = path.join(companionDirectory, 'MobileApp.tsx');
const resolveRequest = config.resolver.resolveRequest;

config.watchFolders.push(companionDirectory);
config.watchFolders.push(assetsDirectory);
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // The shared screen lives outside the Expo package. Resolve its dependencies
  // with Expo's React and React Native versions instead of the desktop versions.
  const isSharedSource = context.originModulePath === sharedEntryPoint
    || context.originModulePath === path.join(companionDirectory, 'GoogleAccount.ts')
    || context.originModulePath === path.join(companionDirectory, 'GoogleSync.ts')
    || context.originModulePath.startsWith(assetsDirectory + path.sep);
  const isSharedDependency = isSharedSource && !moduleName.startsWith('.');
  const resolutionContext = isSharedDependency ? { ...context, originModulePath: entryPoint } : context;
  return (resolveRequest ?? context.resolveRequest)(resolutionContext, moduleName, platform);
};

module.exports = config;
