import {GoogleSync, type RemoteRequest} from './GoogleSync';
import {supportsGoogle, GoogleAccount, useGoogleAccount} from './GoogleAccount';
import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  AppState, ActivityIndicator, Alert, FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import type { ChatTurn, LocalHistory } from '../models';
import {palettes,type Palette} from './themes';
const Appearance=React.createContext(palettes.dark);

type ChatMode = 'Ask' | 'Plan' | 'Code';
type Connection = {
  url: string; key: string; platform: string; model: string; screen: boolean;
  modes?: ChatMode[]; workspace?: string | null; activitySync?: boolean;
  wireless?: WirelessConnection;
  google?: boolean;
};
type WirelessConnection = {
  url: string;
  request: (path: string, body: object | undefined, signal: AbortSignal) => Promise<unknown>;
};
type MobileProps = {
  visible?:boolean;palette?:Palette;
  copyText?: (text: string) => Promise<boolean>;
  insets?: { top: number; right: number; bottom: number; left: number };
  wirelessConnect?: (code: string) => Promise<WirelessConnection>;
  PairingScanner?: React.ComponentType<{ onCode: (value: string) => void; onClose: () => void }>;
};
type CursorMode = 'click' | 'move' | 'doubleClick' | 'rightClick' | 'drag';
type Point = { x: number; y: number };
const emptyHistory: LocalHistory = { tasks: [], conversations: {}, archivedTasks: [] };
const emptyTurns: ChatTurn[] = [];
const mascot = require('../assets/omi-mascot.png');
const modeDetails: Record<ChatMode, string> = {
  Ask: 'Chat with the computer’s model',
  Plan: 'Plan a task or review a shared folder',
  Code: 'Create and edit files in the shared folder',
};

