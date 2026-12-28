import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {NativeModules, Platform} from 'react-native';
import {useGoogleAccount} from '../companion/GoogleAccount';

jest.mock('react-native', () => ({
  NativeModules: {OmiGoogle: {account: jest.fn()}},
  Platform: {OS: 'macos'},
  TurboModuleRegistry: {get: () => ({})},
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(), hasPreviousSignIn: () => false,
    hasPlayServices: jest.fn(), signIn: jest.fn(), signOut: jest.fn(),
  },
}));

const profile = {id: '123', name: 'Tester', email: 'test@example.com'};
let current: ReturnType<typeof useGoogleAccount>;
function Probe() {
  current = useGoogleAccount();
  return null;
}

test('Mac restores the profile, signs out and guards repeated sign-in clicks', async () => {
  const native = NativeModules.OmiGoogle.account as jest.Mock;
  native.mockResolvedValueOnce(profile).mockResolvedValueOnce(null).mockResolvedValueOnce(profile);
  let app!: Renderer.ReactTestRenderer;
  await act(async () => { app = Renderer.create(<Probe />); });
  expect(current.profile).toEqual(profile);
  await act(async () => current.toggle());
  expect(current.profile).toBeNull();
  await act(async () => { current.toggle(); current.toggle(); });
  expect(current.profile).toEqual(profile);
  expect(native.mock.calls).toEqual([['restore'], ['out'], ['in']]);
  await act(async () => app.unmount());
});

test('Android handles cancellation, retry and logout without exposing credentials', async () => {
  Object.assign(Platform, {OS: 'android'});
  const {GoogleSignin} = require('@react-native-google-signin/google-signin');
  GoogleSignin.signIn.mockResolvedValueOnce({type: 'cancelled'})
    .mockResolvedValueOnce({type: 'success', data: {user: profile, idToken: 'private'}});
  let app!: Renderer.ReactTestRenderer;
  await act(async () => { app = Renderer.create(<Probe />); });
  await act(async () => current.toggle());
  expect(current.profile).toBeNull();
  expect(current.error).toBe('');
  await act(async () => current.toggle());
  expect(current.profile).toEqual(profile);
  await act(async () => current.toggle());
  expect(GoogleSignin.signOut).toHaveBeenCalledTimes(1);
  expect(current.profile).toBeNull();
  await act(async () => app.unmount());
});

test('Android blocks unavailable Play services, reports certificate mismatch and can retry',async()=>{
  Object.assign(Platform,{OS:'android'});
  const {GoogleSignin:g}=require('@react-native-google-signin/google-signin');
  g.signIn.mockClear();
  g.hasPlayServices.mockResolvedValueOnce(false).mockResolvedValue(true);
  g.signIn.mockRejectedValueOnce({code:10}).mockResolvedValueOnce({type:'success',data:{user:profile}});
  let app!:Renderer.ReactTestRenderer;
  await act(async()=>{app=Renderer.create(<Probe/>);});
  await act(async()=>current.toggle());
  expect(g.signIn).not.toHaveBeenCalled();
  expect(current.error).toContain('Play services');
  await act(async()=>current.toggle());
  expect(current.error).toContain('SHA-1');
  await act(async()=>current.toggle());
  expect(current.profile).toEqual(profile);
  expect(current.error).toBe('');
  expect(g.configure).toHaveBeenLastCalledWith({scopes:['https://www.googleapis.com/auth/drive.appdata']});
  await act(async()=>app.unmount());
});
