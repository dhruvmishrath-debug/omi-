import React from 'react';
import {NativeModules, TextInput} from 'react-native';
import ReactTestRenderer, {act} from 'react-test-renderer';
import {StudioScreen} from '../companion/StudioScreen';
import {DesktopTheme, palettes} from '../companion/DesktopUI';
import {askProvider, type ProviderConfig} from '../models';

jest.mock('../models', () => ({
  ...jest.requireActual('../models'),
  askProvider: jest.fn(),
}));

const local: ProviderConfig = {
  id: 'local', kind: 'Ollama', label: 'Omi Local',
  baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2:3b',
};

async function mount(providers: ProviderConfig[] = []) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <DesktopTheme.Provider value={palettes.dark}>
        <StudioScreen workspace="" providers={providers} onChooseWorkspace={jest.fn()} onOpenChat={jest.fn()} onOpenSkyConfirm={jest.fn(async () => false)} />
      </DesktopTheme.Provider>,
    );
  });
  return renderer;
}

function textNode(renderer: ReactTestRenderer.ReactTestRenderer, text: string) {
  const result = renderer.root.findAll(node => typeof node.props.onPress === 'function'
    && node.findAll(child => child.props.children === text).length > 0).at(-1);
  if (!result) throw new Error(`Missing button text: ${text}`);
  return result;
}

async function pressText(renderer: ReactTestRenderer.ReactTestRenderer, text: string) {
  await act(async () => { textNode(renderer, text).props.onPress(); });
}

async function fill(renderer: ReactTestRenderer.ReactTestRenderer, label: string, value: string) {
  const input = renderer.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === label);
  if (!input) throw new Error(`Missing input: ${label}`);
  await act(async () => { input.props.onChangeText(value); });
}

function hasRenderedText(renderer: ReactTestRenderer.ReactTestRenderer, value: string) {
  return JSON.stringify(renderer.toJSON()).includes(value);
}

afterEach(() => { jest.clearAllMocks(); jest.restoreAllMocks(); });

test('Tiny Worlds creates an offline opening scene, offers choices, and restarts', async () => {
  const renderer = await mount();
  try {
    await pressText(renderer, 'Create opening scene');
    expect(hasRenderedText(renderer, 'stepped into')).toBe(true);
    expect(hasRenderedText(renderer, 'Follow the glowing map')).toBe(true);
    expect(askProvider).not.toHaveBeenCalled();
    await pressText(renderer, 'Restart story');
    expect(hasRenderedText(renderer, 'stepped into')).toBe(false);
  } finally { await act(async () => renderer.unmount()); }
});

test('Tiny Worlds uses an available local provider and preserves the scene context', async () => {
  jest.mocked(askProvider).mockResolvedValueOnce('Mira found a paper moon.');
  const renderer = await mount([local]);
  try {
    await pressText(renderer, 'Create opening scene');
    expect(askProvider).toHaveBeenCalledWith(local, [expect.objectContaining({
      role: 'user', text: expect.stringContaining('Character: Mira, a curious little stargazer'),
    })], '', 'Ask');
    expect(hasRenderedText(renderer, 'Mira found a paper moon.')).toBe(true);
  } finally { await act(async () => renderer.unmount()); }
});

test('Data Detective loads and summarizes the included CSV locally', async () => {
  const renderer = await mount();
  try {
    await pressText(renderer, 'Data Detective');
    expect(renderer.root.findAll(node => node.props.children === '8').length).toBeGreaterThan(0);
    expect(hasRenderedText(renderer, '8 data rows loaded')).toBe(true);
    expect(hasRenderedText(renderer, 'Sample shop data')).toBe(true);
  } finally { await act(async () => renderer.unmount()); }
});

test('Front Desk requires review before saving and persists a confirmed booking locally', async () => {
  const previous = NativeModules.OmiSecureStore;
  const setPreference = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {setPreference};
  const renderer = await mount();
  try {
    await pressText(renderer, 'Front Desk');
    await fill(renderer, 'Your name', 'Asha');
    await pressText(renderer, 'Review appointment');
    expect(hasRenderedText(renderer, 'Confirm before saving')).toBe(true);
    await pressText(renderer, 'Confirm booking');
    expect(setPreference).toHaveBeenCalledWith('studioBookings', expect.stringContaining('"name":"Asha"'));
  } finally {
    await act(async () => renderer.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('Live Desk opens normal Omi chat and does not show upstream licensing controls', async () => {
  const onOpenChat = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => { renderer = ReactTestRenderer.create(
    <DesktopTheme.Provider value={palettes.dark}>
      <StudioScreen workspace="" providers={[]} onChooseWorkspace={jest.fn()} onOpenChat={onOpenChat} onOpenSkyConfirm={jest.fn(async () => false)} />
    </DesktopTheme.Provider>,
  ); });
  try {
    await pressText(renderer, 'Live Desk');
    expect(hasRenderedText(renderer, 'Open upstream source and license')).toBe(false);
    await fill(renderer, 'What should Omi help with?', 'Open Calculator and show me 8 × 7');
    await pressText(renderer, 'Continue as a normal Omi chat');
    expect(onOpenChat).toHaveBeenCalledWith('Open Calculator and show me 8 × 7');
  } finally { await act(async () => renderer.unmount()); }
});
