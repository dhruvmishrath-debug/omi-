import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import MobileApp from '../companion/MobileApp';

test('searches history when a chat has no stored messages', async () => {
  const saved = {
    tasks: ['constructor', 'Project notes'],
    conversations: {'Project notes': [{role: 'assistant', text: 'Release checklist'}]},
  };
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async url => ({
    ok: true,
    json: async () => String(url).endsWith('/api/status')
      ? {model: 'Omi Local', platform: 'macOS', screen: false} : saved,
  } as Response));
  let app!: ReactTestRenderer.ReactTestRenderer;
  const input = (label: string) => app.root.findAll(node => node.props.accessibilityLabel === label
    && typeof node.props.onChangeText === 'function').at(-1)!;
  const press = (label: string) => app.root.findAll(node => typeof node.props.onPress === 'function'
    && (node.props.accessibilityLabel === label
      || node.findAll(child => child.props.children === label).length > 0)).at(-1)!;
  try {
    await act(async () => { app = ReactTestRenderer.create(<MobileApp />); });
    await act(async () => {
      input('Computer address').props.onChangeText('http://127.0.0.1:8765');
      input('Pairing key').props.onChangeText('example-key');
    });
    await act(async () => press('Connect').props.onPress());
    await act(async () => input('Search chats').props.onChangeText('checklist'));
    expect(press('Project notes')).toBeDefined();
    expect(press('constructor')).toBeUndefined();
  } finally {
    if (app) await act(async () => app.unmount());
    fetchMock.mockRestore();
  }
});

test('pairs, reads a host chat, and sends a follow-up using the pairing key', async () => {
  const reply = 'Hello from the host\n\n```js\n  const answer = 42;\n```';
  const saved = { tasks: ['Existing chat', 'Another task'], conversations: { 'Existing chat': [{ role: 'assistant', text: reply }] } };
  const copyText = jest.fn(async (_text: string) => true);
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const route = String(url).replace('http://127.0.0.1:8765', '');
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer example-key' });
    const body = route === '/api/status' ? { model: 'Omi Local', platform: 'macOS', screen: false }
      : route === '/api/chat' ? { title: 'Existing chat', text: 'Reply' } : saved;
    if (route === '/api/chat') expect(JSON.parse(String(options?.body))).toEqual({ title: 'Existing chat', prompt: 'Follow up', mode:'Ask', requestID:expect.any(String) });
    return { ok: true, json: async () => body } as Response;
  });
  let app!: ReactTestRenderer.ReactTestRenderer;
  const input = (label: string) => app.root.findAll(node => node.props.accessibilityLabel === label
    && typeof node.props.onChangeText === 'function').at(-1)!;
  const press = (label: string) => app.root.findAll(node => typeof node.props.onPress === 'function'
    && (node.props.accessibilityLabel === label
      || node.findAll(child => child.props.children === label).length > 0)).at(-1)!;
  try {
    await act(async () => { app = ReactTestRenderer.create(<MobileApp copyText={copyText} />); });
    await act(async () => {
      input('Computer address').props.onChangeText('http://127.0.0.1:8765');
      input('Pairing key').props.onChangeText('example-key');
    });
    await act(async () => press('Connect').props.onPress());
    await act(async () => input('Search chats').props.onChangeText('answer = 42'));
    expect(press('Another task')).toBeUndefined();
    await act(async () => press('Existing chat').props.onPress());
    await act(async () => press('Copy reply').props.onPress());
    expect(copyText).toHaveBeenLastCalledWith(reply);
    await act(async () => press('Copy code').props.onPress());
    expect(copyText).toHaveBeenLastCalledWith('  const answer = 42;');
    await act(async () => input('Message Omi').props.onChangeText('Follow up'));
    await act(async () => press('Send').props.onPress());
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/chat'))).toHaveLength(1);
  } finally {
    if (app) await act(async () => app.unmount());
    fetchMock.mockRestore();
  }
});

test('stops an active phone request and asks the paired host to cancel it', async () => {
  let cancelledRequest: string | undefined;
  let activeID: string | undefined;
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const route = String(url).replace('http://127.0.0.1:8765', '');
    if (route === '/api/chat') {
      activeID = JSON.parse(String(options?.body)).requestID;
      return new Promise<Response>((_, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new Error('Aborted')), {once:true});
      });
    }
    if (route === '/api/stop') {
      cancelledRequest = JSON.parse(String(options?.body)).requestID;
      return {ok:true,json:async()=>({ok:true})} as Response;
    }
    const body = route === '/api/status'
      ? {model:'Omi Local',platform:'macOS',screen:false}
      : {tasks:[],conversations:{}};
    return {ok:true,json:async()=>body} as Response;
  });
  let app!: ReactTestRenderer.ReactTestRenderer;
  const input = (label: string) => app.root.findAll(node => node.props.accessibilityLabel === label
    && typeof node.props.onChangeText === 'function').at(-1)!;
  const press = (label: string) => app.root.findAll(node => typeof node.props.onPress === 'function'
    && (node.props.accessibilityLabel === label
      || node.findAll(child => child.props.children === label).length > 0)).at(-1)!;
  try {
    await act(async () => { app = ReactTestRenderer.create(<MobileApp />); });
    await act(async () => {
      input('Computer address').props.onChangeText('http://127.0.0.1:8765');
      input('Pairing key').props.onChangeText('example-key');
    });
    await act(async () => press('Connect').props.onPress());
    await act(async () => press('＋ New chat').props.onPress());
    await act(async () => input('Message Omi').props.onChangeText('Stop this response'));
    await act(async () => press('Send').props.onPress());
    await act(async () => press('Stop response').props.onPress());
    expect(activeID).toBeDefined();
    expect(cancelledRequest).toBe(activeID);
    expect(press('Send')).toBeDefined();
    expect(input('Message Omi').props.value).toBe('Stop this response');
  } finally {
    if (app) await act(async () => app.unmount());
    fetchMock.mockRestore();
  }
});
