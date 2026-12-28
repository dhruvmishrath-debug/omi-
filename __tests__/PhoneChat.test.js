import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import PhoneChat from '../companion/expo/PhoneChat';
import Storage from '@react-native-async-storage/async-storage';
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => 'Icon' }), {
  virtual: true,
});
jest.mock('expo-file-system', () => ({ File: class {}, Paths: {} }), {
  virtual: true,
});
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }), {
  virtual: true,
});
jest.mock(
  'expo-audio',
  () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }),
  { virtual: true },
);
jest.mock('expo-image-picker', () => ({}), { virtual: true });
jest.mock('expo-clipboard', () => ({}), { virtual: true });
jest.mock(
  '@react-native-async-storage/async-storage',
  () => ({ getItem: async () => null, setItem: jest.fn(async () => {}) }),
  { virtual: true },
);
test('Expo launches, opens settings and persists appearance without pairing', async () => {
  let app;
  await act(async () => {
    app = Renderer.create(
      <PhoneChat>
        <Companion />
      </PhoneChat>,
    );
  });
  function Companion() {
    return null;
  }
  expect(app.root.findByType(Companion).props.visible).toBe(false);
  await act(async () =>
    app.root.findByProps({ accessibilityLabel: 'Settings' }).props.onPress(),
  );
  const pink = app.root.findAll(
    n => n.props.children === 'Pink' && typeof n.props.onPress === 'function',
  )[0];
  await act(async () => pink.props.onPress());
  expect(Storage.setItem).toHaveBeenCalledWith('omi.phone.appearance', 'pink');
  await act(async () => app.unmount());
});
