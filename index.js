/**
 * @format
 */

import 'react-native/Libraries/Core/InitializeCore';
import React from 'react';
import { AppRegistry, Clipboard, Platform } from 'react-native';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return require('./App').default;
  }
  const MobileApp = require('./companion/MobileApp').default;
  const copyText = async text => {
    Clipboard.setString(text);
    return true;
  };
  return function NativeCompanion() {
    return <MobileApp copyText={copyText} />;
  };
});
