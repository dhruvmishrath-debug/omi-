import React from 'react';
import { Alert, DeviceEventEmitter, NativeModules } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App, { parseAppAction, parseComputerCommand, parseComputerCommands, parseWhatsAppDraft, parseWhatsAppSend } from '../App';
import { askProvider, getDefaultProvider, interpretLocalCommand, loadAutomations, loadLocalHistory, loadProviders, loadWorkspaces, OMI_LOCAL_MODEL, OMI_LOCAL_URL, saveLocalHistory, setDefaultProvider, type ProviderConfig } from '../models';

jest.mock('../models', () => ({
  ...jest.requireActual('../models'),
  askProvider: jest.fn(),
  interpretLocalCommand: jest.fn(),
  loadProviders: jest.fn(),
  loadAutomations: jest.fn(async () => []),
  saveProviders: jest.fn(async () => {}),
  removeProviderSecret: jest.fn(async () => {}),
  saveAutomations: jest.fn(async () => {}),
  getDefaultProvider: jest.fn(async () => 'test'),
  setDefaultProvider: jest.fn(async () => {}),
  loadWorkspaces: jest.fn(async () => ['/tmp/my-project']),
  loadLocalHistory: jest.fn(),
  saveLocalHistory: jest.fn(async () => {}),
  saveWorkspaces: jest.fn(async () => {}),
}));

const provider: ProviderConfig = {
  id: 'test',
  kind: 'Custom',
  label: 'Test model',
  model: 'test',
  baseUrl: 'https://example.invalid/v1',
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loadLocalHistory).mockResolvedValue({
    tasks: ['First chat', 'Second chat'],
    conversations: { 'First chat': [{ role: 'user', text: 'Hi' }], 'Second chat': [] },
    archivedTasks: [],
  });
  jest.mocked(loadProviders).mockResolvedValue([provider]);
  jest.mocked(loadWorkspaces).mockResolvedValue(['/tmp/my-project']);
  jest.mocked(loadAutomations).mockResolvedValue([]);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

async function mount() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => { renderer = ReactTestRenderer.create(<App />); });
  return renderer;
}

function byLabel(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const element = renderer.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function').at(-1);
  if (!element) throw new Error(`Missing control: ${label}`);
  return element;
}

async function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  await act(async () => byLabel(renderer, label).props.onPress());
}

async function draft(renderer: ReactTestRenderer.ReactTestRenderer, value: string) {
  const input = renderer.root.findAll(node => node.props.accessibilityLabel === 'Message Omi' && node.props.onChangeText).at(-1);
  await act(async () => input!.props.onChangeText(value));
}

async function fill(renderer: ReactTestRenderer.ReactTestRenderer, label: string, value: string) {
  const input = renderer.root.findAll(node => node.props.accessibilityLabel === label && node.props.onChangeText).at(-1);
  if (!input) throw new Error(`Missing input: ${label}`);
  await act(async () => input.props.onChangeText(value));
}

async function clickAlert(label: string) {
  const button = jest.mocked(Alert.alert).mock.lastCall?.[2]?.find(item => item.text === label);
  if (!button) throw new Error(`Missing alert action: ${label}`);
  await act(async () => { button.onPress?.(); });
}

test('opens Models settings when a saved model has an unrecognized provider badge', async () => {
  jest.mocked(loadProviders).mockResolvedValueOnce([
    { ...provider, kind: 'LegacyProvider' as ProviderConfig['kind'] },
  ]);
  const app = await mount();
  try {
    await press(app, 'Show sidebar');
    await press(app, 'Settings');
    const modelsTab = app.root.findAll(node =>
      node.props.accessibilityState
      && typeof node.props.onPress === 'function'
      && !!node.findAll(child => child.props.children === 'Models').length).at(-1);
    expect(modelsTab).toBeDefined();
    await act(async () => modelsTab!.props.onPress());
    expect(byLabel(app, 'Select Test model, test').props.accessibilityState.selected).toBe(true);
  } finally {
    await act(async () => app.unmount());
  }
});

test('API Keys settings offers a secure add flow and opens the provider form', async () => {
  const app = await mount();
  try {
    await press(app, 'Show sidebar');
    await press(app, 'Settings');
    await press(app, 'API Keys');
    expect(JSON.stringify(app.toJSON())).toContain('No cloud API keys connected. You can continue with free local models.');
    await press(app, 'Add an API key');
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Search model providers').length).toBeGreaterThan(0);
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Provider API key').length).toBeGreaterThan(0);
  } finally {
    await act(async () => app.unmount());
  }
});

