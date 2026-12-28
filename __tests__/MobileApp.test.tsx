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

test('signed-in pairing needs explicit typing opt-in, supports both directions and ends the session',async()=>{
  const {GoogleSync}=jest.requireActual('../companion/GoogleSync');
  const {GoogleAccount}=jest.requireActual('../companion/GoogleAccount');
  const account={profile:{id:'test',name:'Owner'},busy:false,toggle:jest.fn()};
  const history={tasks:[],conversations:{}};
  const snapshot=jest.spyOn(GoogleSync.prototype,'snapshot').mockResolvedValue({model:'Local',history});
  let channel='';
  const request=jest.fn(async(path:string,body?:any)=>{
    if(path==='/api/status')return {platform:'macOS',screen:true,activitySync:true,model:'Local'};
    if(path==='/api/phone-activity'){channel=body.channel??'';return {ok:true};}
    if(path==='/api/mac-draft')return {channel,text:'from Mac'};
    if(path==='/api/screen')return {width:500,height:400,image:'data:image/png;base64,AA'};
    if(path==='/api/history')return history;
    return {ok:true};
  });
  const wirelessConnect=jest.fn(async()=>({url:'test-only',request}));
  let app!:ReactTestRenderer.ReactTestRenderer;
  const input=(label:string)=>app.root.findAll(node=>node.props.accessibilityLabel===label&&typeof node.props.onChangeText==='function').at(-1)!;
  const press=(label:string)=>act(async()=>{
    const btn=app.root.findAll(node=>typeof node.props.onPress==='function'&&(node.props.accessibilityLabel===label||node.findAll(child=>child.props.children===label).length>0)).at(-1);
    if(!btn)throw new Error('Missing '+label);
    btn.props.onPress();
  });
  jest.useFakeTimers();
  try{
    await act(async()=>{app=ReactTestRenderer.create(<GoogleAccount.Provider value={account}><MobileApp wirelessConnect={wirelessConnect}/></GoogleAccount.Provider>);});
    expect(wirelessConnect).not.toHaveBeenCalled();
    await press('Pair for screen and typing');
    await act(async()=>input('Wireless pairing code').props.onChangeText('dummy'));
    await press('Connect wirelessly');
    await press('Chat');
    await act(async()=>input('Message Omi').props.onChangeText('my draft'));
    expect(request.mock.calls.some(([,v])=>v?.draft==='my draft')).toBe(false);
    await press('Share this draft with Mac');
    await act(async()=>{jest.advanceTimersByTime(700);});
    expect(request.mock.calls.some(([,v])=>v?.draft==='my draft')).toBe(true);
    expect(input('Message Omi').props.value).toBe('my draft');
    await press('Insert');
    expect(input('Message Omi').props.value).toBe('my draftfrom Mac');
    await press('Computer screen');
    expect(channel).toBe('');
    await act(async()=>input('Type on computer').props.onChangeText('abc'));
    await press('Type');
    expect(request.mock.calls.some(([path,v])=>path==='/api/input'&&v.text==='abc')).toBe(true);
    await press('End pairing');
    expect(request.mock.calls.some(([path])=>path==='/api/disconnect')).toBe(true);
    const count=request.mock.calls.length;
    await act(async()=>{jest.advanceTimersByTime(4000);});
    expect(request).toHaveBeenCalledTimes(count);
  }finally{if(app)await act(async()=>app.unmount());jest.useRealTimers();snapshot.mockRestore();}
});