async function request<T>(connection: Pick<Connection, 'url' | 'key' | 'wireless'>, path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, {once:true});
  const timeout = setTimeout(() => controller.abort(), path === '/api/chat' ? 125_000 : 15000);
  try {
    if (connection.wireless) return await connection.wireless.request(path, body, controller.signal) as T;
    const response = await fetch(connection.url + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + connection.key, ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The computer rejected the request.');
    return result as T;
  } catch (error) {
    if (signal?.aborted) throw new Error('Stopped by you.');
    if (controller.signal.aborted) {
      throw new Error(path === '/api/status'
        ? 'No response from Omi on your Mac. Keep Omi open with a fresh “Pair a phone” QR, and connect both devices to the same Wi-Fi. QR pairing does not work over mobile data or across the internet yet.'
        : 'The computer didn’t respond in time. Check that Omi is still open on your Mac and both devices are on the same Wi-Fi.');
    }
    if (error instanceof TypeError) throw new Error('Couldn’t reach Omi. Check the host address and connection.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

function hostAddress(value: string) {
  const address = value.trim().replace(/\/+$/, '');
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(address)) return address;
  if (/^https:\/\/[a-z\d.-]+(?::\d+)?$/i.test(address)) return address;
  throw new Error('Enter the host’s HTTPS address or a localhost address for USB or simulator use.');
}

export default function MobileApp(props: MobileProps) {
  const shared = useContext(GoogleAccount);
  return <Appearance.Provider value={props.palette??palettes.dark}>{shared ? <MobileContent {...props} account={shared} /> : <StandaloneMobile {...props} />}</Appearance.Provider>;
}
function StandaloneMobile(props: MobileProps) {
  const account = useGoogleAccount();
  return <MobileContent {...props} account={account} />;
}
function MobileContent({visible=true,copyText, insets, wirelessConnect, PairingScanner, account}: MobileProps & {account: ReturnType<typeof useGoogleAccount>}) {
  const COLORS=useContext(Appearance);
  const styles=useStyles();
  useEffect(()=>{if(!visible){setChannel('');setMacDraft('');setFrame('');setTyping('');}},[visible]);
  const [address, setAddress] = useState('');
  const [key, setKey] = useState('');
  const [code, setCode] = useState('');
  const [manualPair, setManualPair] = useState(false);
  const [offline,setOffline]=useState(false);
  const [reconnect,setReconnect]=useState(0);
  const [pairing,setPairing]=useState(false);
  const [channel,setChannel]=useState('');
  const [macDraft,setMacDraft]=useState('');
  const [foreground,setForeground]=useState(AppState.currentState!=='background');
  const [scanning, setScanning] = useState(false);
  const pendingWireless = useRef<{ code: string; transport: WirelessConnection } | null>(null);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [history, setHistory] = useState(emptyHistory);
  const [title, setTitle] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
      messages.current?.scrollToEnd({ animated: false });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [screen, setScreen] = useState<'chat' | 'chats' | 'remote'>('chats');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ChatMode>('Ask');
  const [choosingMode, setChoosingMode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [frame, setFrame] = useState('');
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  const [cursor, setCursor] = useState<CursorMode>('click');
  const [typing, setTyping] = useState('');
  const [remoteBusy, setRemoteBusy] = useState(false);
  const actionPending = useRef(false);
  const dragStart = useRef<Point | null>(null);
  const previewSize = useRef({ width: 0, height: 0 });
  const currentConnection = useRef<Connection | null>(null);
  const activityRevision = useRef(Date.now());
  const messages = useRef<FlatList<ChatTurn>>(null);
  useEffect(() => {
    if(pairing || (currentConnection.current&&!currentConnection.current.google))return;
    if (!account.profile?.id) {
      if (currentConnection.current?.google) {
        currentConnection.current = null;
        setConnection(null);
        setHistory(emptyHistory);
        setTitle(null);
      }
      return;
    }
    const sync = new GoogleSync(account.profile.id);
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const connect = async () => {
      try {
        const snapshot = await sync.snapshot();
        if (!active) return;
        const next: Connection = {
          url: 'google-drive', key: '', platform: 'Mac', model: snapshot.model, screen: false, google: true,
          modes: ['Ask', 'Plan', 'Code'], workspace: snapshot.workspace,
          wireless: {
            url: 'google-drive',
            request: async (path, body, signal) => {
              if (path === '/api/history') {
                const latest = await sync.snapshot();
                if(currentConnection.current?.google && currentConnection.current.workspace !== latest.workspace) {
                  const updated = {...currentConnection.current, workspace: latest.workspace, model: latest.model};
                  currentConnection.current = updated; setConnection(updated);
                }
                return latest.history;
              }
              if (path === '/api/chat') return sync.send(body as RemoteRequest, signal);
              throw new Error('This action requires a local desktop connection.');
            },
          },
        };
        currentConnection.current = next;
        setHistory(snapshot.history);
        setConnection(next);
        setError('');
        setScreen('chats');
      } catch (error) {
        if (active) {
          setError(error instanceof Error ? error.message : 'Google sync unavailable.');
          timer = setTimeout(connect, 5000);
        }
      }
    };
    void connect();
    return () => { active = false; clearTimeout(timer); };
  }, [account.profile?.id,pairing,reconnect]);
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>{
      setForeground(state==='active');
      if(state!=='active'){setChannel('');setMacDraft('');setFrame('');setTyping('');}
    });
    return ()=>sub.remove();
  },[]);
  useEffect(()=>{
    if(!connection?.activitySync||!connection.wireless||connection.google)return;
    const close=()=>{void request(connection,'/api/phone-activity',{
      screen:'disconnected',title:null,draft:'',query:'',revision:++activityRevision.current,
    }).catch(()=>{});};
    if(!visible||!channel||!foreground||screen!=='chat'){close();return;}
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    const refresh=async()=>{
      try{
        const value=await request<{channel?:string;text?:string}>(connection,'/api/mac-draft');
        if(active)setMacDraft(value.channel===channel?value.text??'':'');
      }catch{if(active){setMacDraft('');setChannel('');setError('Shared typing disconnected.');}}
      if(active)timer=setTimeout(refresh,500);
    };
    void refresh();
    return ()=>{active=false;clearTimeout(timer);close();};
  },[connection,channel,foreground,screen,visible]);
  useEffect(()=>{
    if(!visible||!channel||!connection?.activitySync||!foreground||screen!=='chat')return;
    const publish=()=>{
      void request(connection,'/api/phone-activity',{screen,title,channel,revision:++activityRevision.current,draft:draft.slice(0,5000),query:''})
        .catch(()=>{if(currentConnection.current===connection)setChannel('');});
    };
    const timer=setTimeout(publish,150);
    const heartbeat=setInterval(publish,5000);
    return ()=>{clearTimeout(timer);clearInterval(heartbeat);};
  },[connection,channel,screen,title,draft,foreground,visible]);
  const copy = async (text: string, id: string) => {
    try {
      if (!await copyText?.(text)) throw new Error();
      if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
      setCopied(id);
      copyTimer.current = setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Couldn’t copy. Touch and hold the text to select it.');
    }
  };
  useEffect(() => () => {
    if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
  }, []);

  const pair = async (wirelessCode?: string) => {
    if (busy||!visible) return;
    setBusy(true);
    setError('');
    try {
      let wireless: WirelessConnection | undefined;
      if (wirelessCode !== undefined && wirelessConnect) {
        const value = wirelessCode.trim();
        setCode(value);
        if (pendingWireless.current?.code === value) {
          wireless = pendingWireless.current.transport;
        } else {
          wireless = await wirelessConnect(value);
          pendingWireless.current = { code: value, transport: wireless };
        }
      }
      const nextTransport = wireless ? { url: wireless.url, key: '', wireless } : { url: hostAddress(address), key: key.trim() };
      if (!wireless && !nextTransport.key) throw new Error('Enter the pairing key shown on the computer.');
      const status = await request<Omit<Connection, 'url' | 'key'>>(nextTransport, '/api/status');
      const initial = await request<LocalHistory>(nextTransport, '/api/history');
      const next = { ...status, ...nextTransport };
      currentConnection.current = next;
      setHistory(initial);
      setConnection(next);setOffline(false);
      setPairing(false);setTitle(null);setChannel('');setMacDraft('');
      setKey('');
      setCode('');
      pendingWireless.current = null;
      setScreen('chats');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t pair this phone.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!visible|| !connection || busy || !foreground||offline||pairing) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        if (screen === 'remote') {
          const data = await request<{ image: string; width: number; height: number }>(connection, '/api/screen');
          if (active) {
            setFrame(data.image);
            setFrameSize({ width: data.width, height: data.height });
          }
        } else {
          const next = await request<LocalHistory>(connection, '/api/history');
          if (active) setHistory(next);
        }
      } catch (e) {
        if (active) {
          setOffline(true);setFrame('');setChannel('');setMacDraft('');
          setError(e instanceof Error ? e.message : 'Connection interrupted.');
        }
      } finally {
        if (active) timeout = setTimeout(refresh, screen === 'remote' ? 300 : 3000);
      }
    };
    void refresh();
    return () => { active = false; clearTimeout(timeout); };
  }, [busy, connection, screen,foreground,offline,pairing,visible]);

  const send = async (current: Connection, prompt: string) => {
    if(offline){setError('Reconnect before sending.');return;}
    if (currentConnection.current !== current || sending.current) return;
    setChannel('');setMacDraft('');
    sending.current = true;
    const controller = new AbortController();
    const requestID = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    if (!current.google) controller.signal.addEventListener('abort', () => {
      void request(current, '/api/stop', {requestID}).catch(() => {});
    }, {once:true});
    activeRequest.current = controller;
    setBusy(true);
    setError('');
    try {
      const body = { title, prompt, mode, requestID };
      const reply = await request<{ title: string; text: string }>(current, '/api/chat', body, controller.signal);
      if (currentConnection.current !== current || controller.signal.aborted) return;
      setTitle(reply.title);
      setDraft('');
      setHistory(previous => ({
        ...previous,
        tasks: [reply.title, ...previous.tasks.filter(item => item !== reply.title)],
        conversations: {
          ...previous.conversations,
          [reply.title]: [
            ...(Object.hasOwn(previous.conversations, reply.title) ? previous.conversations[reply.title] : emptyTurns),
            { role: 'user', text: prompt },
            { role: 'assistant', text: reply.text },
          ],
        },
      }));
    } catch (e) {
      if (currentConnection.current === current) setError(e instanceof Error ? e.message : 'Omi couldn’t send a reply.');
    } finally {
      activeRequest.current = null;
      sending.current = false;
      setBusy(false);
    }
  };

  const submit = () => {
    const prompt = draft.trim();
    if (!connection || busy || !prompt) return;
    if (mode === 'Code' && !connection.google) {
      Alert.alert('Edit workspace files?', `Omi can create and edit files in ${connection.workspace ?? 'the shared workspace'} for this task.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Run task', onPress: () => { void send(connection, prompt); } },
      ]);
    } else {
      void send(connection, prompt);
    }
  };

  const control = async (action: string, fields: object = {}) => {
    if (!visible|| !frame || offline || !foreground || screen!=='remote'|| !connection?.screen || actionPending.current) return;
    actionPending.current = true;
    setRemoteBusy(true);
    setError('');
    try {
      await request(connection, '/api/input', { action, ...fields });
      if (action === 'type') setTyping('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The computer did not accept that input.');
    } finally {
      actionPending.current = false;
      setRemoteBusy(false);
    }
  };

  const show = (next: typeof screen) => {
    if(next!=='remote'){setFrame('');setFrameSize(null);setTyping('');}
    setChannel('');setMacDraft(''); setError(''); setChoosingMode(false); setScreen(next); };
  const disconnect = () => {
    setOffline(false);setPairing(false);setChannel('');setMacDraft('');
    if(account.profile && !connection?.google)setReconnect(old=>old+1);
    if(connection?.wireless&&!connection.google){
      void request(connection,'/api/disconnect',{}).catch(()=>setError('Stop the session in Mac Settings → Devices to confirm it ended.'));
    }else if (connection?.activitySync) {
      void request(connection, '/api/phone-activity', {
        screen: 'disconnected', title: null, draft: '', query: '', revision: ++activityRevision.current,
      }).catch(() => {});
    }
    currentConnection.current = null;
    setConnection(null);
    setHistory(emptyHistory);
    setTitle(null);
    setFrame('');
    setFrameSize(null);
    setTyping('');
    setQuery('');
    setMode('Ask');
    setChoosingMode(false);
    setError('');
  };
  const turns = title && Object.hasOwn(history.conversations, title) ? history.conversations[title] : emptyTurns;
  const search = query.trim().toLowerCase();
  const chats = search ? history.tasks.filter(item => item.toLowerCase().includes(search)
    || (Object.hasOwn(history.conversations, item) && history.conversations[item].some(turn => turn.text.toLowerCase().includes(search)))) : history.tasks;
  const modes = connection?.modes ?? ['Ask'];
  const openChat = (nextTitle: string | null) => {
    setTitle(nextTitle);
    setDraft('');
    setCopied(null);
    show('chat');
  };

  return (
    <View style={[styles.root, insets && {
      paddingTop: insets.top, paddingBottom: keyboardOpen ? 0 : insets.bottom,
      paddingLeft: insets.left, paddingRight: insets.right,
    }]}>
      <StatusBar barStyle={COLORS.onAccent==='#FFFFFF'?'dark-content':'light-content'} />
      <KeyboardAvoidingView
        style={styles.main}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? (insets?.top ?? 0) : 0}
        enabled={Platform.OS === 'ios'}>
        {Platform.OS === 'android' && supportsGoogle && account.profile ? (
          <View style={styles.accountCard}>
            {account.profile.photo ? <Image source={{uri:account.profile.photo}} style={styles.accountPhoto} /> : <Avatar />}
            <View style={{flex:1,minWidth:0,gap:4}}>
              <Text style={styles.accountName} numberOfLines={1}>{account.profile.name}</Text>
              <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
                <View style={[styles.statusDot, connection && styles.online]} />
                <Text style={styles.connectionText} numberOfLines={1}>{offline?'Offline':connection?.google?'Chat sync · Screen off':connection?'Paired with Mac':'Waiting for Mac'}</Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={account.toggle} disabled={account.busy} style={styles.accountAction}>
              <Text style={{color:COLORS.secondary,fontSize:12,fontWeight:'600'}}>{account.label}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.header}>
            <View style={styles.brand}><Avatar/><Text style={styles.title}>Mac workspace</Text></View>
            {Platform.OS === 'android' && supportsGoogle ? <Button label={account.label} onPress={account.toggle} disabled={account.busy} /> :
              <View style={[styles.connection, connection ? styles.connectionOnline : styles.connectionOffline]}>
                <View style={[styles.statusDot, connection && styles.online]} />
                <Text numberOfLines={1} style={styles.connectionText}>{offline?'Offline':connection ? connection.platform + ' connected' : 'Connect'}</Text>
              </View>}
          </View>
        )}
        {offline&&connection&&<View style={styles.row}>
          <Text accessibilityRole="alert" style={[styles.subtitle,styles.fill]}>Disconnected · Draft kept</Text>
          <Button label="Retry connection" onPress={()=>{setScreen('chat');setOffline(false);setError('');}}/>
          <Button label="End session" onPress={disconnect}/>
        </View>}
        {!!account.error && <Text style={[styles.error,styles.notice]}>{account.error}</Text>}
        {!!error && <View style={[styles.row, styles.notice]}>
          <Text accessibilityRole="alert" style={[styles.error, styles.grow]}>{error}</Text>
          <Button label="Dismiss" onPress={() => setError('')} />
        </View>}
        {!connection || pairing ? (
          <ScrollView contentContainerStyle={styles.setup} keyboardShouldPersistTaps="handled">
            <Image source={mascot} style={styles.hero} />
            <Text style={styles.welcomeTitle}>{account.profile&&!pairing ? "Connecting to Omi" : "Pair this phone"}</Text>
            {pairing&&<Button label="Back to sync" onPress={()=>{setPairing(false);setCode('');}}/>}
            {account.profile&&!connection&&!wirelessConnect&&<Button label="Reconnect" onPress={()=>setReconnect(old=>old+1)}/>}
            {wirelessConnect && <View style={styles.pair}>
              <Text style={styles.subtitle}>On your Mac, open Omi → Settings → Devices → Pair a phone and show a fresh QR. Keep Omi open while pairing. Both devices must be on the same Wi-Fi; this QR connection does not work over mobile data or across the internet yet.</Text>
              {PairingScanner && <Button label="Scan pairing QR" primary disabled={busy} onPress={() => setScanning(true)} />}
              <TextInput style={styles.field} value={code} onChangeText={setCode} maxLength={120} secureTextEntry
                autoCapitalize="none" autoCorrect={false} accessibilityLabel="Wireless pairing code"
                placeholder="Or paste the pairing code" placeholderTextColor={COLORS.secondary} />
              {!!code.trim() && <Button label={busy ? 'Connecting…' : 'Connect wirelessly'} disabled={busy} onPress={() => { void pair(code); }} />}
              {!account.profile&&<Button label={manualPair ? 'Hide address and key' : 'Use address and key'} disabled={busy} onPress={() => setManualPair(value => !value)} />}
            </View>}
            {scanning && PairingScanner && <PairingScanner onClose={() => setScanning(false)} onCode={value => {
              setScanning(false);
              void pair(value);
            }} />}
            {!account.profile && (!wirelessConnect || manualPair) && <View style={styles.pair}>
              <Text style={styles.subtitle}>Enter the address and pairing key from the Omi host.</Text>
              <Text style={styles.label}>Computer address</Text>
              <TextInput style={styles.field} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Computer address"
                keyboardType="url" value={address} onChangeText={setAddress} placeholder="https://your-computer.example" placeholderTextColor={COLORS.secondary} />
              <Text style={styles.label}>Pairing key</Text>
              <TextInput style={styles.field} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Pairing key"
                secureTextEntry value={key} onChangeText={setKey} placeholder="Enter your key" placeholderTextColor={COLORS.secondary} />
              <Button label={busy ? 'Connecting…' : 'Connect'} disabled={busy} primary onPress={() => { void pair(); }} />
            </View>}
          </ScrollView>
        ) : (
          <>
            {connection.wireless&&!connection.google&&<View style={[styles.row,{paddingHorizontal:14}]}>
              <Text style={[styles.subtitle,styles.fill]}>{offline?'Offline':connection.screen?'Paired · Screen control allowed':'Paired · Screen off'}</Text>
              <Button label="End pairing" disabled={busy} onPress={disconnect}/>
            </View>}
            <View style={styles.tabs}>
              <Tab label="Chat" selected={screen === 'chat'} disabled={busy} onPress={() => show('chat')} />
              <Tab label="History" selected={screen === 'chats'} disabled={busy} onPress={() => show('chats')} />
              {connection.screen && <Tab label="Computer screen" selected={screen === 'remote'} disabled={busy} onPress={() => show('remote')} />}
            </View>
            {screen === 'chats' && <View style={styles.content}>
              <View style={styles.headingRow}>
                <Text style={[styles.heading, styles.fill]}>Chat history</Text>
                <Button label="＋ New chat" onPress={() => openChat(null)} />
              </View>
              <TextInput style={styles.field} value={query} onChangeText={setQuery} placeholder="Search chats"
                accessibilityLabel="Search chats" returnKeyType="search" placeholderTextColor={COLORS.secondary} />
              <FlatList data={chats} keyExtractor={item => item} keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.historyList}
                ListEmptyComponent={<Text style={styles.subtitle}>{search ? 'No matching chats' : 'Your conversations will appear here.'}</Text>}
                renderItem={({ item }) => {
                  const turnsForChat = Object.hasOwn(history.conversations, item) ? history.conversations[item] : emptyTurns;
                  const lastTurn = turnsForChat[turnsForChat.length - 1];
                  const preview = lastTurn ? `${lastTurn.role === 'user' ? 'You' : 'Omi'} · ${lastTurn.text.replace(/\s+/g, ' ').trim()}` : 'No messages yet';
                  const archived = history.archivedTasks?.includes(item);
                  return <Pressable accessibilityRole="button"
                  style={({ pressed }) => [styles.chatItem, pressed && styles.pressed]} onPress={() => openChat(item)}>
                  <View style={styles.chatItemCopy}>
                    <View style={styles.chatItemTitleRow}>
                      <Text numberOfLines={1} style={styles.chatItemTitle}>{item}</Text>
                      {archived && <Text style={styles.archivedBadge}>Archived</Text>}
                    </View>
                    <Text numberOfLines={2} style={styles.chatPreview}>{preview}</Text>
                  </View>
                  <Text style={styles.chatChevron}>›</Text>
                </Pressable>;
                }} />
              {connection.google&&wirelessConnect&&<Button label="Pair for screen and typing" disabled={busy||!!draft} onPress={()=>setPairing(true)}/>}
              {(!connection.wireless||connection.google)&&<Button label="Disconnect" onPress={disconnect} />}
            </View>}
            {screen==='chat'&&connection.activitySync&&!!connection.wireless&&!connection.google&&<>
              <Button label={channel?'Stop sharing draft':'Share this draft with Mac'} onPress={()=>{
                setMacDraft('');setChannel(channel?'':String(++activityRevision.current));
              }}/>
              {!!channel&&<Text style={styles.subtitle}>Live draft shared with Mac · Avoid sensitive text</Text>}
              {!!channel&&!!macDraft&&<View style={styles.row}>
                <Text selectable style={[styles.subtitle,styles.fill]}>{macDraft}</Text>
                <Button label="Insert" onPress={()=>setDraft(old=>old+macDraft)}/>
              </View>}
            </>}
            {screen === 'chat' && <>
              <View style={[styles.headingRow, styles.chatTop]}>
                <Text style={[styles.chatTitle, styles.fill]} numberOfLines={1}>{title ?? 'New chat'}</Text>
                {title !== null && <Button label="＋ New chat" disabled={busy} onPress={() => openChat(null)} />}
              </View>
              <FlatList key={title ?? ''} ref={messages} style={styles.messages} data={turns} keyExtractor={(_, i) => String(i)}
                contentContainerStyle={turns.length ? styles.messageList : styles.emptyChat}
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() => messages.current?.scrollToEnd({ animated: false })}
                ListEmptyComponent={keyboardOpen ? null : <View style={styles.welcome}>
                  <Image source={mascot} style={styles.hero} />
                  <Text style={styles.welcomeTitle}>What are we working on?</Text>
                  <Text style={styles.welcomeCopy}>Ask Omi a question or plan your next task.</Text>
                  <View style={styles.row}>
                    <Button label="Plan a task" disabled={busy} onPress={() => {
                      if (modes.includes('Plan')) setMode('Plan');
                      setDraft('Help me plan ');
                    }} />
                    <Button label="Explore code" disabled={busy} onPress={() => setDraft('Help me understand ')} />
                  </View>
                </View>}
                renderItem={({ item, index }) => {
                  const user = item.role === 'user';
                  const id = String(index);
                  const label = user ? 'Copy prompt' : 'Copy reply';
                  return <View style={[styles.messageRow, user && styles.ownMessage]}>
                    {!user && <Avatar />}
                    <View style={[styles.bubble, user && styles.userBubble]}>
                      <View style={styles.messageHeader}>
                        <Text style={styles.assistant}>{user ? 'You' : 'Omi'}</Text>
                        {copyText && <CopyAction label={label} copied={copied === id} onPress={() => { void copy(item.text, id); }} />}
                      </View>
                      {user && !item.text.includes('```')
                        ? <Text selectable style={styles.message}>{item.text}</Text>
                        : <MessageBody text={item.text} copyCode={copyText ? (code, block) => {
                          void copy(code, `${id}-${block}`);
                        } : undefined} copied={copied} id={id} />}
                    </View>
                  </View>;
                }} />
              {busy && <View style={[styles.row, styles.working]} accessibilityLiveRegion="polite">
                <ActivityIndicator size="small" color={COLORS.accent} />
                <Text style={styles.subtitle}>Omi is working…</Text>
              </View>}
              <View style={styles.composer}>
                {choosingMode && <View style={styles.modeMenu}>
                  {modes.map(option => <Pressable key={option} accessibilityRole="button"
                    accessibilityState={{ selected: mode === option }} onPress={() => { setMode(option); setChoosingMode(false); }}
                    style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}>
                    <View style={styles.fill}>
                      <Text style={styles.text}>{option}</Text>
                      <Text style={styles.subtitle}>{modeDetails[option]}</Text>
                    </View>
                    {mode === option && <Text style={styles.assistant}>✓</Text>}
                  </Pressable>)}
                  {!modes.includes('Code') && <Text style={styles.modeHint}>Enable workspace editing on the Omi host to use Code.</Text>}
                </View>}
                <TextInput style={styles.composerInput} multiline value={draft} maxLength={5000} editable={!busy}
                  onChangeText={setDraft} accessibilityLabel="Message Omi" placeholder="Message Omi" placeholderTextColor={COLORS.secondary} />
                <View style={styles.composerBar}>
                  <Button label={`${mode} ⌄`} accessibilityLabel={`Chat mode, ${mode}`} disabled={busy}
                    onPress={() => setChoosingMode(open => !open)} />
                  <View style={styles.fill}>
                    <Text style={styles.model} numberOfLines={1}>{connection.model}</Text>
                    {!!connection.workspace && mode !== 'Ask' && <Text style={styles.model} numberOfLines={1}>{connection.workspace}</Text>}
                  </View>
                  <Button label={busy ? "Stop" : "Send"} symbol={busy ? "■" : "↑"} accessibilityLabel={busy ? "Stop response" : "Send"} primary disabled={!busy && !draft.trim()} onPress={busy ? () => activeRequest.current?.abort() : submit} />
                </View>
              </View>
            </>}
            {screen === 'remote' && <ScrollView contentContainerStyle={styles.remote} keyboardShouldPersistTaps="handled">
              <Text style={styles.heading}>Computer screen</Text>
              <Text style={styles.subtitle}>Type sends printable English characters to the focused Mac field. Avoid passwords and private codes.</Text>
              <Text style={styles.subtitle}>Choose a cursor action, then touch the screen preview.</Text>
              <View style={styles.row}>
                {([['click', 'Click'], ['move', 'Move'], ['doubleClick', 'Double-click'], ['rightClick', 'Right-click'], ['drag', 'Drag']] as const).map(([kind, label]) =>
                  <Button key={kind} label={label} selected={cursor === kind} onPress={() => setCursor(kind)} />)}
              </View>
              {frame && frameSize ? <View style={[styles.preview, { aspectRatio: frameSize.width / frameSize.height }]}
                accessibilityLabel="Live computer screen"
                onStartShouldSetResponder={() => !remoteBusy}
                onResponderTerminate={() => { dragStart.current = null; }}
                onResponderGrant={event => {
                  const { locationX, locationY } = event.nativeEvent;
                  dragStart.current = { x: locationX, y: locationY };
                }}
                onResponderRelease={event => {
                  const { locationX, locationY } = event.nativeEvent;
                  const end = { x: locationX, y: locationY };
                  const start = dragStart.current;
                  dragStart.current = null;
                  const { width, height } = previewSize.current;
                  if (!start || !width || !height) return;
                  const normalize = (p: Point) => ({ x: Math.max(0, Math.min(1, p.x / width)), y: Math.max(0, Math.min(1, p.y / height)) });
                  const from = normalize(start);
                  void control(cursor, { ...normalize(end), ...(cursor === 'drag' && { fromX: from.x, fromY: from.y }) });
                }}
                onLayout={event => { previewSize.current = event.nativeEvent.layout; }}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: frame }} resizeMode="stretch" style={StyleSheet.absoluteFill} />
                </View>
              </View> : <ActivityIndicator color={COLORS.accent} />}
              <View style={styles.row}>
                <Button label="Scroll up" onPress={() => { void control('scroll', { steps: 4 }); }} />
                <Button label="Scroll down" onPress={() => { void control('scroll', { steps: -4 }); }} />
                <Button label="Find" onPress={() => { void control('key', { key: 'find' }); }} />
                <Button label="Enter" onPress={() => { void control('key', { key: 'enter' }); }} />
              </View>
              <View style={styles.row}>
                <TextInput style={[styles.field, styles.grow]} value={typing} maxLength={300} onChangeText={setTyping}
                  accessibilityLabel="Type on computer" placeholder="Type on computer" placeholderTextColor={COLORS.secondary} />
                <Button label="Type" disabled={!frame||remoteBusy || !typing} onPress={() => { void control('type', { text: typing }); }} />
              </View>
            </ScrollView>}
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