test('runs a translated local Mac action only after showing it for approval', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = { openComputerTarget };
  jest.mocked(loadProviders).mockResolvedValueOnce([
    { ...provider, kind: 'Ollama', model: OMI_LOCAL_MODEL, baseUrl: OMI_LOCAL_URL },
  ]);
  jest.mocked(interpretLocalCommand).mockResolvedValueOnce('Open Calculator');
  const app = await mount();
  try {
    await draft(app, 'Mere liye Calculator zara kholo');
    await press(app, 'Send message');
    expect(interpretLocalCommand).toHaveBeenCalledWith('Mere liye Calculator zara kholo');
    expect(openComputerTarget).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    await press(app, 'Allow permission');
    expect(openComputerTarget).toHaveBeenCalledWith('Calculator', '');
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test.each([
  ['open crome and search dhruvmishra.online', 'Google Chrome'],
  ['open safary and search dhruvmishra.online', 'Safari'],
] as const)('routes "%s" directly to the requested browser after approval', async (prompt, browser) => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {
    openComputerTarget,
  };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, prompt);
    await press(app, 'Send message');
    await press(app, 'Cancel permission');
    expect(openComputerTarget).not.toHaveBeenCalled();
    await draft(app, prompt);
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(openComputerTarget).toHaveBeenCalledWith(browser, 'https://www.google.com/search?q=dhruvmishra.online');
    await press(app, 'Add to composer');
    await press(app, 'Plan');
    await draft(app, prompt);
    await press(app, 'Send message');
    expect(openComputerTarget).toHaveBeenCalledTimes(1);
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('Full access runs direct Ask and Code searches without a prompt but still confirms calls', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {
    openComputerTarget,
    getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'full-access' : null),
  };
  const app = await mount();
  try {
    await draft(app, 'open safary and search Swift & macOS');
    await press(app, 'Send message');
    expect(openComputerTarget).toHaveBeenCalledWith('Safari', 'https://www.google.com/search?q=Swift%20%26%20macOS');
    await press(app, 'Add to composer');
    await press(app, 'Code');
    await draft(app, 'open chrome and serch dhruvmishra.online');
    await press(app, 'Send message');
    expect(openComputerTarget).toHaveBeenCalledWith('Google Chrome', 'https://www.google.com/search?q=dhruvmishra.online');
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Allow permission')).toHaveLength(0);
    expect(askProvider).not.toHaveBeenCalled();
    await draft(app, 'FaceTime person@example.com');
    await press(app, 'Send message');
    await press(app, 'Cancel permission');
    expect(openComputerTarget).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('opens a link given after the browser name without starting screen control', () => {
  expect(parseComputerCommands('open this link in safari dhruvmishra.online'))
    .toEqual([{target: 'Safari', url: 'https://dhruvmishra.online'}]);
  expect(parseComputerCommands('open link in chrome: https://example.org/hello?q=1'))
    .toEqual([{target: 'Google Chrome', url: 'https://example.org/hello?q=1'}]);
  expect(parseComputerCommands('open this link in safari javascript:alert(1)')).toEqual([]);
});

test('hides Screen & System Audio Recording, Accessibility, Test screen and mouse, and OpenSky runtime rows in Computer use', async () => {
  const app = await mount();
  try {
    await press(app, 'Show sidebar');
    await press(app, 'Settings');
    await press(app, 'Computer use');
    expect(app.root.findAll(child => child.props.children === 'Screen & System Audio Recording')).toHaveLength(0);
    expect(app.root.findAll(child => child.props.children === 'Test screen and mouse')).toHaveLength(0);
    expect(app.root.findAll(child => child.props.children === 'Desktop control runtime')).toHaveLength(0);
    expect(app.root.findAll(child => child.props.children === 'Desktop engine')).toHaveLength(0);
    expect(app.root.findAll(child => child.props.children === 'Allow desktop control in chat')).toHaveLength(0);
    expect(app.root.findAll(child => child.props.children === 'Mac app controls').length).toBeGreaterThan(0);
  } finally {
    await act(async () => app.unmount());
  }
});

test('defaults to OpenCode CLI while keeping other configured models selectable', async () => {
  jest.mocked(loadProviders).mockResolvedValueOnce([provider]);
  jest.mocked(getDefaultProvider).mockResolvedValueOnce(null);
  const app = await mount();
  try {
    expect(byLabel(app, 'Model: OpenCode CLI · default')).toBeDefined();
    expect(app.root.findAll(node => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Desktop control '))).toHaveLength(0);
    await press(app, 'Model: OpenCode CLI · default');
    const menuItem = app.root.findAll(node => node.props.accessibilityRole === 'menuitem'
      && typeof node.props.onPress === 'function'
      && node.findAll(child => child.props.children === 'Test model · test').length > 0).at(-1);
    expect(menuItem).toBeDefined();
    await act(async () => menuItem!.props.onPress());
    expect(setDefaultProvider).toHaveBeenCalledWith('test');
    expect(byLabel(app, 'Model: Test model · test')).toBeDefined();
  } finally {
    await act(async () => app.unmount());
  }
});

test('copies the original prompt and reply and preserves indentation in code blocks', async () => {
  const previous = NativeModules.OmiSecureStore;
  const copyText = jest.fn(async () => true);
  NativeModules.OmiSecureStore = { copyText };
  const code = 'if ready:\n    print("yes")\n\n    finish()';
  const reply = ['Try this', '```python', code, '```'].join('\n');
  jest.mocked(loadLocalHistory).mockResolvedValueOnce({
    tasks: ['Copy example'],
    conversations: { 'Copy example': [{ role: 'user', text: 'Example prompt' }, { role: 'assistant', text: reply }] },
    archivedTasks: [],
  });
  const app = await mount();
  try {
    await press(app, 'Show sidebar');
    const chat = app.root.findAll(node => typeof node.props.onPress === 'function'
      && node.findAll(child => child.props.children === 'Copy example').length > 0).at(-1);
    await act(async () => chat!.props.onPress());
    await press(app, 'Copy prompt');
    await press(app, 'Copy reply');
    await press(app, 'Copy code');
    await draft(app, 'Unsent draft');
    await press(app, 'Copy draft');
    expect(copyText.mock.calls).toEqual([['Example prompt'], [reply], [code], ['Unsent draft']]);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('Mini requests use inline approval, keep the main draft, and save the reply', async () => {
  const previous = NativeModules.OmiShortcuts;
  const updateMiniState = jest.fn();
  NativeModules.OmiShortcuts = { updateMiniState, addListener: jest.fn(), removeListeners: jest.fn() };
  const app = await mount();
  try {
    await draft(app, 'Unsent main draft');
    jest.mocked(askProvider).mockResolvedValueOnce('Mini reply');
    await act(async () => {
      DeviceEventEmitter.emit('OmiMiniCommand', { action: 'send', id: 'sample-mini-request', text: 'Explain this code', mode: 'Plan' });
    });
    const approval = updateMiniState.mock.lastCall?.[0].approval;
    expect(approval).toMatchObject({ title: 'Send this request to your models?' });
    expect(askProvider).not.toHaveBeenCalled();

    await act(async () => {
      DeviceEventEmitter.emit('OmiMiniCommand', { action: 'allow', approvalId: approval.id });
    });

    expect(askProvider).toHaveBeenCalledWith(
      provider, expect.any(Array), '/tmp/my-project', 'Plan', [], expect.any(AbortSignal),
      expect.any(String), expect.any(Function), false,
    );
    expect(updateMiniState.mock.lastCall?.[0].reply).toMatchObject({ id: 'sample-mini-request', text: 'Mini reply' });
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Explain this code'].at(-1)).toMatchObject({ role: 'assistant', text: 'Mini reply' });
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Message Omi' && node.props.value === 'Unsent main draft').length).toBeGreaterThan(0);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiShortcuts = previous;
  }
});

test('Mini can resume a recent chat and start a separate chat without changing the main draft', async () => {
  const previousShortcuts = NativeModules.OmiShortcuts;
  const previousStore = NativeModules.OmiSecureStore;
  const updateMiniState = jest.fn();
  NativeModules.OmiShortcuts = { updateMiniState, addListener: jest.fn(), removeListeners: jest.fn() };
  NativeModules.OmiSecureStore = { getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'ask-sensitive' : null) };
  jest.mocked(loadLocalHistory).mockResolvedValueOnce({
    tasks: ['First chat', 'Archived chat'],
    conversations: { 'First chat': [{ role: 'user', text: 'Earlier question' }, { role: 'assistant', text: 'Earlier reply' }] },
    archivedTasks: ['Archived chat'],
  });
  jest.mocked(askProvider).mockResolvedValue('Mini reply');
  const app = await mount();
  const command = async (action: string, fields = {}) => {
    await act(async () => { DeviceEventEmitter.emit('OmiMiniCommand', { action, ...fields }); });
  };
  try {
    await draft(app, 'Unsent main draft');
    expect(updateMiniState.mock.lastCall?.[0].recentChats).toEqual(['First chat']);
    await command('selectChat', { chat: 'Archived chat' });
    expect(updateMiniState.mock.lastCall?.[0].chat).toBeNull();
    await command('selectChat', { chat: 'First chat' });
    expect(updateMiniState.mock.lastCall?.[0]).toMatchObject({ chat: 'First chat', reply: { text: 'Earlier reply' } });
    await command('send', { id: 'follow-up', text: 'Follow-up' });
    expect(jest.mocked(askProvider).mock.lastCall?.[1]).toEqual(expect.arrayContaining([{ role: 'user', text: 'Earlier question' }]));
    await command('newChat');
    expect(updateMiniState.mock.lastCall?.[0]).toMatchObject({ chat: null, reply: null });
    await command('send', { id: 'new', text: 'Separate question' });
    expect(jest.mocked(askProvider).mock.lastCall?.[1].slice(1)).toEqual([{ role: 'user', text: 'Separate question' }]);
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['First chat']).toHaveLength(4);
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Message Omi' && node.props.value === 'Unsent main draft').length).toBeGreaterThan(0);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiShortcuts = previousShortcuts;
    NativeModules.OmiSecureStore = previousStore;
  }
});

test('the plus menu selects Code and sends only remaining attachments after approval', async () => {
  const previousStore = NativeModules.OmiSecureStore;
  const keep = { path: '/tmp/keep.txt', name: 'keep.txt', kind: 'file' };
  const remove = { path: '/tmp/remove.png', name: 'remove.png', kind: 'image' };
  const readAttachments = jest.fn(async () => [{ ...keep, text: 'Local test excerpt' }]);
  NativeModules.OmiSecureStore = {
    selectAttachments: jest.fn(async () => [keep, remove]),
    readAttachments,
  };
  jest.mocked(askProvider).mockResolvedValueOnce('Attachment reviewed');
  const app = await mount();
  try {
    await press(app, 'Add to composer');
    await press(app, 'Code');
    await press(app, 'Add to composer');
    await press(app, 'Files and folders');
    await press(app, 'Remove remove.png');
    expect(() => byLabel(app, 'Remove remove.png')).toThrow();
    await draft(app, 'Review the file');
    await press(app, 'Send message');
    expect(readAttachments).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(readAttachments).toHaveBeenCalledWith([keep.path]);
    const [, turns, workspace, mode, files] = jest.mocked(askProvider).mock.lastCall!;
    expect(turns.at(-1)?.text).toContain('Local test excerpt');
    expect(workspace).toBe('/tmp/my-project');
    expect(mode).toBe('Code');
    expect(files).toEqual([{ ...keep, text: 'Local test excerpt' }]);
    const saved = jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Review the file'];
    expect(saved?.[0].text).toBe('Review the file\n\nAttachments: keep.txt');
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previousStore;
  }
});

test('releasing Fn stops Mini dictation even while microphone startup is pending', async () => {
  const previousShortcuts = NativeModules.OmiShortcuts;
  const previousVoice = NativeModules.OmiVoice;
  const updateMiniState = jest.fn();
  const stop = jest.fn(async () => true);
  let resolveStart!: (started: boolean) => void;
  NativeModules.OmiShortcuts = { updateMiniState, addListener: jest.fn(), removeListeners: jest.fn() };
  NativeModules.OmiVoice = {
    start: () => new Promise<boolean>(resolve => { resolveStart = resolve; }),
    stop,
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  const app = await mount();
  try {
    await draft(app, 'Main draft');
    await act(async () => {
      DeviceEventEmitter.emit('OmiMiniCommand', { action: 'fnDown', text: 'Mini draft' });
    });
    expect(updateMiniState.mock.lastCall?.[0].voice).toMatchObject({ starting: true, holdToTalk: true });
    await act(async () => {
      DeviceEventEmitter.emit('OmiMiniCommand', { action: 'fnUp' });
      resolveStart(false);
    });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(updateMiniState.mock.lastCall?.[0].voice).toMatchObject({ listening: false, finishing: true });
    await act(async () => {
      DeviceEventEmitter.emit('OmiVoiceTranscript', { text: 'last word', final: true });
    });
    expect(updateMiniState.mock.lastCall?.[0].voice).toMatchObject({ text: 'Mini draft last word', listening: false, finishing: false });
    expect(app.root.findAll(node => node.props.accessibilityLabel === 'Message Omi' && node.props.value === 'Main draft').length).toBeGreaterThan(0);
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiShortcuts = previousShortcuts;
    NativeModules.OmiVoice = previousVoice;
  }
});

test('Delete Chat requires confirmation and persists only the remaining conversation', async () => {
  const app = await mount();
  await press(app, 'History');
  await press(app, 'Delete First chat');
  expect(Alert.alert).toHaveBeenLastCalledWith('Delete chat?', expect.stringContaining('First chat'), expect.any(Array));
  await clickAlert('Cancel');
  expect(byLabel(app, 'Open First chat')).toBeDefined();
  expect(saveLocalHistory).not.toHaveBeenCalled();

  await press(app, 'Delete First chat');
  await clickAlert('Delete Chat');
  expect(() => byLabel(app, 'Open First chat')).toThrow();
  expect(saveLocalHistory).toHaveBeenLastCalledWith({
    tasks: ['Second chat'],
    conversations: { 'Second chat': [] },
    archivedTasks: [],
  });
  await act(async () => app.unmount());
});

test('a late reply cannot restore a deleted chat', async () => {
  const app = await mount();
  let finishReply!: (reply: string) => void;
  jest.mocked(askProvider).mockImplementationOnce(() => new Promise(resolve => { finishReply = resolve; }));
  await draft(app, 'Omi test chat');
  await act(async () => { void byLabel(app, 'Send message').props.onPress(); });
  expect(askProvider).not.toHaveBeenCalled();
  await press(app, 'Allow permission');
  expect(askProvider).toHaveBeenCalledTimes(1);
  await press(app, 'History');
  await press(app, 'Delete Omi test chat');
  await clickAlert('Delete Chat');

  await act(async () => finishReply('Late reply'));
  expect(() => byLabel(app, 'Open Omi test chat')).toThrow();
  expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations).not.toHaveProperty('Omi test chat');
  await act(async () => app.unmount());
});

test('cancelling a model request keeps the conversation local', async () => {
  const app = await mount();
  await draft(app, 'Keep this on this Mac');
  await act(async () => { void byLabel(app, 'Send message').props.onPress(); });
  await press(app, 'Cancel permission');

  expect(askProvider).not.toHaveBeenCalled();
  expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Keep this on this Mac']).toMatchObject([
    { role: 'user', text: 'Keep this on this Mac' },
    { role: 'assistant', text: 'Cancelled. Omi did not run the request.' },
  ]);
  await act(async () => app.unmount());
});

test('automations can be saved and run now through the selected model in read-only Plan mode', async () => {
  const app = await mount();
  await press(app, 'More');
  await press(app, 'New automation');
  await fill(app, 'Automation name', 'Morning review');
  await fill(app, 'Automation prompt', 'Report recent project changes. Do not modify files.');
  await press(app, 'Save automation');

  jest.mocked(askProvider).mockResolvedValueOnce('Read-only project report');
  await press(app, 'Run Morning review now');
  await act(async () => { await Promise.resolve(); });

  expect(askProvider).toHaveBeenCalledWith(
    provider,
    [{ role: 'user', text: 'Report recent project changes. Do not modify files.' }],
    '/tmp/my-project',
    'Plan',
  );
  expect(app.root.findAll(node => node.props.children === 'Read-only project report').length).toBeGreaterThan(0);
  await act(async () => app.unmount());
});

test('formats FaceTime phone and email URLs', () => {
  expect(parseComputerCommand('call +1 (555) 123-4567')?.url).toBe('facetime://+15551234567');
  expect(parseComputerCommand('call person@example.com')?.url).toBe('facetime://person@example.com');
});

test('FaceTime call requests require a valid destination and carry an explicit confirmation step', () => {
  expect(parseComputerCommand('Omi, call +1 (555) 123-4567')).toEqual({
    target: '',
    url: 'facetime://+15551234567',
    confirmation: '+15551234567',
  });
  expect(parseComputerCommand('call person@example.com')).toEqual({
    target: '',
    url: 'facetime://person@example.com',
    confirmation: 'person@example.com',
  });
  expect(parseComputerCommand('call 911')).toBeNull();
});

test.each([
  'Open the chat with Alex Rivera in WhatsApp',
  'Omi, please open Alex Rivera’s WhatsApp chat.',
  'Open WhatsApp and find Alex Rivera',
])('recognizes a local WhatsApp action for %s', command => {
  expect(parseComputerCommand(command)).toEqual({ target: 'WhatsApp', chat: 'Alex Rivera' });
  expect(parseComputerCommand('Open WhatsApp')).toEqual({ target: 'WhatsApp' });
  expect(parseComputerCommand('Open the chat with Alex in WhatsApp and send hello')).toBeNull();
});

test('recognizes WhatsApp search-then-call requests and defaults to a voice call', () => {
  expect(parseComputerCommand('Tell me open WhatsApp Search a name starting with Suzuki and is there is anyone then just make a call'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'voice' });
  expect(parseComputerCommand('Open WhatsApp and find Suzuki and call'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'voice' });
  expect(parseComputerCommand('Search WhatsApp for Suzuki and call'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'voice' });
  expect(parseComputerCommand('Open WhatsApp search Suzuki then make a video call'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'video' });
  expect(parseComputerCommand('Call Suzuki on WhatsApp'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'voice' });
  expect(parseComputerCommand('WhatsApp video call Suzuki'))
    .toEqual({ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'video' });
  expect(parseComputerCommand('Susu tea Kalacker in wast app voice call'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'voice' });
  expect(parseComputerCommand('Susu tea Kalacker in WhatsApp video call'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'video' });
  expect(parseComputerCommand('Susu tea Kalacker in WhatsApp call'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'voice' });
  // A phone number given with the exact chat name does not pollute the name;
  // the call still searches by name (exactly one match, after confirmation).
  expect(parseComputerCommand('Susu tea Kalacker in wast app voice call +91 8999428859'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'voice' });
  expect(parseComputerCommand('Susu tea Kalacker in wast app voice call +91 89994 28859'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'voice' });
  expect(parseComputerCommand('+91 89994 28859 number of Susu tea Kalacker in wast app voice call'))
    .toEqual({ target: 'WhatsApp', chat: 'Susu tea Kalacker', whatsappCall: 'voice' });
  // A number alone is not a chat name.
  expect(parseComputerCommand('+91 8999428859 in WhatsApp voice call')).toBeNull();
  // Without WhatsApp named, a bare name is not assumed to be a FaceTime recipient.
  expect(parseComputerCommand('Call Suzuki')).toBeNull();
  expect(parseComputerCommands('Open WhatsApp and find Suzuki and call'))
    .toEqual([{ target: 'WhatsApp', chat: 'Suzuki', whatsappCall: 'voice' }]);
});

test('searches WhatsApp and starts the confirmed call locally, never on cancel', async () => {
  const previous = NativeModules.OmiSecureStore;
  const callWhatsAppChat = jest.fn(async () => 'called');
  NativeModules.OmiSecureStore = { callWhatsAppChat };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Open WhatsApp and find Suzuki and call');
    await press(app, 'Send message');
    expect(callWhatsAppChat).not.toHaveBeenCalled();
    await press(app, 'Cancel permission');
    expect(callWhatsAppChat).not.toHaveBeenCalled();

    await draft(app, 'Open WhatsApp and find Suzuki and call');
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(callWhatsAppChat).toHaveBeenCalledWith('Suzuki', 'voice');
    expect(askProvider).not.toHaveBeenCalled();
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Open WhatsApp and find Suzuki and call'].at(-1))
      .toMatchObject({ role: 'assistant', text: 'Started the WhatsApp voice call for “Suzuki”.' });
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('reports that no WhatsApp call was placed when the search is ambiguous', async () => {
  const previous = NativeModules.OmiSecureStore;
  const callWhatsAppChat = jest.fn(async () => 'ambiguous');
  NativeModules.OmiSecureStore = { callWhatsAppChat };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'WhatsApp video call Suzuki');
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(callWhatsAppChat).toHaveBeenCalledWith('Suzuki', 'video');
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['WhatsApp video call Suzuki'].at(-1)?.text)
      .toContain('so no call was placed');
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('opens a named WhatsApp chat locally after approval even without a model', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openWhatsAppChat = jest.fn(async () => 'opened');
  NativeModules.OmiSecureStore = { openWhatsAppChat };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Open Alex Rivera’s WhatsApp chat');
    await press(app, 'Send message');
    expect(openWhatsAppChat).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(openWhatsAppChat).toHaveBeenCalledWith('Alex Rivera');
    expect(askProvider).not.toHaveBeenCalled();
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Open Alex Rivera’s WhatsApp chat'].at(-1))
      .toMatchObject({ role: 'assistant', text: 'Opened the WhatsApp chat for “Alex Rivera”.' });
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('WhatsApp drafts preserve the message and only reuse numbers from user requests', () => {
  expect(parseWhatsAppDraft('Send “Ask Sam to call & text me + later 😊” to +1 (202) 555-0123 on WhatsApp'))
    .toEqual({ phone: '12025550123', message: 'Ask Sam to call & text me + later 😊' });
  expect(parseWhatsAppDraft('Send a WhatsApp message to +1 202 555 0123: Hi!'))
    .toEqual({ phone: '12025550123', message: 'Hi!' });
  expect(parseWhatsAppDraft('send a massage', [
    { role: 'user', text: 'Send a greeting to +1 202 555 0123 on WhatsApp' },
    { role: 'assistant', text: 'Try a different number, +1 202 555 0199.' },
  ])).toEqual({ phone: '12025550123', message: undefined });
  expect(parseWhatsAppDraft('Send “Hi” to +1 202 555 0123 or +1 202 555 0199 on WhatsApp')?.phone).toBeUndefined();
  expect(parseWhatsAppDraft('Write about WhatsApp')).toBeNull();
});

test('routes a dictated WhatsApp greeting and a recipient correction locally', () => {
  const request = 'open wast app and send message a rendom massage to Sam';
  const message = 'Hi! Hope your day is going well.';
  expect(parseWhatsAppSend(request)).toEqual({ recipient: 'Sam', message });
  const history = [
    { role: 'user' as const, text: request },
    { role: 'assistant' as const, text: 'WhatsApp couldn’t verify a single chat for “Sam”. Try its exact chat name.' },
  ];
  expect(parseWhatsAppSend('Alex Rivera', history)).toEqual({ recipient: 'Alex Rivera', message });
  expect(parseWhatsAppSend('Alex Rivera', [{ role: 'assistant', text: request }])).toBeNull();
  expect(parseWhatsAppSend('Alex Rivera', [history[0], { role: 'assistant', text: 'Submitted the message.' }])).toBeNull();
});

test('recognizes local file navigation and encodes web searches', () => {
  expect(parseComputerCommand('Open Downloads')).toEqual({ target: '', path: '~/Downloads', reveal: false });
  expect(parseComputerCommand('Reveal file README.md in Finder')).toEqual({ target: '', path: 'README.md', reveal: true });
  expect(parseComputerCommand('Open file "~/Desktop/my notes.txt"')).toEqual({ target: '', path: '~/Desktop/my notes.txt', reveal: false });
  expect(parseComputerCommand('Open file ../outside.txt')).toBeNull();
  expect(parseComputerCommand('Search the web for Swift & macOS')).toEqual({ target: '', search: 'Swift & macOS', url: 'https://www.google.com/search?q=Swift%20%26%20macOS' });
});

test('keeps quoted paths intact and rejects partly understood action sequences', () => {
  expect(parseComputerCommands('Open folder "~/Downloads/Notes then open Mail"')).toEqual([
    { target: '', path: '~/Downloads/Notes then open Mail', reveal: false },
  ]);
  expect(parseComputerCommands('Open TextEdit then open an unknown task')).toEqual([]);
});

test('runs a sequence of local commands without a model and preserves completed results if one fails', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  const openLocalItem = jest.fn(async () => { throw new Error('Folder is unavailable.'); });
  NativeModules.OmiSecureStore = {
    openComputerTarget,
    openLocalItem,
    getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'ask-sensitive' : null),
  };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Open TextEdit then open Downloads then open Calculator');
    await press(app, 'Send message');
    expect(openComputerTarget.mock.calls).toEqual([['TextEdit', '']]);
    expect(openLocalItem).toHaveBeenCalledWith('~/Downloads', false);
    expect(askProvider).not.toHaveBeenCalled();
    const saved = jest.mocked(saveLocalHistory).mock.lastCall?.[0];
    expect(saved?.conversations[saved.tasks[0]].at(-1)?.text).toBe('Opened TextEdit.\n\nFolder is unavailable.');
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('routes searches and tab commands to the requested browser', () => {
  expect(parseComputerCommand('Open apple.com in Safari')).toEqual({ target: 'Safari', url: 'https://apple.com' });
  expect(parseComputerCommand('Search Chrome for Swift & macOS')).toEqual({ target: 'Google Chrome', search: 'Swift & macOS', url: 'https://www.google.com/search?q=Swift%20%26%20macOS' });
  expect(parseComputerCommand('Search for Swift in Safari')).toEqual({ target: 'Safari', search: 'Swift', url: 'https://www.google.com/search?q=Swift' });
  expect(parseComputerCommand('Could you open a new tab in Safari?')).toEqual({ target: 'Safari', tabAction: 'new' });
  expect(parseComputerCommand('Next tab in Chrome')).toEqual({ target: 'Google Chrome', tabAction: 'next' });
  expect(parseComputerCommand('Switch to the previous tab in Safari')).toEqual({ target: 'Safari', tabAction: 'previous' });
  expect(parseComputerCommand('How many tabs are open in Chrome?')).toEqual({ target: 'Google Chrome', tabAction: 'count' });
  expect(parseComputerCommands('Count the tabs in Chrome and Safari')).toEqual([
    { target: 'Google Chrome', tabAction: 'count' }, { target: 'Safari', tabAction: 'count' },
  ]);
});

test('counts both browsers concurrently and keeps the result if one browser fails', async () => {
  const previous = NativeModules.OmiSecureStore;
  let resolveChrome!: (count: number) => void;
  const chrome = new Promise<number>(resolve => { resolveChrome = resolve; });
  const controlBrowserTabs = jest.fn((browser: string) => browser === 'Google Chrome'
    ? chrome : Promise.reject(new Error('Safari needs Automation permission.')));
  NativeModules.OmiSecureStore = {
    controlBrowserTabs,
    getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'ask-sensitive' : null),
  };
  const app = await mount();
  try {
    await draft(app, 'Count tabs in Chrome and Safari');
    await press(app, 'Send message');
    expect(controlBrowserTabs.mock.calls).toEqual([['Google Chrome', 'count'], ['Safari', 'count']]);
    await act(async () => resolveChrome(1));
    expect(askProvider).not.toHaveBeenCalled();
    const saved = jest.mocked(saveLocalHistory).mock.lastCall?.[0];
    expect(saved?.conversations[saved.tasks[0]].at(-1)?.text)
      .toBe('Google Chrome has 1 tab in its front window.\n\nSafari needs Automation permission.');
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('explains Plan mode immediately for a WhatsApp call', async () => {
  const previous = NativeModules.OmiSecureStore;
  const callWhatsAppChat = jest.fn();
  NativeModules.OmiSecureStore = { callWhatsAppChat };
  const app = await mount();
  try {
    await press(app, 'Add to composer');
    await press(app, 'Plan');
    await draft(app, 'Open WhatsApp and find Suzuki and call');
    await press(app, 'Send message');
    expect(callWhatsAppChat).not.toHaveBeenCalled();
    expect(askProvider).not.toHaveBeenCalled();
    const saved = jest.mocked(saveLocalHistory).mock.lastCall?.[0];
    expect(saved?.conversations[saved.tasks[0]].at(-1)?.text).toMatch(/Switch to Ask/);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('browser tab commands go to the native browser bridge without a model', async () => {
  const previous = NativeModules.OmiSecureStore;
  const controlBrowserTabs = jest.fn(async () => 2);
  NativeModules.OmiSecureStore = { controlBrowserTabs };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Next tab in Safari');
    await press(app, 'Send message');
    expect(controlBrowserTabs).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(controlBrowserTabs).toHaveBeenCalledWith('Safari', 'next');
    expect(askProvider).not.toHaveBeenCalled();
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Next tab in Safari'].at(-1)?.text).toBe('Switched to the next tab in Safari.');
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('a named browser overrides Omi’s preferred browser for that request', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {
    openComputerTarget,
    getPreference: jest.fn(async key => key === 'preferredBrowser' ? 'Safari' : key === 'computerAccessMode' ? 'ask-sensitive' : null),
  };
  const app = await mount();
  try {
    await draft(app, 'Open https://example.com');
    await press(app, 'Send message');
    await draft(app, 'Open example.com in Chrome');
    await press(app, 'Send message');
    expect(openComputerTarget.mock.calls).toEqual([['Safari', 'https://example.com'], ['Google Chrome', 'https://example.com']]);
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('Ask carries out a workspace creation request after approval and Plan stays read-only', async () => {
  const app = await mount();
  jest.mocked(askProvider).mockResolvedValue('Example result');
  try {
    await draft(app, 'Could you please build a website for my science club?');
    await press(app, 'Send message');
    expect(askProvider).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(jest.mocked(askProvider).mock.lastCall?.[3]).toBe('Code');
    await press(app, 'Add to composer');
    await press(app, 'Plan');
    await draft(app, 'Build a website for my science club');
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(jest.mocked(askProvider).mock.lastCall?.[3]).toBe('Plan');
  } finally {
    await act(async () => app.unmount());
  }
});

test('creates a requested text file with no model configured', async () => {
  const previousStore = NativeModules.OmiSecureStore;
  const createWorkspaceFile = jest.fn(async () => '/tmp/chosen/notes.txt');
  const selectWorkspace = jest.fn(async () => '/tmp/chosen');
  NativeModules.OmiSecureStore = { createWorkspaceFile, selectWorkspace };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  jest.mocked(loadWorkspaces).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Make a new file named "notes.txt" with the text Hello!');
    await press(app, 'Send message');
    expect(selectWorkspace).toHaveBeenCalledTimes(1);
    expect(createWorkspaceFile).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(createWorkspaceFile).toHaveBeenCalledWith('/tmp/chosen', 'notes.txt', 'Hello!');
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previousStore;
  }
});

test('creates a folder directly from Ask mode after approval', async () => {
  const previous = NativeModules.OmiSecureStore;
  const createWorkspaceFolder = jest.fn(async () => '/tmp/my-project/Meeting notes');
  NativeModules.OmiSecureStore = { createWorkspaceFolder };
  const app = await mount();
  try {
    await draft(app, 'Please create a folder called Meeting notes.');
    await press(app, 'Send message');
    expect(createWorkspaceFolder).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(createWorkspaceFolder).toHaveBeenCalledWith('/tmp/my-project', 'Meeting notes');
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('Finder actions use the selected workspace without calling a model', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openLocalItem = jest.fn(async () => true);
  NativeModules.OmiSecureStore = { openLocalItem };
  const app = await mount();
  try {
    await draft(app, 'Reveal file README.md in Finder');
    await press(app, 'Send message');
    expect(openLocalItem).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(openLocalItem).toHaveBeenCalledWith('/tmp/my-project/README.md', true);
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('a WhatsApp request works without a model and previews the recipient and message before opening the draft', async () => {
  const previous = NativeModules.OmiSecureStore;
  const openWhatsAppDraft = jest.fn(async () => true);
  NativeModules.OmiSecureStore = { openWhatsAppDraft, getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'full-access' : null) };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  const prompt = 'Draft “Hello!” to +1 202 555 0123 on WhatsApp';
  try {
    await draft(app, 'send a massage');
    await press(app, 'Send message');
    expect(openWhatsAppDraft).not.toHaveBeenCalled();
    expect(askProvider).not.toHaveBeenCalled();
    await draft(app, prompt);
    await press(app, 'Send message');
    expect(openWhatsAppDraft).not.toHaveBeenCalled();
    expect(app.root.findAll(node => node.props.children === 'To +12025550123\n\nHello!').length).toBeGreaterThan(0);
    await press(app, 'Cancel permission');
    expect(openWhatsAppDraft).not.toHaveBeenCalled();
    await draft(app, prompt);
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(openWhatsAppDraft).toHaveBeenCalledWith('12025550123', 'Hello!');
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('parses app commands with a named control and a text entry step', () => {
  expect(parseAppAction('In Calculator, click “7”')).toEqual({ app: 'Calculator', control: '7' });
  expect(parseAppAction('Type “Hello” in TextEdit')).toEqual({ app: 'TextEdit', text: 'Hello' });
  expect(parseAppAction('In Messages, click “Compose” then type “Hello” and send')).toEqual({ app: 'Messages', control: 'Compose', text: 'Hello', submit: 'Send' });
  expect(parseAppAction('How do I click “7” in Calculator?')).toBeNull();
});

test('named WhatsApp sends and generic app commands require confirmation even in Full access', async () => {
  const previous = NativeModules.OmiSecureStore;
  const sendWhatsAppMessage = jest.fn(async () => 'Submitted to Alex Rivera.');
  const runAppAction = jest.fn(async () => 'Clicked “7” in Calculator.');
  NativeModules.OmiSecureStore = { sendWhatsAppMessage, runAppAction, getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'full-access' : null) };
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, 'Send “Hello!” to Alex Rivera in wast app');
    await press(app, 'Send message');
    expect(sendWhatsAppMessage).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(sendWhatsAppMessage).toHaveBeenCalledWith('Alex Rivera', 'Hello!');
    await draft(app, 'In Calculator, click “7”');
    await press(app, 'Send message');
    expect(runAppAction).not.toHaveBeenCalled();
    await press(app, 'Allow permission');
    expect(runAppAction).toHaveBeenCalledWith('Calculator', '7', '', '');
    expect(askProvider).not.toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('a phone Mac-mode job executes a native app action and returns the real result', async () => {
  const GoogleAccount = require('../companion/GoogleAccount') as typeof import('../companion/GoogleAccount');
  const {GoogleSync} = require('../companion/GoogleSync') as typeof import('../companion/GoogleSync');
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {
    openComputerTarget,
    getPreference: jest.fn(async key => key === 'computerAccessMode' ? 'ask-sensitive' : null),
  };
  jest.spyOn(GoogleAccount, 'useGoogleAccount').mockReturnValue({
    profile: {id:'test-account',name:'Tester',email:'test@example.invalid'},busy:false,error:'',label:'Sign out',toggle:jest.fn(),
  });
  jest.spyOn(GoogleSync.prototype,'phoneSnapshots').mockResolvedValue([]);
  jest.spyOn(GoogleSync.prototype,'publish').mockResolvedValue(undefined);
  jest.spyOn(GoogleSync.prototype,'cancellation').mockResolvedValue(undefined);
  jest.spyOn(GoogleSync.prototype,'next').mockResolvedValueOnce({
    id:'job1', job:{state:'running',created:Date.now(),title:null,prompt:'open map',mode:'Code'},
  }).mockResolvedValue(null);
  const complete = jest.spyOn(GoogleSync.prototype,'complete').mockResolvedValue(undefined);
  const app = await mount();
  try {
    await act(async () => {});
    expect(openComputerTarget).toHaveBeenCalledWith('Maps','');
    expect(askProvider).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith('job1',expect.objectContaining({prompt:'open map'}),expect.objectContaining({text:'Opened Maps.',error:false}));
  } finally {
    await act(async()=>app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test.each([
  ['open Xcode', 'Xcode', ''],
  ['open Safari and visit example.online', 'Safari', 'https://example.online'],
  ['open YouTube Music in Safari', 'Safari', 'https://music.youtube.com'],
])('runs %s locally', async (prompt, target, url) => {
  const previous = NativeModules.OmiSecureStore;
  const openComputerTarget = jest.fn(async () => true);
  NativeModules.OmiSecureStore = {openComputerTarget};
  jest.mocked(loadProviders).mockResolvedValueOnce([]);
  const app = await mount();
  try {
    await draft(app, prompt);
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(openComputerTarget).toHaveBeenCalledWith(target, url);
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

test('sends unmatched compound requests to the approved chat provider', async () => {
  const previous = NativeModules.OmiSecureStore;
  NativeModules.OmiSecureStore = {};
  jest.mocked(loadProviders).mockResolvedValueOnce([provider]);
  jest.mocked(askProvider).mockResolvedValueOnce('Example reply');
  const app = await mount();
  try {
    await draft(app, 'Open Safari, play “Example” on YouTube, and while it plays, show matching emails without changing anything.');
    await press(app, 'Send message');
    await press(app, 'Allow permission');
    expect(askProvider).toHaveBeenCalled();
  } finally {
    await act(async () => app.unmount());
    NativeModules.OmiSecureStore = previous;
  }
});

function fakePreferences(initial:Record<string,string>={}){
  const values={...initial};
  return {values,getPreference:jest.fn(async (key:string)=>values[key]??null),
    setPreference:jest.fn(async (key:string,value:string)=>{values[key]=value;return true;})};
}
async function layout(app:ReactTestRenderer.ReactTestRenderer,width:number,height:number){
  await act(async()=>app.root.findAllByProps({testID:'desktop-root'})[0].props.onLayout({nativeEvent:{layout:{width,height}}}));
}

test('all companion choices persist, Tara restores Khushi, pin and size stay in Settings',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const prefs=fakePreferences({miniMascot:'tara'});
  NativeModules.OmiSecureStore={...prefs,setMiniSize:jest.fn(async()=>true)};
  const {petLabels}=jest.requireActual('../companion/DesktopUI');
  let app=await mount();
  try{
    expect(prefs.values.miniMascot).toBe('khushi');
    await press(app,'Mini & Avatar');
    expect(byLabel(app,'Khushi').props.accessibilityState.checked).toBe(true);
    await press(app,'Walk around');
    expect(prefs.values.miniWalk).toBe('true');
    await press(app,'Walk around');
    expect(prefs.values.miniWalk).toBe('false');
    for(const [id,label] of Object.entries(petLabels)){
      await press(app,label as string);
      expect(byLabel(app,label as string).props.accessibilityState.checked).toBe(true);
      expect(prefs.values.miniMascot).toBe(id);
    }
    for (const [label, size] of [['Small',190],['Medium',250],['Large',320]] as const) {
      await press(app,label);
      expect(NativeModules.OmiSecureStore.setMiniSize).toHaveBeenLastCalledWith(size);
    }
    await press(app,'Pin controls');
    expect(prefs.values.pinMini).toBe('true');
    await act(async()=>app.unmount());
    app=await mount();
    await press(app,'Mini & Avatar');
    expect(byLabel(app,'Gojo').props.accessibilityState.checked).toBe(true);
    expect(byLabel(app,'Pin controls').props.accessibilityState.checked).toBe(true);
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous;}
});

test('startup, compact, minimize, restore and maximize preserve the same scene across themes',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const prefs=fakePreferences();
  NativeModules.OmiSecureStore=prefs;
  let app=await mount();
  const scene=()=>app.root.findAllByProps({testID:'new-chat-scene'})[0].props.style;
  try{
    expect(scene().width).toBeGreaterThan(140);
    await layout(app,1280,720);
    const initial=scene();
    for(const name of ['Light','Dark','Night','System','Olive green','White','Black','Pink']){
      await press(app,'Settings');
      await press(app,'Appearance');
      await press(app,name+' theme');
      expect(prefs.values.themeMode).toBe(name.split(' ')[0].toLowerCase());
      await layout(app,560,440);
      expect(app.root.findAllByProps({testID:'settings-left'}).length).toBeGreaterThan(0);
      await press(app,'Back to chat');
      const compact=scene();
      await layout(app,0,0);
      await layout(app,160,210);
      expect(scene()).toEqual(compact);
      await layout(app,1600,960);
      expect(scene().width).toBeGreaterThan(compact.width);
      await layout(app,1280,720);
      expect(scene()).toEqual(initial);
      expect(JSON.stringify(app.toJSON())).toContain('What are we working on?');
    }
    await press(app,'Settings');await press(app,'Appearance');await press(app,'Mint accent');
    expect(prefs.values.themeMode).toBe('pink/Mint');
    await act(async()=>app.unmount());app=await mount();
    await layout(app,1280,720);await press(app,'Settings');await press(app,'Appearance');
    expect(byLabel(app,'Pink theme').props.accessibilityState.checked).toBe(true);
    expect(byLabel(app,'Mint accent').props.accessibilityState.checked).toBe(true);
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous;}
},20000);

test.each(['main','mini'])('Fn release runs YouTube exactly once with %s focused and preserves typing',async target=>{
  const {OmiShortcuts,OmiVoice,OmiSecureStore}=NativeModules;
  const events={addListener:jest.fn(),removeListeners:jest.fn()};
  const start=jest.fn(async()=>true);
  const stop=jest.fn(async()=>true);
  const openComputerTarget=jest.fn(async()=>true);
  NativeModules.OmiVoice={...events,start,stop};
  NativeModules.OmiShortcuts={...events,updateMiniState:jest.fn()};
  NativeModules.OmiSecureStore={...fakePreferences({computerAccessMode:'ask-sensitive'}),openComputerTarget};
  const app=await mount();
  try{
    await draft(app,'Keep my work');
    await act(async()=>{DeviceEventEmitter.emit('OmiMiniCommand',{action:'fnDown',target});});
    expect(start).toHaveBeenCalledTimes(1);
    await act(async()=>{DeviceEventEmitter.emit('OmiVoiceTranscript',{text:'Open You',final:false});});
    expect(openComputerTarget).not.toHaveBeenCalled();
    await act(async()=>{DeviceEventEmitter.emit('OmiMiniCommand',{action:'fnUp',target});});
    expect(stop).toHaveBeenCalledTimes(1);
    const begin=Date.now();
    await act(async()=>{
      DeviceEventEmitter.emit('OmiVoiceTranscript',{text:'Open YouTube',final:true});
      DeviceEventEmitter.emit('OmiVoiceTranscript',{text:'Open YouTube',final:true});
    });
    console.info('Final transcript through mocked Mac action and render (ms)',target,Date.now()-begin);
    expect(openComputerTarget).toHaveBeenCalledTimes(1);
    expect(openComputerTarget).toHaveBeenCalledWith('','https://www.youtube.com');
    expect(askProvider).not.toHaveBeenCalled();
    expect(app.root.findAllByProps({value:'Keep my work'}).length).toBeGreaterThan(0);
  }finally{await act(async()=>app.unmount());Object.assign(NativeModules,{OmiShortcuts,OmiVoice,OmiSecureStore});}
});

test('Mini mic silence ends Hindi transcription, handles an empty retry and submits on manual stop',async()=>{
  const {OmiShortcuts,OmiVoice,OmiSecureStore}=NativeModules;
  const events={addListener:jest.fn(),removeListeners:jest.fn()};
  const stop=jest.fn(async()=>true);
  const openComputerTarget=jest.fn(async()=>true);
  const updateMiniState=jest.fn();
  NativeModules.OmiVoice={...events,start:async()=>true,stop};
  NativeModules.OmiShortcuts={...events,updateMiniState};
  NativeModules.OmiSecureStore={...fakePreferences({computerAccessMode:'ask-sensitive'}),openComputerTarget};
  const app=await mount();
  const cmd=(action:string)=>act(async()=>{DeviceEventEmitter.emit('OmiMiniCommand',{action,text:'private draft'});});
  const say=(text:string,final:boolean)=>act(async()=>{DeviceEventEmitter.emit('OmiVoiceTranscript',{text,final});});
  jest.useFakeTimers();
  try{
    await cmd('startDictation');await say('',true);
    expect(updateMiniState.mock.lastCall?.[0].voice.error).toContain('No speech');
    expect(openComputerTarget).not.toHaveBeenCalled();
    await cmd('startDictation');await say('यूट्यूब',false);
    await act(async()=>{jest.advanceTimersByTime(1300);});
    await say('यूट्यूब खोलो',false);
    await act(async()=>{jest.advanceTimersByTime(1200);});
    expect(stop).not.toHaveBeenCalled();
    await act(async()=>{jest.advanceTimersByTime(401);});
    expect(stop).toHaveBeenCalledTimes(1);
    await say('यूट्यूब खोलो',true);
    expect(openComputerTarget).toHaveBeenCalledWith('','https://www.youtube.com');
    await cmd('startDictation');await cmd('stopDictation');await say('Open Xcode',true);
    expect(openComputerTarget).toHaveBeenCalledWith('Xcode','');
    expect(JSON.stringify(jest.mocked(saveLocalHistory).mock.lastCall)).not.toContain('private draft');
    stop.mockClear();
    await cmd('startDictation');
    expect(updateMiniState.mock.lastCall?.[0].voice.text).toBe('');
    await act(async()=>{jest.advanceTimersByTime(10001);});
    expect(stop).toHaveBeenCalledTimes(1);
    await say('',true);
    expect(updateMiniState.mock.lastCall?.[0].voice.error).toContain('No speech');
    expect(openComputerTarget).toHaveBeenCalledTimes(2);
  }finally{jest.useRealTimers();await act(async()=>app.unmount());Object.assign(NativeModules,{OmiShortcuts,OmiVoice,OmiSecureStore});}
});

test('folder move, undo and project turn copy survive remount without overwriting chats',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const saveProjectItem=jest.fn(async()=> 'file:///tmp/example.json');
  NativeModules.OmiSecureStore={...fakePreferences({computerAccessMode:'ask-sensitive'}),saveProjectItem,openComputerTarget:jest.fn(async()=>true)};
  let app=await mount();
  try{
    await layout(app,1200,720);
    await press(app,'Settings');await press(app,'Environments');
    await press(app,'Dated project copies');await clickAlert('Save copies');
    await press(app,'Back to chat');await press(app,'New folder');await fill(app,'Folder name','Design');await press(app,'Create folder');
    await press(app,'Move First chat to folder');await press(app,'Move to Design');
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].membership?.['First chat']).toBe('Design');
    await press(app,'Undo move');
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].membership?.['First chat']).toBeUndefined();
    await press(app,'Design');await draft(app,'Open YouTube');await press(app,'Send message');
    const saved=jest.mocked(saveLocalHistory).mock.lastCall![0];
    expect(saved.projects?.['Open YouTube']).toBe('/tmp/my-project');
    expect(saved.membership?.['Open YouTube']).toBe('Design');
    expect(saveProjectItem).toHaveBeenCalledWith('/tmp/my-project',expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),'chat',expect.stringContaining('Open YouTube'));
    await act(async()=>app.unmount());jest.mocked(loadLocalHistory).mockResolvedValueOnce(JSON.parse(JSON.stringify(saved)));
    app=await mount();await layout(app,1200,720);await press(app,'Design');
    expect(byLabel(app,'Saved chats')).toBeDefined();
    await press(app,'Search');await fill(app,'Search tasks','Hi');
    expect(byLabel(app,'Computer chat First chat')).toBeDefined();
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous;}
});

test('paused desktop work waits, asks before click, and cannot run after Stop',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const runAppAction=jest.fn(async()=> 'clicked');
  NativeModules.OmiSecureStore={...fakePreferences({computerAccessMode:'ask-sensitive'}),inspectComputerApp:jest.fn(),runAppAction};
  let reply!:(value:string)=>void;
  jest.mocked(askProvider).mockImplementationOnce(()=>new Promise(resolve=>{reply=resolve;}));
  const app=await mount();
  try{
    await draft(app,'Inspect the current Safari page and check my results');await press(app,'Send message');
    await press(app,'Pause');
    await act(async()=>reply(JSON.stringify({type:'click',app:'Safari',label:'Submit'})));
    expect(runAppAction).not.toHaveBeenCalled();
    await press(app,'Resume');
    expect(byLabel(app,'Allow permission')).toBeDefined();
    await press(app,'Stop desktop task');
    expect(runAppAction).not.toHaveBeenCalled();
    expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Inspect the current Safari page and ch…']?.at(-1)?.work?.steps.length).toBeGreaterThan(0);
    expect(byLabel(app,'Review interrupted task')).toBeDefined();
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous;}
});

test('Models validates endpoints, adds and edits custom IDs, filters and persists disabled state',async()=>{
  const {saveProviders}=jest.requireMock('../models');
  let app=await mount();
  try{
    await layout(app,1190,700);
    await press(app,'Settings');await press(app,'Models');await press(app,'Add model provider');
    expect(byLabel(app,'Ollama').props.accessibilityState.checked).toBe(true);
    await fill(app,'Search model providers','cust');await press(app,'Custom');
    await fill(app,'Model display name','Studio');
    await fill(app,'Provider API endpoint','http://untrusted.example');
    await fill(app,'Provider model ID','local-a');
    await press(app,'Save model');
    expect(saveProviders).not.toHaveBeenCalled();
    expect(JSON.stringify(app.toJSON())).toContain('Use HTTPS');
    await fill(app,'Provider API endpoint','http://localhost:9090/v1');
    await press(app,'Save model');
    expect(byLabel(app,'Select Studio, local-a').props.accessibilityState.selected).toBe(true);
    await press(app,'Edit Studio');await fill(app,'Provider model ID','local-b');await press(app,'Save model');
    expect(saveProviders.mock.lastCall[0].filter((item:ProviderConfig)=>item.label==='Studio')).toHaveLength(1);
    await fill(app,'Filter saved models','local-b');
    expect(()=>byLabel(app,'Edit Test model')).toThrow();
    await press(app,'Enable Studio');
    const saved=saveProviders.mock.lastCall[0];
    expect(saved[0]).toMatchObject({label:'Studio',model:'local-b',disabled:true});
    expect(askProvider).not.toHaveBeenCalled();
    await act(async()=>app.unmount());
    jest.mocked(loadProviders).mockResolvedValueOnce(saved);
    app=await mount();await layout(app,1190,700);
    await press(app,'Settings');await press(app,'Models');
    expect(byLabel(app,'Select Studio, local-b').props.disabled).toBe(true);
    await press(app,'Enable Studio');await press(app,'Select Studio, local-b');
    expect(byLabel(app,'Select Studio, local-b').props.accessibilityState.selected).toBe(true);
    await press(app,'Remove Studio');await clickAlert('Cancel');
    expect(byLabel(app,'Edit Studio')).toBeDefined();
  }finally{await act(async()=>app.unmount());}
});

test('Mini speech keeps unrelated workspace closed and refuses a second mic while busy', async () => {
  const {OmiShortcuts, OmiVoice, OmiSecureStore} = NativeModules;
  const events = {addListener: jest.fn(), removeListeners: jest.fn()};
  const start = jest.fn(async () => true);
  NativeModules.OmiVoice = {...events, start};
  NativeModules.OmiShortcuts = {...events, updateMiniState: jest.fn()};
  NativeModules.OmiSecureStore = fakePreferences({computerAccessMode: 'ask-sensitive'});
  let finish!: (text: string) => void;
  jest.mocked(askProvider).mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  const app = await mount();
  const mic = () => act(async () => {
    DeviceEventEmitter.emit('OmiMiniCommand', {action: 'startDictation'});
  });
  try {
    await mic();
    await act(async () => {
      DeviceEventEmitter.emit('OmiVoiceTranscript', {text: 'Explain the seasons', final: true});
    });
    expect(jest.mocked(askProvider).mock.lastCall?.[2]).toBe('');
    await mic();
    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => finish('Done'));
    await mic();
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => app.unmount());
    Object.assign(NativeModules, {OmiShortcuts, OmiVoice, OmiSecureStore});
  }
});

test('main typing signals laptop activity without forwarding draft text or marking Mini busy', async () => {
  const old = NativeModules.OmiShortcuts;
  const updateMiniState = jest.fn();
  NativeModules.OmiShortcuts = {addListener: jest.fn(), removeListeners: jest.fn(), updateMiniState};
  const app = await mount();
  jest.useFakeTimers();
  try {
    await draft(app, 'Private unsent sentence');
    const snapshot = () => updateMiniState.mock.lastCall?.[0];
    expect(snapshot()).toMatchObject({phase:'working',busy:false,typing:true});
    expect(JSON.stringify(snapshot())).not.toContain('Private unsent sentence');
    await act(async () => {jest.advanceTimersByTime(1150);});
    expect(snapshot().phase).toBe('idle');
  } finally {
    jest.useRealTimers();
    await act(async () => app.unmount());
    NativeModules.OmiShortcuts = old;
  }
});

test('bounded browser batches and explicit calls',()=>{
  const tabs={target:'Safari',tabAction:'new',tabCount:5};
  expect(parseComputerCommand('Safari mein paanch tabs kholo')).toEqual(tabs);
  expect(parseComputerCommands('Open five tabs of Safari. Search for trip ideas then open YouTube')).toEqual([
    tabs,expect.objectContaining({target:'Safari',search:'trip ideas'}),expect.objectContaining({target:'Safari',url:'https://www.youtube.com'})]);
  expect(parseComputerCommands('open 13 tabs in Safari')).toEqual([]);
  expect(parseComputerCommands('open 9 tabs in Safari then open 7 tabs in Chrome')).toEqual([]);
  expect(parseComputerCommands('open five tabs in Safari then open an unknown task')).toEqual([]);
  expect(parseComputerCommand('Open WhatsApp, place a call to mom')).toEqual({target:'WhatsApp',chat:'mom',whatsappCall:'voice'});
});

test('five tabs use one native request and layouts survive relaunch',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const prefs=fakePreferences();
  prefs.values.computerAccessMode='ask-sensitive';
  const controlBrowserTabs=jest.fn(async()=>6);
  NativeModules.OmiSecureStore={...prefs,controlBrowserTabs};
  let app=await mount();
  try{
    await draft(app,'open five tabs of Safari');
    await press(app,'Send message');
    expect(controlBrowserTabs.mock.calls).toEqual([['Safari','new:5']]);
    await layout(app,1280,720);await press(app,'Settings');await press(app,'Appearance');
    for(const name of ['Focus','Classic','Lounge','Console','Journal','Studio']){
      await press(app,name+' layout');
      expect(prefs.values.layoutName).toBe(name);
      expect(byLabel(app,name+' layout').props.accessibilityState.checked).toBe(true);
    }
    await act(async()=>app.unmount());app=await mount();
    await layout(app,1280,720);await press(app,'Settings');await press(app,'Appearance');
    expect(byLabel(app,'Studio layout').props.accessibilityState.checked).toBe(true);
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous;}
});

test('Code keeps unsaved tabs across Chat and saves only the selected file', async()=>{
  const old=NativeModules.OmiSecureStore;
  const saveCodeFile=jest.fn(async()=>true);
  const setCodeDirty=jest.fn();
  NativeModules.OmiSecureStore={setCodeDirty,saveCodeFile,listWorkspaceFiles:jest.fn(async()=>['a.js','b.js'].map(name=>({name,path:name,isDirectory:false}))),readWorkspaceFile:jest.fn(async()=> 'before')};
  const app=await mount();
  try{
    expect(()=>byLabel(app,'Terminal')).toThrow();
    await press(app,'Omi Code');
    await press(app,'Open a.js');
    await fill(app,'Code editor','after');
    await press(app,'Open b.js');
    await press(app,'Chat');
    await press(app,'Omi Code');
    await press(app,'Tab a.js');
    expect(saveCodeFile).not.toHaveBeenCalled();
    await press(app,'Save');
    expect(saveCodeFile).toHaveBeenCalledWith('/tmp/my-project','a.js','before','after');
    expect(setCodeDirty).toHaveBeenLastCalledWith(false);
    await press(app,'Activity');
    expect(JSON.stringify(app.toJSON())).toContain('Saved a.js');
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Code terminal and assistant require approval and only attach on request',async()=>{
 const old=NativeModules.OmiSecureStore;
 const runWorkspaceCommand=jest.fn(async()=>({exitCode:0,output:'Hello'}));
 NativeModules.OmiSecureStore={runWorkspaceCommand,listWorkspaceFiles:jest.fn(async()=>[{path:'demo.py',name:'demo.py'}]),readWorkspaceFile:jest.fn(async()=>'print(42)')};
 jest.mocked(askProvider).mockResolvedValue('Answer from test provider');
 const app=await mount();
 const click=(label:string)=>act(async()=>{byLabel(app,label).props.onPress()});
 try{
  await press(app,'Omi Code');
  await press(app,'Open demo.py');
  expect(()=>byLabel(app,'Terminal 1')).toThrow();
  expect(()=>byLabel(app,'Run terminal command')).toThrow();
  await fill(app,'Terminal command','python3 demo.py');
  await click('Run terminal command');
  expect(runWorkspaceCommand).not.toHaveBeenCalled();
  await press(app,'Allow permission');
  expect(runWorkspaceCommand).toHaveBeenCalledWith('/tmp/my-project','python3 demo.py');
  await fill(app,'Terminal command','unfinished');
  await press(app,'Terminal options');
  await press(app,'Recall last command');
  expect(app.root.findAll(n=>n.props.accessibilityLabel==='Terminal command'&&n.props.onChangeText).at(-1)!.props.value).toBe('python3 demo.py');
  await act(async()=>app.root.findAll(n=>n.props.accessibilityLabel==='Terminal command'&&n.props.onChangeText).at(-1)!.props.onKeyPress({nativeEvent:{key:'ArrowDown'}}));
  expect(app.root.findAll(n=>n.props.accessibilityLabel==='Terminal command'&&n.props.onChangeText).at(-1)!.props.value).toBe('unfinished');
  await fill(app,'Code prompt','Explain');
  await click('Send coding task');
  expect(askProvider).not.toHaveBeenCalled();
  await press(app,'Allow permission');
  expect(jest.mocked(askProvider).mock.lastCall?.[1]).toEqual([{role:'user',text:'Explain'}]);
  await fill(app,'Code prompt','Explain again');
  await press(app,'Add to Agent');
  await press(app,'+ Attach file');
  await click('Send coding task');
  await press(app,'Cancel permission');
  expect(askProvider).toHaveBeenCalledTimes(1);
  await click('Send coding task');
  await press(app,'Allow permission');
  expect(jest.mocked(askProvider).mock.lastCall?.[1].at(-1)?.text).toContain('print(42)');
  expect(jest.mocked(askProvider).mock.lastCall?.[3]).toBe('Code');
 }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Code keeps parallel model replies and terminal tabs separate in Full access', async()=>{
 const old=NativeModules.OmiSecureStore;
 const runWorkspaceCommand=jest.fn(async()=>({exitCode:0,output:'alpha result'}));
 NativeModules.OmiSecureStore={runWorkspaceCommand,listWorkspaceFiles:async()=>[],getPreference:async(k:string)=>k==='computerAccessMode'?'full-access':null,
 selectAttachments:async()=>[{path:'/test.png',kind:'image',name:'test.png'}],
 readAttachments:async()=>[{path:'/test.png',kind:'image',name:'test.png',image:'data:image/png;base64,AAAA'}]};
 let finish!:(text:string)=>void;
 jest.mocked(askProvider).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValueOnce('second result');
 const app=await mount();
 const click=(label:string)=>act(async()=>{byLabel(app,label).props.onPress()});
 try{
  await press(app,'Omi Code');
  await fill(app,'Code prompt','first');await click('Send coding task');
  await press(app,'Add to Agent');
  await press(app,'New code chat');
  await press(app,'Choose coding model');await press(app,'Use OpenCode CLI · default');
  await press(app,'Add to Agent');
  await press(app,'Attach files and images');
  await fill(app,'Code prompt','second');await click('Send coding task');
  expect(askProvider).toHaveBeenCalledTimes(2);
  expect(jest.mocked(askProvider).mock.lastCall?.[4]?.[0].image).toContain('data:image');
  await act(async()=>finish('first result'));
  expect(JSON.stringify(app.toJSON())).toContain('second result');
  expect(JSON.stringify(app.toJSON())).not.toContain('first result');
  await press(app,'Code chat 1');
  expect(JSON.stringify(app.toJSON())).toContain('first result');
  await fill(app,'Terminal command','echo alpha');await click('Run terminal command');
  await press(app,'New terminal');
  expect(JSON.stringify(app.toJSON())).not.toContain('alpha result');
  await press(app,'Terminal 1');
  expect(JSON.stringify(app.toJSON())).toContain('alpha result');
 }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Code explorer expands nested folders and split editors save their own files',async()=>{
 const old=NativeModules.OmiSecureStore;
 const saveCodeFile=jest.fn(async()=>true);
 const file=(name:string,path:string,isDirectory=false)=>({name,path,isDirectory});
 NativeModules.OmiSecureStore={saveCodeFile,listWorkspaceFiles:async(_:string,path:string)=>path?[file('index.ts','src/index.ts')]:[file('src','src',true),file('notes.md','notes.md')],readWorkspaceFile:async(_:string,path:string)=>path};
 const app=await mount();
 try{
  await press(app,'Omi Code');
  await press(app,'Open src');
  await press(app,'Open src/index.ts');
  await press(app,'Open notes.md');
  await press(app,'Split editor');
  const box=app.root.findAll(n=>n.props.accessibilityLabel==='Right code editor'&&n.props.onFocus).at(-1)!;
  expect(box.props.value).toBe('src/index.ts');
  await act(async()=>box.props.onFocus());
  await fill(app,'Right code editor','const a = 42;');
  await press(app,'Save');
  expect(saveCodeFile).toHaveBeenCalledWith('/tmp/my-project','src/index.ts','src/index.ts','const a = 42;');
  await press(app,'Swap editors');
  expect(app.root.findAll(n=>n.props.accessibilityLabel==='Code editor'&&n.props.onChangeText).at(-1)?.props.value).toBe('const a = 42;');
  await press(app,'Close split');
  await press(app,'Problems');
  expect(JSON.stringify(app.toJSON())).toContain('No diagnostics');
 } finally {await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Run passes a paged script by path after approval without loading the entire file',async()=>{
 const old=NativeModules.OmiSecureStore;
 const streamCommand=jest.fn(async()=>({exitCode:0,output:'large script complete'}));
 const readWorkspaceFile=jest.fn();
 NativeModules.OmiSecureStore={runWorkspaceCommand:jest.fn(),streamCommand,commandTail:async()=>'',readWorkspaceFile,
 listWorkspaceFiles:async()=>[{path:'large.py',name:'large.py',size:21474836480}],
 readCodePage:async()=>({text:'# first page',pages:327680})};
 const app=await mount();
 try{
 await press(app,'Omi Code');
 await press(app,'Open large.py');
 await act(async()=>{byLabel(app,'Run saved file').props.onPress()});
 expect(streamCommand).not.toHaveBeenCalled();
 await press(app,'Allow permission');
 expect(streamCommand).toHaveBeenCalledWith('/tmp/my-project',"python3 -u './large.py'",expect.any(String));
 expect(readWorkspaceFile).not.toHaveBeenCalled();
 }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Code focus restores Explorer, Agent draft and dock with unsaved source intact',async()=>{
 const old=NativeModules.OmiSecureStore;
 NativeModules.OmiSecureStore={listWorkspaceFiles:async()=>[{name:'app.py',path:'app.py'}],readWorkspaceFile:async()=>'print(1)'};
 const app=await mount();
 const value=(label:string)=>app.root.findAll(n=>n.props.accessibilityLabel===label&&n.props.onChangeText).at(-1)?.props.value;
 try{
  await press(app,'Omi Code');
  await press(app,'Open app.py');
  await fill(app,'Code editor','print(2)');
  await fill(app,'Code prompt','Review this');
  await fill(app,'Terminal command','pwd');
  await press(app,'Toggle editor focus');
  expect(value('Code editor')).toBe('print(2)');
  expect(value('Code prompt')).toBeUndefined();
  expect(value('Terminal command')).toBeUndefined();
  await press(app,'Toggle editor focus');
  expect(value('Code prompt')).toBe('Review this');
  expect(value('Terminal command')).toBe('pwd');
  expect(byLabel(app,'Open app.py')).toBeTruthy();
 }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Split terminal keeps both command drafts when switching and collapsing',async()=>{
 const old=NativeModules.OmiSecureStore;
 NativeModules.OmiSecureStore={listWorkspaceFiles:async()=>[]};
 const app=await mount();
 const draft=()=>app.root.findAll(n=>n.props.accessibilityLabel==='Terminal command'&&n.props.onChangeText).at(-1)?.props.value;
 try{
  await press(app,'Omi Code');
  await fill(app,'Terminal command','pwd');
  await press(app,'Split terminal');
  expect(draft()).toBe('');
  await fill(app,'Terminal command','ls');
  await press(app,'Activate split terminal');
  expect(draft()).toBe('pwd');
  await press(app,'Split terminal');
  await press(app,'Terminal 2');
  expect(draft()).toBe('ls');
  await press(app,'Terminal options');
  await press(app,'Filter output');
  await fill(app,'Filter terminal lines','hello');
  await press(app,'Output');
  await press(app,'Terminal');
  expect(draft()).toBe('ls');
 }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=old}
});

test('Agent scopes Approve All to one build and remembers confirmed Full Access',async()=>{
  const previous=NativeModules.OmiSecureStore;
  const prefs=fakePreferences();
  const files=new Map<string,string>();
  const runWorkspaceCommand=jest.fn(async()=>({exitCode:0,output:'OK'}));
  NativeModules.OmiSecureStore={...prefs,localCodeAvailable:async()=>true,localCode:async()=>'```py\nprint(42)\n```',
    saveCodeFile:async(_:string,path:string,_old:any,text:string)=>{files.set(path,text);return true},
    readWorkspaceFile:async(_:string,path:string)=>files.get(path),runWorkspaceCommand,listWorkspaceFiles:async()=>[]};
  const app=await mount();
  const build=async(name:string)=>{
    await fill(app,'Code prompt','/build '+name+'.py print 42');
    await act(async()=>{byLabel(app,'Send coding task').props.onPress()});
  };
  try{
    await press(app,'Omi Code');
    await build('first');
    await press(app,'Approve All');
    expect(runWorkspaceCommand).toHaveBeenCalledTimes(1);
    await build('second');
    await press(app,'Allow permission');
    expect(runWorkspaceCommand).toHaveBeenCalledTimes(1);
    await press(app,'Full Access');
    await press(app,'Allow permission');
    expect(prefs.values.computerAccessMode).toBe('full-access');
    await build('third');
    expect(runWorkspaceCommand).toHaveBeenCalledTimes(3);
    await press(app,'Return to approval prompts');
    expect(prefs.values.computerAccessMode).toBe('ask-every-time');
  }finally{await act(async()=>app.unmount());NativeModules.OmiSecureStore=previous}
});

test('Code hides welcome shortcuts and keeps explorer and dock controls',async()=>{
  const old=NativeModules.OmiSecureStore;
  NativeModules.OmiSecureStore={listWorkspaceFiles:async()=>[]};
  const app=await mount();
  try {
    await press(app,'Omi Code');
    for(const label of ['Create from welcome','Find from welcome','Terminal from welcome','Plan a change','Review code','Write tests']) expect(app.root.findAllByProps({accessibilityLabel:label})).toHaveLength(0);
    await press(app,'New explorer file');
    expect(byLabel(app,'Create file')).toBeDefined();
    await press(app,'Cancel new file');
    await press(app,'Search explorer');
    expect(app.root.findAllByProps({accessibilityLabel:'Filter files'}).length).toBeGreaterThan(0);
    await press(app,'Toggle bottom panel');
    await press(app,'Toggle bottom panel');
    await press(app,'New terminal');
    expect(byLabel(app,'Terminal 2').props.accessibilityState.selected).toBe(true);
    await press(app,'Resize bottom panel');
    expect(byLabel(app,'Resize bottom panel').props.accessibilityState.selected).toBe(true);
    await press(app,'Terminal 1');
    expect(byLabel(app,'Terminal 1').props.accessibilityState.selected).toBe(true);
  } finally { await act(async()=>app.unmount()); NativeModules.OmiSecureStore=old; }
});

test('menu bar routes Code, recent chats, new chat and settings to the main window',async()=>{
  const previousStore=NativeModules.OmiSecureStore;
  NativeModules.OmiSecureStore={listWorkspaceFiles:async()=>[]};
  const previous=NativeModules.OmiShortcuts;
  NativeModules.OmiShortcuts={updateMiniState:jest.fn(),addListener:jest.fn(),removeListeners:jest.fn()};
  const app=await mount();
  const send=(action:string,chat?:string)=>act(async()=>{DeviceEventEmitter.emit('OmiMiniCommand',{action,chat})});
  try{
    await send('desktopCode');
    expect(byLabel(app,'New terminal')).toBeDefined();
    await send('desktopRecent','Missing');
    expect(byLabel(app,'New terminal')).toBeDefined();
    await send('desktopRecent','First chat');
    expect(app.root.findAllByProps({children:'Hi'}).length).toBeGreaterThan(0);
    await send('desktopNew');
    expect(app.root.findAllByProps({children:'Hi'})).toHaveLength(0);
    await send('desktopSettings');
    expect(app.root.findAllByProps({children:'Appearance'}).length).toBeGreaterThan(0);
  }finally{await act(async()=>app.unmount());NativeModules.OmiShortcuts=previous;NativeModules.OmiSecureStore=previousStore}
});
