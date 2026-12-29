import {createContext, useCallback, useEffect, useRef, useState} from 'react';
import {NativeModules, Platform, TurboModuleRegistry} from 'react-native';

type Profile = {id: string; name: string; email: string; photo?: string | null};
type Action = 'restore' | 'in' | 'out';

export const supportsGoogle = !!NativeModules.OmiGoogle ||
  (Platform.OS === 'android' && !!TurboModuleRegistry.get('RNGoogleSignin'));

async function account(action: Action): Promise<Profile | null> {
  if (Platform.OS !== 'android') return NativeModules.OmiGoogle.account(action);
  // Play services selects the Android OAuth client by application ID + certificate.
  // Never pass an Android or desktop client ID as a webClientId.
  const {GoogleSignin} = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({scopes: ["https://www.googleapis.com/auth/drive.appdata"]});
  if (action === 'out') {
    await GoogleSignin.signOut();
    return null;
  }
  if (action === 'restore' && !GoogleSignin.hasPreviousSignIn()) return null;
  if (action === 'in' && await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog: true}) === false) {
    throw Object.assign(new Error('Play services unavailable'), {code:'PLAY_SERVICES_NOT_AVAILABLE'});
  }
  const result = action === 'in' ? await GoogleSignin.signIn() : await GoogleSignin.signInSilently();
  if (result.type !== 'success') return null;
  const {id, email, name, photo} = result.data.user;
  return {id, email, name: name || email, photo};
}

export function useGoogleAccount() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(supportsGoogle);
  const [error, setError] = useState('');
  const active = useRef(false);
  const run = useCallback(async (action: Action) => {
    if (!supportsGoogle || active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      setProfile(await account(action));
    } catch (e) {
      const code = (e as {code?: string})?.code;
      setError(code === 'google_login' && e instanceof Error ? e.message :
        String(code) === '10' || code === 'DEVELOPER_ERROR' || /DEVELOPER_ERROR/.test(String(e)) ?
          'Google cannot verify this build. The publisher must register the Android package and the signing certificate SHA-1 in Google Cloud.' :
        code === 'PLAY_SERVICES_NOT_AVAILABLE' ? 'Update or enable Google Play services, then retry sign-in.' :
        String(code) === '7' ? 'Google sign-in is offline. Check your network and retry.' :
        action === 'out' ? 'Could not sign out. Try again.' : 'Google sign-in failed. Check your connection and try again.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => { void run('restore'); }, [run]);
  return {profile, busy, error, label: busy ? 'Please wait…' : profile ? 'Sign out' : 'Sign in with Google',
    toggle: () => { void run(profile ? 'out' : 'in'); }};
}

export const GoogleAccount = createContext<ReturnType<typeof useGoogleAccount> | null>(null);