function Avatar() {
  const styles=useStyles();
  return <View style={styles.avatar}><Image source={mascot} style={styles.avatarImage} /></View>;
}

function CopyAction({ label, copied, onPress }: { label: string; copied: boolean; onPress: () => void }) {
  const styles=useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.copy, pressed && styles.pressed]}>
    <Text style={styles.subtitle} accessibilityLiveRegion="polite">{copied ? 'Copied ✓' : label}</Text>
  </Pressable>;
}

function MessageBody({ text, copyCode, copied, id }: {
  text: string; copyCode?: (text: string, index: number) => void; copied: string | null; id: string;
}) {
  const styles=useStyles();
  const blocks = text.split(/^[ \t]{0,3}```[^\r\n]*\r?\n([\s\S]*?)(?:^[ \t]{0,3}```[ \t]*(?:\r?\n|$)|(?![\s\S]))/m);
  return <View style={styles.blocks}>{blocks.map((block, index) => {
    if (index % 2 === 0) {
      const prose = block.replace(/^\r?\n|\r?\n$/g, '');
      return prose ? <Text key={index} selectable style={styles.message}>
        {prose.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <Text key={i} style={styles.strong}>{part.slice(2, -2)}</Text>;
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return <Text key={i} style={styles.codeText}>{part.slice(1, -1)}</Text>;
          }
          return part;
        })}
      </Text> : null;
    }
    const code = block.replace(/\r?\n$/, '');
    return <View key={index} style={styles.code}>
      {copyCode && <CopyAction label="Copy code" copied={copied === `${id}-${index}`} onPress={() => copyCode(code, index)} />}
      <Text selectable style={styles.codeText}>{code}</Text>
    </View>;
  })}</View>;
}

