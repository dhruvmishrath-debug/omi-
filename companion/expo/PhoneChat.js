import {bases,palettes,accents,customize} from '../themes';
import {useColorScheme} from 'react-native';
import { GoogleAccount } from '../GoogleAccount';
import { GoogleSync } from '../GoogleSync';
import {
  Menu,
  Plus,
  Mic,
  ArrowUp,
  House,
  History,
  Folder,
  Settings,
  ClipboardList,
  Pencil,
  BookOpen,
  Image as Photo,
  ChevronDown,
  Square,
  Copy,
  SquarePen,
  MessageCircle,
  Trash2,
} from 'lucide-react-native';
import {
  Keyboard,
  StatusBar,
  useWindowDimensions,
  BackHandler,
} from 'react-native';
import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setStringAsync } from 'expo-clipboard';

const defaults = {
  provider: 'gemini',
  geminiModel: '',
  groqModel: '',
};
const makeChat = () => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  title: 'New chat',
  turns: [],
});
const Appearance = React.createContext(null);
const chatFile = new File(Paths.document, 'omi-phone-chats.json');

async function jsonRequest(url, options, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 45000);
  let response, body;
  try {
    response = await fetch(url, { ...options, signal: controller.signal });
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw new Error('Stopped by you.');
    if (controller.signal.aborted)
      throw new Error('Connection timed out. Please try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
  if (!response.ok)
    throw new Error(
      body.error?.message || `Request failed (${response.status}).`,
    );
  return body;
}
async function gemini(key, model, turns, signal) {
  const contents = turns.map(turn => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: [
      { text: turn.text || 'Describe this image.' },
      ...turn.images.map(image => ({
        inlineData: { mimeType: image.mime, data: image.base64 },
      })),
    ],
  }));
  const body = await jsonRequest(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents }),
    },
    signal,
  );
  return (
    body.candidates?.[0]?.content?.parts
      ?.filter(part => !part.thought)
      .map(part => part.text || '')
      .join('') || ''
  );
}
async function groq(key, model, turns, signal) {
  const messages = turns.map(turn => ({
    role: turn.role,
    content: turn.images.length
      ? [
          { type: 'text', text: turn.text || 'Describe this image.' },
          ...turn.images.map(image => ({
            type: 'image_url',
            image_url: { url: `data:${image.mime};base64,${image.base64}` },
          })),
        ]
      : turn.text,
  }));
  const body = await jsonRequest(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ model, messages }),
    },
    signal,
  );
  return body.choices?.[0]?.message?.content || '';
}
function Action({ children, onPress, selected, disabled }) {
  const {colors,s}=useContext(Appearance);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[s.action, selected && s.selected, disabled && { opacity: 0.45 }]}
    >
      <Text style={[s.actionText, selected && { color: colors.accent }]}>
        {children}
      </Text>
    </Pressable>
  );
}
export default function PhoneChat({ children }) {
  const account = useContext(GoogleAccount);
  const [page, setPage] = useState('chat');
  const [syncStatus, setSyncStatus] = useState('');
  const [mac, setMac] = useState(false),
    [keyboard, setKeyboard] = useState(false),
    [mode, setMode] = useState('Ask');
  const { width, height } = useWindowDimensions();
  const fullHeight = useRef(height);
  if (!keyboard) fullHeight.current = height;
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const input = useRef(null);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => {
      setKeyboardHeight(event.endCoordinates.height);
      setKeyboard(true);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () =>
      setKeyboard(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mac) {
        setMac(false);
        return true;
      }
      if (page !== 'chat') {
        setPage('chat');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [page, mac]);

  const [settings, setSettings] = useState(defaults),
    [keys, setKeys] = useState({ gemini: '', groq: '' });
  const system=useColorScheme();
  const [appearance,setAppearance]=useState('dark');
  useEffect(()=>{AsyncStorage.getItem('omi.phone.appearance').then(value=>{if(value)setAppearance(value);}).catch(()=>{});},[]);
  const [base,tint]=appearance.split('/');
  const resolved=base==='system'?(system==='light'?'light':'dark'):bases.includes(base)?base:'dark';
  const colors=React.useMemo(()=>{
    const palette=Object.prototype.hasOwnProperty.call(accents,tint)?customize(resolved,tint):palettes[resolved];
    return {...palette,bg:palette.app};
  },[resolved,tint]);
  const s=React.useMemo(()=>makeStyles(colors),[colors]);
  const chooseAppearance=value=>{
    setAppearance(value);
    AsyncStorage.setItem('omi.phone.appearance',value).catch(()=>setError('Could not save appearance.'));
  };
  const historyReadable = useRef(false);
  const [chats, setChats] = useState([]),
    [active, setActive] = useState(null),
    [ready, setReady] = useState(false);
  const [draft, setDraft] = useState(''),
    [images, setImages] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [recording, setRecording] = useState(false),
    [transcribing, setTranscribing] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const list = useRef(null),
    pending = useRef(null);
  const chat = chats.find(item => item.id === active);
  const turns = chat?.turns || [];
  useEffect(() => {
    (async () => {
      try {
        const [raw, saved, geminiKey, groqKey] = await Promise.all([
          chatFile.exists ? chatFile.text() : Promise.resolve(null),
          AsyncStorage.getItem('omi.phone.settings'),
          SecureStore.getItemAsync('omi.phone.gemini'),
          SecureStore.getItemAsync('omi.phone.groq'),
        ]);
        const items = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(items) || !items.every(item=>item && Array.isArray(item.turns))) throw new Error('Unreadable chats');
        historyReadable.current = true;
        setChats(items);
        setActive(items[0]?.id || null);
        setSettings({ ...defaults, ...(saved ? JSON.parse(saved) : {}) });
        setKeys({ gemini: geminiKey || '', groq: groqKey || '' });
      } catch {
        setError('Could not restore saved phone chats.');
      } finally {
        setReady(true);
      }
    })();
  }, []);
  useEffect(() => {
    if (ready && historyReadable.current && chats.length) {
      try {
        chatFile.write(JSON.stringify(chats));
      } catch {
        setError('Could not save phone chats.');
      }
    }
  }, [chats, ready]);
  useEffect(() => {
    const id = account?.profile?.id;
    if (!id || !ready || !historyReadable.current || busy) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const owner = await AsyncStorage.getItem('omi.phone.syncOwner');
        if (owner && owner !== id) {
          if (!cancelled)
            setSyncStatus('Local chats belong to another Google account.');
          return;
        }
        if (!owner) await AsyncStorage.setItem('omi.phone.syncOwner', id);
        let device = await AsyncStorage.getItem('omi.phone.syncDevice');
        if (!device) {
          device =
            Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
          await AsyncStorage.setItem('omi.phone.syncDevice', device);
        }
        if (cancelled) return;
        const conversations = Object.fromEntries(
          chats
            .filter(c => c.turns.length)
            .map(c => [
              'Phone · ' + c.title + ' [' + c.id.slice(-6) + ']',
              c.turns.map((t, i) => ({
                role: t.role,
                text:
                  t.text +
                  (t.images?.length ? '\n[Photo attachment on phone]' : ''),
                timestamp: t.timestamp || Number(c.id.split('-')[0]) + i,
              })),
            ]),
        );
        await new GoogleSync(id).publishPhone(device, {
          tasks: Object.keys(conversations),
          conversations,
          archivedTasks: [],
        });
        if (!cancelled) setSyncStatus('Phone chat sync connected');
      } catch (e) {
        if (!cancelled) setSyncStatus(e.message || 'Chat sync unavailable');
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [account?.profile?.id, ready, chats, busy]);
  async function saveSettings() {
    try {
      await Promise.all([
        AsyncStorage.setItem('omi.phone.settings', JSON.stringify(settings)),
        ...Object.entries(keys).map(([provider, key]) =>
          key.trim()
            ? SecureStore.setItemAsync(`omi.phone.${provider}`, key.trim())
            : SecureStore.deleteItemAsync(`omi.phone.${provider}`),
        ),
      ]);
      setPage('chat');
      setError('');
    } catch {
      setError('Could not save connections.');
    }
  }
  async function chooseImage(camera) {
    try {
      if (
        camera &&
        !(await ImagePicker.requestCameraPermissionsAsync()).granted
      )
        throw new Error('Camera permission is required.');
      const options = {
        mediaTypes: ['images'],
        base64: true,
        quality: 0.6,
        allowsMultipleSelection: !camera,
        selectionLimit: 3 - images.length,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) {
        const picked = result.assets
          .filter(asset => asset.base64)
          .map(asset => ({
            uri: asset.uri,
            mime: 'image/jpeg',
            base64: asset.base64,
          }));
        if (picked.some(image => image.base64.length > 4000000))
          throw new Error('Choose a smaller image.');
        setImages(current => [...current, ...picked].slice(0, 3));
      }
    } catch (e) {
      setError(e.message);
    }
  }
  async function voice() {
    try {
      if (recording) {
        setRecording(false);
        setTranscribing(true);
        await recorder.stop();
        if (!recorder.uri) throw new Error('No recording captured.');
        const key = settings.provider === 'gemini' ? keys.gemini.trim() : '';
        let transcript;
        if (key && !settings.geminiModel?.trim()) throw new Error('Enter a Gemini model ID in Settings.');
        if (key) {
          const data = await new File(recorder.uri).base64();
          const body = await jsonRequest(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              settings.geminiModel,
            )}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': key,
              },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: 'Transcribe the speech verbatim in its original language. Return only the transcript.',
                      },
                      { inlineData: { mimeType: 'audio/mp4', data } },
                    ],
                  },
                ],
              }),
            },
          );
          transcript = body.candidates?.[0]?.content?.parts
            ?.filter(p => !p.thought)
            .map(p => p.text || '')
            .join('');
        } else if (keys.groq.trim()) {
          const form = new FormData();
          form.append('model', 'whisper-large-v3-turbo');
          form.append('file', {
            uri: recorder.uri,
            name: 'recording.m4a',
            type: 'audio/mp4',
          });
          transcript = (
            await jsonRequest(
              'https://api.groq.com/openai/v1/audio/transcriptions',
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${keys.groq.trim()}` },
                body: form,
              },
            )
          ).text;
        } else
          throw new Error(
            'Add a Gemini or Groq API key in Settings for voice transcription.',
          );
        if (!transcript) throw new Error('Could not transcribe the recording.');
        setDraft(current => (current ? current + ' ' : '') + transcript);
      } else {
        if (!keys[settings.provider].trim())
          throw new Error('Add a connection in Settings to use voice.');
        if (!(await requestRecordingPermissionsAsync()).granted)
          throw new Error('Microphone permission is required.');
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
      }
    } catch (e) {
      setRecording(false);
      setError(e.message);
    } finally {
      setTranscribing(false);
    }
  }
  function newChat() {
    setActive(null);
    setDraft('');
    setImages([]);
    setPage('chat');
    setError('');
  }
  async function send() {
    if (!historyReadable.current) return setError('Chat storage unavailable. Reopen Omi before sending.');
    if (pending.current || (!draft.trim() && !images.length)) return;
    const provider = settings.provider,
      key = keys[provider].trim();
    if (!key || !settings[provider+'Model']?.trim()) {
      setError('Enter an API key and a model ID available to your account. Provider charges may apply.');
      setPage('settings');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    const current = chat || makeChat();
    const prompt = {
      role: 'user',
      text: draft.trim() || 'Describe this image.',
      timestamp: Date.now(),
      images,
    };
    const next = [...current.turns, prompt];
    const updated = {
      ...current,
      title: current.turns.length ? current.title : prompt.text.slice(0, 60),
      turns: next,
    };
    setChats(items => [
      updated,
      ...items.filter(item => item.id !== updated.id),
    ]);
    setActive(current.id);
    setDraft('');
    setImages([]);
    try {
      const context = next.map((turn, i) =>
        i === next.length - 1 && mode !== 'Ask'
          ? {
              ...turn,
              text:
                'Give a practical step-by-step plan for this request. ' +
                turn.text,
            }
          : turn,
      );
      const result = await (provider === 'gemini'
        ? gemini(key, settings.geminiModel, context, controller.signal)
        : groq(key, settings.groqModel, context, controller.signal));
      if (controller.signal.aborted) throw new Error('Stopped by you.');
      if (!result.trim())
        throw new Error('The model returned an empty response.');
      setChats(items =>
        items.map(item =>
          item.id === current.id
            ? {
                ...item,
                turns: [
                  ...next,
                  {
                    role: 'assistant',
                    text: result,
                    timestamp: Date.now(),
                    images: [],
                  },
                ],
              }
            : item,
        ),
      );
    } catch (e) {
      setError(e.message);
      setChats(items =>
        items.map(item =>
          item.id === current.id ? { ...item, turns: current.turns } : item,
        ),
      );
      setDraft(prompt.text);
      setImages(prompt.images);
    } finally {
      setBusy(false);
      pending.current = null;
    }
  }
  const locked = busy || recording || transcribing || !ready;
  const home = !turns.length && !keyboard && !images.length && !draft;
  const wallpaper = home && page === 'chat' && !mac;
  const choices = [
    ['Plan a task', ClipboardList, '#BB88FA', 'Help me plan '],
    ['Write', Pencil, '#FF982E', 'Help me write '],
    ['Learn something', BookOpen, '#55C6A7', 'Explain '],
    ['Add photo', Photo, '#64B9FA', ''],
  ];
  const tabs = [
    ['chat', 'Home', House],
    ['history', 'History', History],
    ['library', 'Library', Folder],
    ['settings', 'Settings', Settings],
  ];
  function openChat(id) {
    newChat();
    setActive(id);
  }
  function removeChat(id) {
    Alert.alert('Delete chat?', 'This also removes its photos from Library.', [
      { text: 'Cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const remaining = chats.filter(c => c.id !== id);
          if (!remaining.length) chatFile.write('[]');
          setChats(remaining);
          if (active === id) setActive(null);
        },
      },
    ]);
  }
  const library =
    page === 'library'
      ? chats.flatMap(c =>
          c.turns.flatMap(t => t.images.map(photo => ({ photo, id: c.id }))),
        )
      : [];
  const composer = (
    <View style={s.composer}>
      {!!images.length && (
        <ScrollView horizontal>
          {images.map((image, i) => (
            <Pressable
              key={i}
              accessibilityLabel="Remove photo"
              onPress={() =>
                setImages(items => items.filter((_, j) => i !== j))
              }
            >
              <Image source={{ uri: image.uri }} style={s.thumbnail} />
              <Text style={s.remove}>×</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <TextInput
        ref={input}
        multiline
        value={draft}
        onChangeText={setDraft}
        placeholder={
          mode === 'Plan' ? 'What would you like to plan?' : 'Ask Omi anything…'
        }
        placeholderTextColor={colors.muted}
        selectionColor={colors.accent}
        style={[s.input, home && { minHeight: 72 }]}
        editable={!locked}
      />
      <View style={s.row}>
        <Pressable
          accessibilityLabel="Attach photo"
          disabled={locked || images.length >= 3}
          style={[s.round, { borderWidth: 1, borderColor: '#49494e' }]}
          onPress={() =>
            Alert.alert('Add photo', 'Choose up to three photos.', [
              { text: 'Camera', onPress: () => chooseImage(true) },
              { text: 'Gallery', onPress: () => chooseImage(false) },
              { text: 'Cancel', style: 'cancel' },
            ])
          }
        >
          <Plus color="white" />
        </Pressable>
        <Pressable
          disabled={locked}
          style={s.pill}
          onPress={() =>
            Alert.alert(
              'Chat mode',
              'Choose how Omi answers.',
              ['Ask', 'Plan'].map(text => ({
                text,
                onPress: () => setMode(text),
              })),
              { cancelable: true },
            )
          }
        >
          {React.createElement(
            mode === 'Plan' ? ClipboardList : MessageCircle,
            { color: colors.accent, size: 17 },
          )}
          <Text style={s.label}>{mode}</Text>
          <ChevronDown size={14} color={colors.muted} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          style={s.round}
          accessibilityLabel={recording ? 'Stop recording' : 'Dictate'}
          disabled={busy || transcribing}
          onPress={voice}
        >
          {recording ? (
            <Square fill="#ff705b" color="#ff705b" />
          ) : transcribing ? (
            <ActivityIndicator />
          ) : (
            <Mic color="white" />
          )}
        </Pressable>
        <Pressable
          accessibilityLabel={busy ? 'Stop response' : 'Send'}
          style={[
            s.round,
            {
              backgroundColor: colors.accent,
              opacity: busy || draft.trim() || images.length ? 1 : 0.78,
            },
          ]}
          disabled={!busy && (locked || (!draft.trim() && !images.length))}
          onPress={busy ? () => pending.current?.abort() : send}
        >
          {busy ? (
            <Square size={19} fill={colors.onAccent} color={colors.onAccent} />
          ) : (
            <ArrowUp color={colors.onAccent} strokeWidth={2.6} />
          )}
        </Pressable>
      </View>
    </View>
  );
  return (<Appearance.Provider value={{colors,s}}>
    <View
      style={[
        s.root,
        keyboard &&
          Platform.OS === 'android' && {
            paddingBottom: Math.max(
              0,
              keyboardHeight - (fullHeight.current - height),
            ),
          },
      ]}
    >
      {wallpaper && (
        <View pointerEvents="none" style={s.wallpaper}>
          <Image
            source={require('./phone-wallpaper.png')}
            resizeMode="cover"
            style={{ width: '100%', height: '100%' }}
          />
          <View
            style={[s.wallpaper, { backgroundColor: 'rgba(9,10,16,0.20)' }]}
          />
        </View>
      )}
      <StatusBar barStyle={['light','white'].includes(resolved)&&!wallpaper?'dark-content':'light-content'} />
      <View style={[s.row, { paddingHorizontal: 10, paddingVertical: 6 }]}>
        <Pressable
          disabled={locked}
          accessibilityLabel="Chat history"
          style={s.round}
          onPress={() => {
            setMac(false);
            setPage('history');
          }}
        >
          <Menu color="#ddd" />
        </Pressable>
        <Image
          source={require('../../assets/omi-mascot.png')}
          style={{ width: 27, height: 38, resizeMode: 'contain' }}
        />
        <Text
          style={{
            color: 'white',
            fontSize: 26,
            fontWeight: '900',
            letterSpacing: -1,
          }}
        >
          omi
        </Text>
        <View style={{ flex: 1 }} />
        <View
          style={[
            s.row,
            {
              backgroundColor: colors.panel,
              borderRadius: 22,
              padding: 3,
              gap: 0,
            },
          ]}
        >
          {['Phone', 'Mac'].map((name, i) => (
            <Pressable
              key={name}
              disabled={locked}
              onPress={() => {
                Keyboard.dismiss();
                setMac(!!i);
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 20,
                backgroundColor: mac === !!i ? colors.warm : 'transparent',
              }}
            >
              <Text
                style={{
                  color: mac === !!i ? colors.accent : '#bbb',
                  fontWeight: '600',
                  fontSize: 13,
                }}
              >
                {name}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          disabled={locked}
          accessibilityLabel={
            chat && !mac && page === 'chat' ? 'New chat' : 'Settings'
          }
          style={s.round}
          onPress={() => {
            if (chat && !mac && page === 'chat') return newChat();
            setMac(false);
            setPage('settings');
          }}
        >
          {chat && !mac && page === 'chat' ? (
            <SquarePen color={colors.accent} />
          ) : (
            <View
              style={{
                borderRadius: 20,
                overflow: 'hidden',
                width: 37,
                height: 37,
                borderWidth: 1,
                borderColor: colors.accent,
              }}
            >
              <Image
                source={
                  account?.profile?.photo
                    ? { uri: account.profile.photo }
                    : require('../../assets/khushi.png')
                }
                style={{
                  width: 37,
                  height: account?.profile?.photo ? 37 : 72,
                  resizeMode: 'cover',
                }}
              />
            </View>
          )}
        </Pressable>
      </View>
      <View style={{ flex: 1, display: mac ? 'flex' : 'none' }}>
        {React.cloneElement(children,{palette:colors,visible:mac})}
      </View>
      <KeyboardAvoidingView
        style={[
          s.root,
          wallpaper && { backgroundColor: 'transparent' },
          mac && { display: 'none' },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={64}
      >
        {!!error && (
          <Pressable onPress={() => setError('')} style={s.banner}>
            <Text style={{ color: '#FFBEA0' }}>{error} ×</Text>
          </Pressable>
        )}
        {page === 'settings' ? (
          <ScrollView
            contentContainerStyle={s.settings}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={s.heading}>Account &amp; connections</Text>
            <View style={[s.card, s.row]}>
              {!!account?.profile?.photo && (
                <Image
                  source={{ uri: account.profile.photo }}
                  style={{ width: 40, height: 40, borderRadius: 20 }}
                />
              )}
              <View style={{ flex: 1 }}>
                <Text style={s.label}>
                  {account?.profile?.name || 'Google account'}
                </Text>
                <Text style={s.muted}>
                  {account?.profile?.email || 'Sign in to sync with your Mac'}
                </Text>
                <Text style={s.muted}>{account?.error || syncStatus}</Text>
              </View>
              <Action disabled={account?.busy} onPress={account?.toggle}>
                {account?.label || 'Sign in'}
              </Action>
            </View>
            <Text style={s.label}>Appearance</Text>
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
              {['system',...bases].map(item=><Action key={item} selected={base===item} onPress={()=>chooseAppearance(item)}>{item==='olive'?'Olive green':item[0].toUpperCase()+item.slice(1)}</Action>)}
            </View>
            <Text style={s.label}>Accent · {tint||'Default'}</Text>
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
              {Object.keys(accents).map(key=><Pressable key={key} accessibilityRole="radio" accessibilityLabel={key} accessibilityState={{checked:key===tint}} onPress={()=>chooseAppearance(base+'/'+key)}
                style={{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:customize(resolved,key).accent}}>
                <Text style={{color:customize(resolved,key).onAccent}}>{key===tint?'✓':''}</Text>
              </Pressable>)}
            </View>
            <Text style={s.muted}>
              Your keys are stored securely on this device. Choose the provider
              for Phone chats.
            </Text>
            <View style={s.row}>
              <Action
                selected={settings.provider === 'gemini'}
                onPress={() => setSettings({ ...settings, provider: 'gemini' })}
              >
                Gemini
              </Action>
              <Action
                selected={settings.provider === 'groq'}
                onPress={() => setSettings({ ...settings, provider: 'groq' })}
              >
                Groq
              </Action>
            </View>
            <Text style={s.muted}>Use a model ID from your provider. Free quotas vary. Chat, images and voice may incur charges.</Text>
            {['gemini', 'groq'].map(provider => (
              <View key={provider} style={s.card}>
                <Text style={s.label}>
                  {provider === 'gemini' ? 'Gemini' : 'Groq'} API key
                </Text>
                <TextInput
                  style={s.field}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={keys[provider]}
                  onChangeText={value =>
                    setKeys({ ...keys, [provider]: value })
                  }
                  placeholder="Paste API key"
                  placeholderTextColor={colors.muted}
                />
                <Text style={s.label}>Model ID</Text>
                <TextInput
                  style={s.field}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={settings[`${provider}Model`]}
                  onChangeText={value =>
                    setSettings({ ...settings, [`${provider}Model`]: value })
                  }
                />
              </View>
            ))}
            <Action selected onPress={saveSettings}>
              Save connections
            </Action>
            <Text style={s.muted}>
              Mac mode shows your shared desktop history and remote pairing.
              Phone conversations sync through Google Drive when signed in.
            </Text>
            <Action onPress={() => setMac(true)}>
              Google login &amp; Mac pairing
            </Action>
          </ScrollView>
        ) : page !== 'chat' ? (
          <ScrollView contentContainerStyle={s.settings}>
            <Text style={s.heading}>
              {page === 'history' ? 'History' : 'Library'}
            </Text>
            {page === 'history' ? (
              <>
                <Action selected onPress={newChat}>
                  ＋ New chat
                </Action>
                {!chats.length && (
                  <Text style={s.muted}>
                    Your conversations will appear here.
                  </Text>
                )}
                {chats.map(c => (
                  <View style={[s.card, s.row]} key={c.id}>
                    <Pressable
                      style={{ flex: 1 }}
                      onPress={() => openChat(c.id)}
                    >
                      <Text numberOfLines={2} style={s.label}>
                        {c.title}
                      </Text>
                      <Text style={s.muted}>{c.turns.length} messages</Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel="Delete chat"
                      style={s.round}
                      onPress={() => removeChat(c.id)}
                    >
                      <Trash2 color={colors.muted} size={19} />
                    </Pressable>
                  </View>
                ))}
              </>
            ) : (
              <>
                <Text style={s.muted}>
                  {library.length
                    ? 'Tap a photo to reopen its conversation.'
                    : 'Photos you send in Phone chats will appear here.'}
                </Text>
                <View style={[s.row, { flexWrap: 'wrap' }]}>
                  {library.map(({ photo, id }, i) => (
                    <Pressable key={i} onPress={() => openChat(id)}>
                      <Image
                        source={{
                          uri: 'data:' + photo.mime + ';base64,' + photo.base64,
                        }}
                        style={{
                          width: (width - 54) / 3,
                          aspectRatio: 1,
                          borderRadius: 14,
                        }}
                      />
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        ) : (
          <>
            {!turns.length ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                style={{ flex: 1, minHeight: 0 }}
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: 'flex-end',
                  paddingBottom: home ? 22 : 0,
                }}
              >
                <Text
                  style={[
                    s.heading,
                    {
                      display: home ? 'flex' : 'none',
                      textAlign: 'center',
                      marginTop: 16,
                      marginBottom: 8,
                      fontSize: Math.min(26, width * 0.062),
                      textShadowColor: '#101015',
                      textShadowRadius: 5,
                      textShadowOffset: { width: 0, height: 2 },
                    },
                  ]}
                >
                  What are we working on?
                </Text>
                <View
                  style={[
                    s.row,
                    {
                      display: home ? 'flex' : 'none',
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                      paddingHorizontal: 10,
                      marginTop: 10,
                    },
                  ]}
                >
                  {choices.map(([title, Icon, color, prefix]) => (
                    <Pressable
                      key={title}
                      style={[
                        s.pill,
                        {
                          width: '44%',
                          borderWidth: 1,
                          borderColor: colors.line,
                          backgroundColor: 'rgba(19,20,27,0.80)',
                          minHeight: 46,
                        },
                      ]}
                      onPress={() => {
                        if (!prefix) return chooseImage(false);
                        setMode(title === 'Plan a task' ? 'Plan' : 'Ask');
                        setDraft(prefix);
                        requestAnimationFrame(() => input.current?.focus());
                      }}
                    >
                      <Icon color={color} size={19} />
                      <Text style={s.label}>{title}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : (
              <>
                <FlatList
                  style={{ flex: 1, minHeight: 0 }}
                  ref={list}
                  data={turns}
                  keyExtractor={(_, i) => String(i)}
                  contentContainerStyle={s.list}
                  onContentSizeChange={() =>
                    list.current?.scrollToEnd({ animated: true })
                  }
                  renderItem={({ item }) => (
                    <View style={[s.message, item.role === 'user' && s.user]}>
                      <View style={s.row}>
                        <Text
                          style={[s.label, { flex: 1, color: colors.accent }]}
                        >
                          {item.role === 'user' ? 'You' : 'Omi'}
                        </Text>
                        <Pressable
                          accessibilityLabel="Copy message"
                          hitSlop={10}
                          onPress={() => setStringAsync(item.text)}
                        >
                          <Copy size={17} color={colors.muted} />
                        </Pressable>
                      </View>
                      {item.images.map((image, i) => (
                        <Image
                          key={i}
                          source={{
                            uri:
                              'data:' + image.mime + ';base64,' + image.base64,
                          }}
                          style={s.photo}
                        />
                      ))}
                      <Text selectable style={s.body}>
                        {item.text}
                      </Text>
                    </View>
                  )}
                />
                {busy && (
                  <View style={[s.row, { paddingHorizontal: 18 }]}>
                    <ActivityIndicator color={colors.accent} />
                    <Text style={s.muted}>Omi is working…</Text>
                  </View>
                )}
              </>
            )}
            {composer}
          </>
        )}
        {!keyboard && (
          <View
            style={[
              s.row,
              {
                margin: 7,
                borderRadius: 24,
                backgroundColor: colors.panel,
                paddingVertical: 9,
              },
            ]}
          >
            {tabs.map(([key, title, Icon]) => {
              const color = page === key ? colors.accent : colors.secondary;
              return (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: page === key }}
                  disabled={locked}
                  key={key}
                  style={{ flex: 1, alignItems: 'center', gap: 5 }}
                  onPress={() => setPage(key)}
                >
                  <Icon color={color} size={22} />
                  <Text style={{ color, fontSize: 12 }}>{title}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  </Appearance.Provider>
  );
}
const makeStyles=colors=>StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  wallpaper: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  round: {
    height: 44,
    width: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
    minHeight: 40,
    borderRadius: 25,
    backgroundColor: colors.elevated,
  },
  action: { padding: 14, borderRadius: 15, backgroundColor: colors.panel },
  selected: {
    backgroundColor: colors.warm,
    borderWidth: 1,
    borderColor: colors.ring,
  },
  actionText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  list: { padding: 14, gap: 12 },
  heading: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  muted: { color: colors.secondary, fontSize: 14, lineHeight: 21 },
  message: { padding: 14, gap: 10, alignSelf: 'stretch' },
  user: {
    alignSelf: 'flex-end',
    backgroundColor: colors.panel,
    borderRadius: 20,
    maxWidth: '94%',
  },
  body: { fontSize: 16, color: colors.text, lineHeight: 25 },
  photo: { width: 220, height: 180, borderRadius: 12, resizeMode: 'contain' },
  composer: {
    margin: 13,
    padding: 10,
    borderWidth: 1,
    borderColor: '#d68a59',
    borderRadius: 24,
    backgroundColor: colors.panel,
    boxShadow: '0 0 15px rgba(255,144,72,0.13)',
  },
  input: {
    minHeight: 48,
    maxHeight: 140,
    padding: 9,
    color: colors.text,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  thumbnail: { width: 64, height: 64, borderRadius: 10, margin: 5 },
  remove: {
    position: 'absolute',
    right: 8,
    top: 4,
    color: 'white',
    backgroundColor: colors.panel,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  settings: { padding: 18, gap: 16 },
  card: {
    backgroundColor: colors.panel,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  label: { color: colors.text, fontWeight: '500', fontSize: 14 },
  field: {
    backgroundColor: colors.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    color: colors.text,
  },
  banner: { padding: 12, backgroundColor: '#38271F' },
});
