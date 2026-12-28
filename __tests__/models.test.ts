import { NativeModules } from 'react-native';
import {
  askProvider,
  discoverModels,
  loadProviders,
  providerCostLabel,
  recentChatContext,
  saveProviderSecret,
  TERMINAL_PROVIDER_KEYS,
  type ProviderConfig,
} from '../models';

jest.mock('react-native', () => ({
  NativeModules: {
    OmiSecureStore: {
      runMyAgent: jest.fn(async () => 'agent reply'),
      ensureLocalOllama: jest.fn(async () => true),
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

test('waits for a single local Ollama startup before concurrent requests', async () => {
  const ensure = NativeModules.OmiSecureStore.ensureLocalOllama as jest.Mock;
  let ready!: () => void;
  ensure.mockImplementationOnce(() => new Promise<void>(resolve => { ready = resolve; }));
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'Ready' } }], data: [{ id: ollama.model }] }),
  } as Response);
  try {
    const chat = askProvider(ollama, [{ role: 'user', text: 'Hi' }]);
    const list = discoverModels('Ollama', ollama.baseUrl, '');
    expect(ensure).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    ready();
    await expect(chat).resolves.toBe('Ready');
    await expect(list).resolves.toEqual([ollama.model]);
  } finally {
    fetchMock.mockRestore();
  }
});

test('reports an unavailable local Ollama server and allows a subsequent retry', async () => {
  const ensure = NativeModules.OmiSecureStore.ensureLocalOllama as jest.Mock;
  ensure.mockRejectedValueOnce(new Error('Ollama did not respond'));
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true, json: async () => ({ data: [{ id: ollama.model }] }),
  } as Response);
  try {
    await expect(discoverModels('Ollama', ollama.baseUrl, '')).rejects.toThrow('Ollama did not respond');
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(discoverModels('Ollama', ollama.baseUrl, '')).resolves.toEqual([ollama.model]);
    expect(ensure).toHaveBeenCalledTimes(2);
  } finally {
    fetchMock.mockRestore();
  }
});

test('every non-CLI provider maps to a terminal agent key, with free local labelled free', () => {
  expect(TERMINAL_PROVIDER_KEYS.Ollama).toBe('ollama');
  expect(TERMINAL_PROVIDER_KEYS['llama.cpp']).toBe('llamacpp');
  expect(TERMINAL_PROVIDER_KEYS.Grok).toBe('grok');
  expect(TERMINAL_PROVIDER_KEYS['OpenCode Console']).toBe('opencode-console');
  expect(providerCostLabel('Ollama')).toBe('Free · local');
  expect(providerCostLabel('OpenAI')).toBe('Your API key');
});

test('API keys are written only through the macOS Keychain secure-store bridge', async () => {
  const setSecret = NativeModules.OmiSecureStore.setSecret as jest.Mock;
  await saveProviderSecret('openai-1', 'sk-local-test-value');
  expect(setSecret).toHaveBeenCalledWith('provider.openai-1', 'sk-local-test-value');
});

test('API key setup reports when secure Keychain storage fails', async () => {
  (NativeModules.OmiSecureStore.setSecret as jest.Mock).mockResolvedValueOnce(false);
  await expect(saveProviderSecret('openai-1', 'sk-local-test-value'))
    .rejects.toThrow('Omi could not securely save the API key in macOS Keychain.');
});

test('loads the legacy Ollama model with its original provider ID and settings', async () => {
  const saved = { ...ollama, kind: 'XROKS_16_B', label: 'My local model' };
  NativeModules.OmiSecureStore.getPreference.mockResolvedValueOnce(JSON.stringify([saved, null, openai]));
  expect(await loadProviders()).toEqual([{ ...saved, kind: 'Ollama' }, openai]);
  expect(NativeModules.OmiSecureStore.setPreference).not.toHaveBeenCalled();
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
    '',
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
    '',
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
    '',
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

test('disabled connections fail before a model request or key lookup',async()=>{
  const read=jest.mocked(NativeModules.OmiSecureStore.getSecret);
  read.mockClear();
  await expect(askProvider({...ollama,disabled:true},[])).rejects.toThrow('disabled');
  expect(read).not.toHaveBeenCalled();
});

test('discovery ignores malformed and duplicate models and explains quota errors',async()=>{
  const fetchMock=jest.spyOn(globalThis,'fetch');
  try{
    fetchMock.mockResolvedValueOnce({ok:true,json:async()=>({data:[null,{},'alpha',{id:'alpha'},{name:'beta'}]})} as Response);
    expect(await discoverModels('Custom','http://localhost:9090/v1','')).toEqual(['alpha','beta']);
    fetchMock.mockResolvedValueOnce({ok:false,status:429,json:async()=>({})} as Response);
    await expect(discoverModels('Custom','http://localhost:9090/v1','')).rejects.toThrow('Quota');
  }finally{fetchMock.mockRestore();}
});