function Tab({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  const styles=useStyles();
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected, disabled }} disabled={disabled}
    onPress={onPress} style={[styles.tab, selected && styles.tabSelected]}>
    <Text style={selected ? styles.tabActive : styles.subtitle}>{label}</Text>
  </Pressable>;
}

function Button({ label, accessibilityLabel, symbol, onPress, selected = false, primary = false, disabled = false }: {
  label: string; accessibilityLabel?: string; symbol?: string; onPress: () => void;
  selected?: boolean; primary?: boolean; disabled?: boolean;
}) {
  const styles=useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, selected && styles.selected,
      symbol && styles.iconButton, (pressed || disabled) && styles.pressed]}>
    <Text style={[styles.buttonText, primary && styles.primaryText, symbol && styles.symbol]}>{symbol ?? label}</Text>
  </Pressable>;
}

function useStyles(){
  const palette=useContext(Appearance);
  return React.useMemo(()=>makeStyles(palette),[palette]);
}
const makeStyles=(COLORS:Palette)=>StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.app, paddingTop: Platform.OS === 'ios' ? 60 : StatusBar.currentHeight ?? 28 },
  main: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: {
    minHeight: 58, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 8, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line,
  },
  accountCard:{marginHorizontal:14,marginTop:8,marginBottom:10,borderRadius:18,borderWidth:1,borderColor:'#35353A',backgroundColor:COLORS.panel,padding:11,flexDirection:'row',alignItems:'center',gap:10},
  accountPhoto:{width:39,height:39,borderRadius:20,borderWidth:1,borderColor:'#645044'},
  accountName:{color:COLORS.text,fontSize:15,fontWeight:'700'},
  accountAction:{minHeight:40,paddingHorizontal:10,justifyContent:'center',borderRadius:11,backgroundColor:COLORS.hover},
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  avatar: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#39312A', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  title: { color: COLORS.text, fontSize: 23, fontWeight: '700', letterSpacing: -0.8 },
  connection: { maxWidth: '58%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20, borderWidth: 1 },
  connectionOnline: { backgroundColor: COLORS.panel, borderColor: '#34483A' },
  connectionOffline: { backgroundColor: COLORS.panel, borderColor: COLORS.line },
  connectionText: { color: COLORS.secondary, fontSize: 12, flexShrink: 1 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.muted },
  online: { backgroundColor: COLORS.mint },
  setup: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 22, paddingBottom: 58 },
  hero: { width: 78, height: 88, resizeMode: 'contain', marginBottom: 12 },
  welcomeTitle: { color: COLORS.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  welcomeCopy: { color: COLORS.secondary, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8, maxWidth: 350 },
  pair: { alignSelf: 'stretch', padding: 15, gap: 8, marginTop: 24, borderRadius: 13, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.panel },
  label: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  heading: { color: COLORS.text, fontSize: 21, fontWeight: '600' },
  chatTitle: { color: COLORS.secondary, fontSize: 15, fontWeight: '600' },
  text: { color: COLORS.text, fontSize: 15 },
  subtitle: { color: COLORS.secondary, fontSize: 13 },
  notice: { marginHorizontal: 16 },
  error: { color: '#FFC29D', backgroundColor: '#382C26', padding: 9, borderRadius: 8 },
  content: { flex: 1, padding: 16, gap: 10 },
  tabs: { flexDirection: 'row', gap: 4, marginHorizontal: 14, padding: 4, backgroundColor:COLORS.panel, borderRadius:16, borderWidth:1, borderColor:'#33343b' },
  tab: {flex:1,minHeight:36,justifyContent:'center',alignItems:'center',paddingHorizontal:8,borderRadius:11},
  tabSelected: {backgroundColor:COLORS.warm},
  tabActive: { color: COLORS.text, fontWeight: '600', fontSize: 13 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46 },
  chatTop: { paddingHorizontal: 16, paddingTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  button: {
    minHeight: 44, borderWidth: 1, borderColor: '#3B3B3B', borderRadius: 8, backgroundColor: COLORS.elevated,
    paddingVertical: 8, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  primary: { backgroundColor: '#E9E9E9', borderColor: '#E9E9E9', marginTop: 2 },
  primaryText: { color: COLORS.onAccent },
  iconButton: { width: 46, paddingHorizontal: 0 },
  symbol: { fontSize: 23, lineHeight: 25 },
  selected: { backgroundColor: COLORS.warm, borderColor: '#836243' },
  pressed: { opacity: 0.6 },
  field: { color: COLORS.text, backgroundColor: COLORS.sidebar, borderWidth: 1, borderColor: '#3B3B3B', borderRadius: 8, padding: 11, minHeight: 46, fontSize: 15 },
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 100, maxHeight: 126 },
  historyList: { gap: 7, paddingVertical: 6 },
  chatItem: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, minHeight: 72 },
  chatItemCopy: { flex: 1, minWidth: 0, gap: 5 },
  chatItemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chatItemTitle: { flex: 1, minWidth: 0, color: COLORS.text, fontSize: 15, fontWeight: '600' },
  chatPreview: { color: COLORS.secondary, fontSize: 12, lineHeight: 17 },
  archivedBadge: { overflow: 'hidden', color: '#D9B890', backgroundColor: '#3A3027', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 10, fontWeight: '600' },
  chatChevron: { color: COLORS.muted, fontSize: 24, lineHeight: 26 },
  messages: { flex: 1, minHeight: 0 },
  messageList: { paddingHorizontal: 16, paddingVertical: 12, gap: 14 },
  emptyChat: { flexGrow: 1, justifyContent: 'center' },
  welcome: { alignItems: 'center', paddingHorizontal: 18, paddingVertical: 18, gap: 5 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, maxWidth: '96%' },
  ownMessage: { alignSelf: 'flex-end' },
  bubble: { flexShrink: 1, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line, borderRadius: 10, padding: 11, gap: 6 },
  userBubble: { backgroundColor: COLORS.warm, borderColor: '#514437' },
  messageHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  assistant: { color: '#D8B28E', fontSize: 13, fontWeight: '700' },
  copy: { paddingHorizontal: 6, minHeight: 36, justifyContent: 'center', alignSelf: 'flex-end' },
  blocks: { gap: 8 },
  message: { color: '#E4E4E4', fontSize: 15, lineHeight: 22, flexShrink: 1 },
  strong: { fontWeight: '700' },
  code: { backgroundColor: COLORS.sidebar, borderRadius: 7, padding: 8, borderWidth: 1, borderColor: COLORS.line },
  codeText: { color: '#F1C69D', fontSize: 13, lineHeight: 20, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  working: { marginHorizontal: 16 },
  composer: { flexShrink: 0, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 18, backgroundColor: COLORS.panel, padding: 12, marginHorizontal: 12, marginBottom: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  composerInput: { minHeight: 50, maxHeight: 132, color: COLORS.text, fontSize: 16, lineHeight: 22, paddingVertical: 8, textAlignVertical: 'top' },
  composerBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  model: { color: COLORS.secondary, fontSize: 13 },
  modeMenu: { backgroundColor: COLORS.sidebar, borderRadius: 8, marginBottom: 5, padding: 5 },
  menuItem: { minHeight: 49, padding: 8, flexDirection: 'row', alignItems: 'center' },
  modeHint: { color: COLORS.secondary, fontSize: 13, padding: 8 },
  remote: { padding: 16 },
  preview: { backgroundColor: COLORS.sidebar, width: '100%', marginVertical: 8, overflow: 'hidden', borderRadius: 9 },
});
