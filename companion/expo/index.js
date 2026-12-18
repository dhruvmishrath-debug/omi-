import WelcomeAnimation from './WelcomeAnimation';
import { GoogleAccount, useGoogleAccount } from '../GoogleAccount';
import { registerRootComponent } from 'expo';
import { setStringAsync } from 'expo-clipboard';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import PhoneChat from './PhoneChat';
import MobileApp from '../MobileApp';
import { connectWithCode } from './wireless';

function PairingScanner({ onCode, onClose }) {
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);
  const insets = useSafeAreaInsets();
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          scannerStyles.container,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 },
        ]}
      >
        <Text style={scannerStyles.title}>Scan the Omi pairing QR</Text>
        {permission?.granted ? (
          <CameraView
            style={scannerStyles.camera}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (scanned.current) return;
              scanned.current = true;
              onCode(data);
            }}
          />
        ) : (
          <View style={scannerStyles.camera}>
            <Text style={scannerStyles.text}>
              Allow the camera to scan a pairing QR, or close this screen and
              paste the code.
            </Text>
            {permission?.canAskAgain && (
              <Pressable accessibilityRole="button" onPress={requestPermission}>
                <Text style={scannerStyles.button}>Allow camera</Text>
              </Pressable>
            )}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={onClose}>
          <Text style={scannerStyles.button}>Close scanner</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const scannerStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1B1B1B',
    paddingHorizontal: 16,
    gap: 14,
  },
  title: { color: '#F2F2F2', fontSize: 20, fontWeight: '600' },
  camera: { flex: 1, justifyContent: 'center' },
  text: { color: '#F2F2F2', padding: 12 },
  button: {
    color: '#F5A34A',
    textAlign: 'center',
    fontWeight: '600',
    padding: 14,
  },
});

function Companion() {
  const insets = useSafeAreaInsets();
  const account = useGoogleAccount();
  return (
    <GoogleAccount.Provider value={account}>
      <View
        style={{
          flex: 1,
          backgroundColor: '#101015',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        <PhoneChat>
          <MobileApp
            copyText={setStringAsync}
            insets={{ top: 0, bottom: 0, left: 0, right: 0 }}
            wirelessConnect={connectWithCode}
            PairingScanner={PairingScanner}
          />
        </PhoneChat>
        <WelcomeAnimation />
      </View>
    </GoogleAccount.Provider>
  );
}

function App() {
  return (
    <SafeAreaProvider>
      <Companion />
    </SafeAreaProvider>
  );
}

registerRootComponent(App);
