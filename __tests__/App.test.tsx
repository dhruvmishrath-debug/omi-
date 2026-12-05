import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App, { parseComputerCommand } from '../App';
import { askProvider, loadAutomations, loadLocalHistory, loadProviders, loadWorkspaces, saveAutomations, saveLocalHistory, type ProviderConfig } from '../models';

jest.mock('../models', () => ({
  ...jest.requireActual('../models'),
  askProvider: jest.fn(),
  loadProviders: jest.fn(),
  loadAutomations: jest.fn(async () => []),
  saveAutomations: jest.fn(async () => {}),
  getDefaultProvider: jest.fn(async () => 'test'),
  loadWorkspaces: jest.fn(async () => ['/tmp/my-project']),
  loadLocalHistory: jest.fn(),
  saveLocalHistory: jest.fn(async () => {}),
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
  expect(jest.mocked(saveLocalHistory).mock.lastCall?.[0].conversations['Keep this on this Mac']).toEqual([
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
