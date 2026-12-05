import { NativeModules } from 'react-native';
import {
  askProvider,
  providerCostLabel,
  recentChatContext,
  TERMINAL_PROVIDER_KEYS,
  type ProviderConfig,
} from '../models';

jest.mock('react-native', () => ({
  NativeModules: {
    OmiSecureStore: {
      runMyAgent: jest.fn(async () => 'agent reply'),
      getSecret: jest.fn(async (key: string) => (key === 'provider.openai-1' ? 'sk-test-key' : '')),
      setSecret: jest.fn(async () => true),
      deleteSecret: jest.fn(async () => true),
      getPreference: jest.fn(async () => null),
      setPreference: jest.fn(async () => true),
    },
  },
}));

const runMyAgent = NativeModules.OmiSecureStore.runMyAgent as jest.Mock;

const ollama: ProviderConfig = {
  id: 'ollama-1',
  kind: 'Ollama',
  label: 'Omi Local',
  baseUrl: 'http://127.0.0.1:11434/v1',
  model: 'llama3.2:3b',
};

const openai: ProviderConfig = {
  id: 'openai-1',
  kind: 'OpenAI',
  label: 'OpenAI',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-5.6',
};

beforeEach(() => {
  jest.clearAllMocks();
  runMyAgent.mockResolvedValue('agent reply');
});

test('every non-CLI provider maps to a terminal agent key, with free local labelled free', () => {
  expect(TERMINAL_PROVIDER_KEYS.Ollama).toBe('ollama');
  expect(TERMINAL_PROVIDER_KEYS['llama.cpp']).toBe('llamacpp');
  expect(TERMINAL_PROVIDER_KEYS.Grok).toBe('grok');
  expect(TERMINAL_PROVIDER_KEYS['OpenCode Console']).toBe('opencode-console');
  expect(providerCostLabel('Ollama')).toBe('Free · local');
  expect(providerCostLabel('OpenAI')).toBe('Your API key');
});

test('recent request context stays bounded while retaining the newest user prompt', () => {
  const turns = Array.from({ length: 20 }, (_, index) => ({
    role: index % 2 ? 'assistant' as const : 'user' as const,
    text: `turn-${index}`,
  }));
  const recent = recentChatContext(turns, 4, 32);
  expect(recent).toEqual(turns.slice(-4));
  expect(recent.map(turn => turn.text).join('').length).toBeLessThanOrEqual(32);
});

test('Code mode runs the free terminal agent with a local model and no API key', async () => {
  const reply = await askProvider(
    ollama,
    [{ role: 'user', text: 'Fix the bug in src/App.ts' }],
    '/tmp/my-project',
    'Code',
  );
  expect(reply).toBe('agent reply');
  expect(runMyAgent).toHaveBeenCalledWith(
    expect.stringContaining('Fix the bug in src/App.ts'),
    '/tmp/my-project',
    'ollama',
    'llama3.2:3b',
    'http://127.0.0.1:11434/v1',
    '',
    'auto',
  );
});

test('Plan mode with a workspace runs the terminal agent read-only', async () => {
  await askProvider(ollama, [{ role: 'user', text: 'Review this project' }], '/tmp/my-project', 'Plan');
  expect(runMyAgent).toHaveBeenCalledWith(
    expect.any(String),
    '/tmp/my-project',
    'ollama',
    'llama3.2:3b',
    'http://127.0.0.1:11434/v1',
    '',
    'plan',
  );
});

test('Code mode passes the user API key through for a famous cloud model', async () => {
  const reply = await askProvider(
    openai,
    [{ role: 'user', text: 'Add a login page' }],
    '/tmp/my-project',
    'Code',
  );
  expect(reply).toBe('agent reply');
  expect(runMyAgent).toHaveBeenCalledWith(
    expect.any(String),
    '/tmp/my-project',
    'openai',
    'gpt-5.6',
    'https://api.openai.com/v1',
    'sk-test-key',
    'auto',
  );
});

test('Code mode without an API key for a paid model fails before launching the agent', async () => {
  const paidWithoutKey: ProviderConfig = { ...openai, id: 'openai-2' };
  await expect(
    askProvider(paidWithoutKey, [{ role: 'user', text: 'Hi' }], '/tmp/my-project', 'Code'),
  ).rejects.toThrow(/Add an API key/);
  expect(runMyAgent).not.toHaveBeenCalled();
});

test('Code mode without a workspace fails before launching the agent', async () => {
  await expect(
    askProvider(ollama, [{ role: 'user', text: 'Hi' }], '', 'Code'),
  ).rejects.toThrow(/Choose a workspace/);
  expect(runMyAgent).not.toHaveBeenCalled();
});
