Warning: truncated output (original token count: 65073)
Total output lines: 3633

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  ActivityIndicator,
  Image,
  FlatList,
  NativeEventEmitter,
  NativeModules,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { discoverModels, generateImage, getDefaultProvider, isFreeLocalProvider, loadAutomations, loadLocalHistory, LocalHistory, Automation, loadProviders, loadWorkspaces, providerCostLabel, recentChatContext, saveAutomations, saveLocalHistory, saveWorkspaces, PROVIDERS, ProviderConfig, ProviderKind, removeProviderSecret, saveProviderSecret, saveProviders, setDefaultProvider as persistDefaultProvider, askProvider, testProvider } from './models';
import type { Attachment, AttachmentContent, ChatTurn, WorkStep } from './models';
import { interpretLocalCommand, isOmiLocalModel, OMI_LOCAL_URL } from './models';
import { COLORS } from './companion/omiTheme';
import {AvatarPicker, DesktopTheme, IconButton, Landscape, Sidebar, Starters, SurfaceButton, Toolbar, palettes, usePalette, type Mascot, type Panel, type Screen} from './companion/DesktopUI';
import {OmiIcon, type OmiIconName} from './companion/OmiIcon';
import {StudioScreen} from './companion/StudioScreen';

// macOS adds pasteboard props to TextInput; the shared RN type surface omits them.
const PasteableTextInput = TextInput as React.ComponentType<any>;

type Message = ChatTurn;
type PhoneActivity = { screen: string; title: string | null; draft: string; query: string };
type ComputerAccessMode = 'ask-every-time' | 'ask-sensitive' | 'full-access';
type BrowserTabAction = 'new' | 'next' | 'previous' | 'count';
type BrowserPreference = 'system' | 'Google Chrome' | 'Safari';
type AppAction = { app: string; control?: string; text?: string; submit?: string };
type WhatsAppSend = { recipient: string; message: string };
type WhatsAppCallKind = 'voice' | 'video';
type ComputerCommand = { target: string; url?: string; confirmation?: string; chat?: string; whatsappCall?: WhatsAppCallKind; path?: string; reveal?: boolean; search?: string; tabAction?: BrowserTabAction; useSystemBrowser?: boolean };
const BROWSER_OPTIONS: readonly BrowserPreference[] = ['system', 'Google Chrome', 'Safari'];
type MiniCommand = { stepID?: string; command?: string; output?: string; exit?: string; action: string; mascot?: Mascot; size?: number; id?: string; text?: string; target?: 'main' | 'mini'; mode?: string; approvalId?: number; chat?: string; attachments?: Attachment[]; access?: ComputerAccessMode; tool?: string };
type ComposerMenu = 'mode' | 'model' | 'add' | 'branch' | 'chat' | 'access' | null;
type ThemeMode = 'system' | 'light' | 'dark' | 'night';
type ResolvedTheme = Exclude<ThemeMode, 'system'>;
// Older screens share a style sheet. Resolve it once for each appearance.
function themedStyle(style: object, theme: ResolvedTheme) {
  const p = palettes[theme];
  const output: Record<string, unknown> = {...style};
  for (const [key, value] of Object.entries(style)) {
    if (typeof value !== 'string' || !/^#([0-9a-f]{6})$/i.test(value)) continue;
    const [r,g,b] = [1,3,5].map(i => parseInt(value.slice(i,i+2), 16));
    const chroma = Math.max(r,g,b) - Math.min(r,g,b);
    const warm = chroma > 28;
    const danger = r > g + 40 && g < b + 18;
    if (key === 'color') {
      if (r < 60 && g < 60 && b < 60) output[key] = p.onAccent;
      else if (danger) output[key] = theme === 'light' ? '#B72C23' : '#FF9C91';
      else if (warm) output[key] = g > r ? p.mint : p.accent;
      else output[key] = r >= 218 ? p.text : r >= 160 ? p.secondary : p.muted;
    } else if (key.startsWith('border') && key.endsWith('Color')) {
      output[key] = warm ? p.ring : r > 56 ? p.outline : p.line;
    } else if (key === 'backgroundColor') {
      if (warm) output[key] = r > 175 ? p.accent : p.warm;
      else output[key] = r > 120 ? p.text : r >= 57 ? p.outline : r >= 47 ? p.hover
        : r >= 38 ? p.elevated : r >= 32 ? p.panel : r >= 25 ? p.app : p.sidebar;
    }
  }
  return output;
}

const WORK_STARTERS = [
  { id: 'documents', label: 'Document', prompt: 'Create a document in the workspace about ' },
  { id: 'pdf', label: 'PDF', prompt: 'Create a PDF in the workspace for ' },
  { id: 'spreadsheets', label: 'Spreadsheet', prompt: 'Create a spreadsheet in the workspace for ' },
  { id: 'presentations', label: 'Presentation', prompt: 'Create a slide presentation in the workspace about ' },
  { id: 'web', label: 'Website', prompt: 'Build a website in the workspace for ' },
  { id: 'visuals', label: 'Interactive visual', prompt: 'Build an interactive visualization in the workspace showing ' },
];
const MODE_OPTIONS = [
  { label: 'Ask', detail: 'Ask a question or give Omi a task' },
  { label: 'Plan', detail: 'Review a workspace and propose changes' },
  { label: 'Code', detail: 'Create or edit files in your workspace' },
];
type MiniReply = { id: string; prompt: string; text: string; error?: boolean };
type MascotOutcome = { id: number; kind: 'success' | 'error' | 'cancelled' };
type DictationSession = { target: 'main' | 'mini'; trigger: 'mic' | 'fn'; phase: 'starting' | 'listening' | 'finishing'; prefix: string };

const ACCESS_OPTIONS = [
  { id: 'ask-every-time', label: 'Ask for approval', icon: '◇', detail: 'Confirm app launches and requests to models.' },
  { id: 'ask-sensitive', label: 'Approve for me', icon: '◉', detail: 'Run routine actions automatically. Confirm coding actions that can change files.' },
  { id: 'full-access', label: 'Full access', icon: '⚠', detail: 'Run supported actions without Omi prompts. macOS and model permissions still apply.' },
] as const;

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_HISTORY = { tasks: [], conversations: {}, archivedTasks: [] };

function App() {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const resolvedTheme: ResolvedTheme = themeMode === 'system' ? (systemColorScheme === 'light' ? 'light' : 'dark') : themeMode;
  styles = styleSheets[resolvedTheme];
  const p = palettes[resolvedTheme];
  const narrowWindow = windowWidth < 850;
  const [screen, setScreen] = useState<Screen>('home');
  const [panel, setPanel] = useState<Panel>('Chat');
  const [history, setHistory] = useState<LocalHistory>(EMPTY_HISTORY);
  const historyRef = useRef<LocalHistory>(EMPTY_HISTORY);
  const pendingHistoryWrite = useRef(Promise.resolve());
  const [historyReady, setHistoryReady] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [approvalPrompt, setApprovalPrompt] = useState<{ title: string; message: string; action: string; mini: boolean; id: number } | null>(null);
  const approvalResolver = useRef<((allowed: boolean) => void) | null>(null);
  const approvalId = useRef(0);
  const [phoneHistory, setPhoneHistory] = useState<LocalHistory>(EMPTY_HISTORY);
  const [phoneActivity, setPhoneActivity] = useState<PhoneActivity | null>(null);
  const { tasks, conversations, archivedTasks = EMPTY_HISTORY.archivedTasks } = useMemo(() => {
    const combined = { ...history.conversations };
    for (const [title, turns] of Object.entries(phoneHistory.conversations)) {
      combined[title] = [...(Object.hasOwn(combined, title) ? combined[title] : []), ...turns]
        .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
    }
    return { conversations: combined, archivedTasks: history.archivedTasks,
      tasks: [...new Set([...phoneHistory.tasks, ...history.tasks])] };
  }, [history, phoneHistory]);

  const requestConfirmation = (title: string, message: string, action: string, mini = false): Promise<boolean> => new Promise(resolve => {
    if (approvalResolver.current) { resolve(false); return; }
    approvalResolver.current = resolve;
    setApprovalPrompt({ title, message, action, mini, id: ++approvalId.current });
  });
  const finishConfirmation = (allowed: boolean) => {
    const resolve = approvalResolver.current;
    approvalResolver.current = null;
    setApprovalPrompt(null);
    resolve?.(allowed);
  };
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [fastMode, setFastMode] = useState<boolean | null>(null);
  const [steps, setSteps] = useState<WorkStep[]>([]);
  const [preview, setPreview] = useState('');
  const pendingReply = useRef<{ task: string; controller: AbortController; id: string; steps: WorkStep[]; started: number } | null>(null);
  const [respondingTask, setRespondingTask] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [miniMascot, setMiniMascot] = useState<Mascot>('omi');
  const [miniSize, setMiniSize] = useState(150);
  const inputRef = useRef<TextInput>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState(false);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const store = NativeModules.OmiSecureStore;
    if (!store?.phoneUpdates) return;
    let active = true;
    let lastHistory: string | null = null;
    let lastActivity: string | null = null;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const { history: saved, activity } = await store.phoneUpdates();
        if (!active) return;
        if (saved !== lastHistory) {
          setPhoneHistory(saved ? JSON.parse(saved) : EMPTY_HISTORY);
          lastHistory = saved;
        }
        if (activity !== lastActivity) {
          setPhoneActivity(activity ? JSON.parse(activity) : null);
          lastActivity = activity;
        }
      } catch {
        // Keep the last readable snapshot if a file is temporarily unavailable.
      } finally { pending = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 750);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const messages = selectedTask && Object.hasOwn(conversations, selectedTask) ? conversations[selectedTask] : EMPTY_MESSAGES;
  const [menu, setMenu] = useState<ComposerMenu>(null);
  const [desktopControlEnabled, setDesktopControlEnabled] = useState(false);
  const [desktopRuntimeReady, setDesktopRuntimeReady] = useState(false);
  const [desktopFlowReady, setDesktopFlowReady] = useState(false);
  const [desktopRuntimeBusy, setDesktopRuntimeBusy] = useState(false);
  const [desktopEngine, setDesktopEngine] = useState<'omi' | 'flow'>('omi');
  // Desktop permission is volatile: it lasts for this app session only.
  const [desktopSessionApproved, setDesktopSessionApproved] = useState(false);
  const desktopSessionApprovedRef = useRef(false);
  const desktopHandlers = useRef<{
    finish: (text: string, error?: boolean, cancelled?: boolean) => void;
    progress: (text: string) => void;
    confirm: (text: string) => Promise<boolean>;
  } | null>(null);
  const approveDesktopSession = async (description: string) => {
    if (desktopSessionApprovedRef.current) return true;
    const allowed = await requestConfirmation(
      'Allow Omi to use the desktop this session?',
      `${description}\n\nThis permission lasts until you turn Desktop control off or quit Omi. Sensitive actions still ask separately.`,
      'Allow for this session',
    );
    if (allowed) {
      desktopSessionApprovedRef.current = true;
      setDesktopSessionApproved(true);
    }
    return allowed;
  };
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [pickingAttachments, setPickingAttachments] = useState(false);
  const attachmentPicker = useRef(false);
  const [mode, setMode] = useState('Ask');
  const [listening, setListening] = useState(false);
  const [dictationError, setDictationError] = useState('');
  const dictation = useRef<DictationSession | null>(null);
  const [miniVoice, setMiniVoice] = useState({ listening: false, starting: false, finishing: false, holdToTalk: false, error: '', text: '', revision: 0 });
  const [miniReply, setMiniReply] = useState<MiniReply | null>(null);
  const [providersReady, setProvidersReady] = useState(false);
  const [miniTask, setMiniTask] = useState<string | null>(null);
  const miniHandler = useRef<(command: MiniCommand) => void>(() => {});
  const [settingsTab, setSettingsTab] = useState('General');
  const [notifications, setNotifications] = useState(true);
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  const [osNotifications, setOsNotifications] = useState(false);
  const [defaultMode, setDefaultMode] = useState('Ask');
  const [compactSidebar, setCompactSidebar] = useState(false);
  const [rememberPreferences, setRememberPreferences] = useState(true);
  const [customInstructions, setCustomInstructions] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [miniVisible, setMiniVisible] = useState(true);
  const [workspaces, setWorkspaces] = useState<string[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState('');
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [defaultProviderId, setDefaultProviderId] = useState('');
  const modelOptions = useMemo(() => {
    const labels = providers.map(item => `${item.label} · ${item.model || 'default'}`);
    return labels.map((name, i) => labels.indexOf(name) === i ? name : name + ' (' + (i + 1) + ')');
  }, [providers]);
  const model = modelOptions[providers.findIndex(item => item.id === defaultProviderId)] ?? 'Omi Auto';
  const desktopProvider = providers.find(item => item.id === defaultProviderId
    && isFreeLocalProvider(item)
    && /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(item.baseUrl)
    && /(?:vision|qwen3\.5|qwen2\.5-vl|gemma3|llava|minicpm-v)/i.test(item.model));
  const displayActivity = useMemo(() => activityFormatter(providers), [providers]);
  const [collaborativeMode, setCollaborativeMode] = useState(false);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [automationsReady, setAutomationsReady] = useState(false);
  const automationsRef = useRef<Automation[]>([]);
  const runningAutomations = useRef(new Set<string>());
  const [workingLabel, setStatus] = useState('Omi is working…');
  const [mascotPhase, setMascotPhase] = useState<'thinking' | 'reviewing' | 'working'>('thinking');
  const [mascotOutcome, setMascotOutcome] = useState<MascotOutcome | null>(null);
  const mascotOutcomeId = useRef(0);
  const [computerAccessMode, setComputerAccessMode] = useState<ComputerAccessMode>('ask-every-time');
  const [preferredBrowser, setPreferredBrowser] = useState<BrowserPreference>('system');
  const whatsappDrafts = useRef(new Map<string, WhatsAppSend>());
  const isResponding = respondingTask !== null;
  const followWork = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  useEffect(() => {
    followWork.current = true;
    setShowLatest(false);
  }, [selectedTask]);
  const lastScroll = useRef({task: null as string | null, count: -1});
  const messageScroll = useRef<FlatList<Message> | null>(null);
  const drawer = narrowWindow && narrowSidebarOpen;
  const rail = narrowWindow ? !drawer : collapsed;
  const mainWidth = windowWidth - (drawer ? 0 : rail ? 60 : compactSidebar ? 213 : 238);
  const chatInset = mainWidth < 590 ? 12 : 28;
  const starterPage = !messages.length;
  const landscapeWidth = Math.max(0, Math.min(818, mainWidth - 32, (windowHeight - 300) * 3.6));
  const chooseAvatar = () => { setSettingsTab('Mini & Avatar'); nav('settings'); };

  useEffect(() => {
    const store = NativeModules.OmiSecureStore;
    if (!store?.getPreference) return;
    let live = true;
    void Promise.all([store.getPreference('miniMascot'), store.getPreference('miniSize')])
      .then(([mascot, size]) => {
        if (!live) return;
        if (mascot === 'omi' || mascot === 'khushi') setMiniMascot(mascot);
        if ([125, 150, 190].includes(Number(size))) setMiniSize(Number(size));
      }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const store = NativeModules.OmiSecureStore;
    store?.getLaunchAtLogin?.().then((enabled: boolean) => setLaunchAtLogin(Boolean(enabled))).catch(() => {});
    if (store?.getPreference) Promise.all(['defaultMode', 'compactSidebar', 'rememberPreferences', 'customInstructions', 'notifications', 'osNotifications', 'computerAccessMode', 'collaborativeMode', 'preferredBrowser', 'themeMode', 'desktopControlEnabled', 'desktopEngine'].map(key => store.getPreference(key))).then(values => {
      const [savedMode, compact, memory, instructions, notify, osNotify, computerAccess, collaboration, browser, theme, desktopControl, engine] = values;
      if (savedMode) setDefaultMode(savedMode);
      if (compact) setCompactSidebar(compact === 'true');
      if (memory) setRememberPreferences(memory === 'true');
      if (instructions) setCustomInstructions(instructions);
      if (notify) setNotifications(notify === 'true');
      if (osNotify) setOsNotifications(osNotify === 'true');
      if (computerAccess === 'ask-every-time' || computerAccess === 'ask-sensitive' || computerAccess === 'full-access') setComputerAccessMode(computerAccess);
      if (collaboration) setCollaborativeMode(collaboration === 'true');
      if (browser === 'Google Chrome' || browser === 'Safari') setPreferredBrowser(browser);
      if (theme === 'system' || theme === 'light' || theme === 'dark' || theme === 'night') setThemeMode(theme);
      if (desktopControl) setDesktopControlEnabled(desktopControl === 'true');
      if (engine === 'omi' || engine === 'flow') setDesktopEngine(engine);
    }).catch(() => {});
    store?.openSkyRuntimeStatus?.().then((ready: boolean) => setDesktopRuntimeReady(Boolean(ready))).catch(() => {});
    store?.freefallRuntimeStatus?.().then((ready: boolean) => setDesktopFlowReady(Boolean(ready))).catch(() => {});
    Promise.all([loadProviders(), getDefaultProvider()]).then(([saved, defaultId]) => {
      setProviders(saved);
      const chosen = (defaultId && saved.find(provider => provider.id === defaultId)) || saved[0];
      if (chosen) { setDefaultProviderId(chosen.id); }
    }).catch(() => {}).finally(() => setProvidersReady(true));
    loadWorkspaces().then(saved => { setWorkspaces(saved); if (saved.length) setActiveWorkspace(saved[0]); }).catch(() => {});
    loadAutomations().then(saved => {
      const recovered = saved.map(item => item.status === 'running' ? { ...item, status: 'scheduled' as const } : item);
      automationsRef.current = recovered;
      setAutomations(recovered);
    }).catch(() => {}).finally(() => setAutomationsReady(true));
    loadLocalHistory().then(saved => {
      historyRef.current = saved;
      setHistory(saved);
      setHistoryReady(true);
    }).catch(() => setHistoryError('Omi could not load saved chats. Reopen the app to try again.'));
  }, []);

  useEffect(() => {
    automationsRef.current = automations;
    if (automationsReady) void saveAutomations(automations).catch(error => console.error('Could not save Omi automations:', error));
  }, [automations, automationsReady]);

  useEffect(() => {
    const voice = NativeModules.OmiVoice ? new NativeEventEmitter(NativeModules.OmiVoice) : null;
    const transcript = voice?.addListener('OmiVoiceTranscript', (event: { text: string; final?: boolean }) => {
      const session = dictation.current;
      if (!session) return;
      const text = [session.prefix, event.text.trim()].filter(Boolean).join(' ');
      if (session.target === 'mini') {
        setMiniVoice(current => ({
          ...current, text: event.text.trim() ? text : current.text,
          error: '', listening: !event.final && session.phase !== 'finishing', starting: false,
          finishing: !event.final && session.phase === 'finishing',
          revision: event.text.trim() ? current.revision + 1 : current.revision,
        }));
      } else {
        if (event.text.trim()) setDraft(text);
        setDictationError('');
        if (event.final) setListening(false);
      }
      if (event.final) dictation.current = null;
    });
    const failure = voice?.addListener('OmiVoiceError', (reason: string) => {
      const message = reason || 'Dictation stopped. Press the mic to try again.';
      if (dictation.current?.target === 'mini') {
        setMiniVoice(current => ({ ...current, listening: false, starting: false, finishing: false, error: message }));
      } else if (dictation.current?.target === 'main') {
        setListening(false);
        setDictationError(message);
      }
      dictation.current = null;
    });
    return () => { transcript?.remove(); failure?.remove(); };
  }, []);

  const updateDictation = (session: DictationSession, phase: DictationSession['phase'] | 'idle', error = '') => {
    if (session.target === 'mini') {
      setMiniVoice(current => ({
        ...current, listening: phase === 'listening', starting: phase === 'starting',
        finishing: phase === 'finishing', holdToTalk: session.trigger === 'fn', error,
      }));
    } else {
      setListening(phase === 'listening');
      setDictationError(error);
    }
  };

  const stopDictation = async (target: DictationSession['target'], trigger?: DictationSession['trigger']) => {
    const session = dictation.current;
    if (!session || session.target !== target || (trigger && session.trigger !== trigger) || session.phase === 'finishing') return;
    session.phase = 'finishing';
    updateDictation(session, 'finishing');
    try {
      await NativeModules.OmiVoice.stop();
    } catch {
      if (dictation.current !== session) return;
      dictation.current = null;
      updateDictation(session, 'idle', 'Could not finish dictation. Try the mic again.');
    }
  };

  const startDictation = async (target: DictationSession['target'], trigger: DictationSession['trigger'], prefix: string) => {
    const session: DictationSession = { target, trigger, phase: 'starting', prefix: prefix.trimEnd() };
    if (dictation.current) {
      if (dictation.current.target !== target) updateDictation(session, 'idle', 'Finish dictation in the other Omi window first.');
      return;
    }
    dictation.current = session;
    updateDictation(session, 'starting');
    try {
      const start = NativeModules.OmiVoice?.start;
      if (!start) throw new Error('Dictation is unavailable in this build. Rebuild Omi and try again.');
      const started = await start();
      if (dictation.current !== session || session.phase === 'finishing') return;
      if (!started) throw new Error('Dictation is unavailable. Check microphone and speech recognition access in macOS System Settings.');
      session.phase = 'listening';
      updateDictation(session, 'listening');
    } catch (error) {
      if (dictation.current !== session || session.phase === 'finishing') return;
      dictation.current = null;
      updateDictation(session, 'idle', error instanceof Error ? error.message : 'Could not start speech recognition.');
    }
  };

  const toggleDictation = () => dictation.current?.target === 'main'
    ? stopDictation('main')
    : startDictation('main', 'mic', draft);

  const toggleProfileMenu = () => {
    const nextOpen = !profileMenuOpen;
    setProfileMenuOpen(nextOpen);
    if (nextOpen) NativeModules.OmiSecureStore?.getMiniVisible?.().then((visible: boolean) => setMiniVisible(visible)).catch(() => {});
  };
  const savePreference = (key: string, value: string) => { void NativeModules.OmiSecureStore?.setPreference?.(key, value).catch(() => {}); };

  const filteredTasks = useMemo(
    () => tasks.filter(task => !archivedTasks.includes(task) && task.toLowerCase().includes(query.toLowerCase())),
    [query, tasks, archivedTasks],
  );

  const closeSearch = () => { setQuery(''); setSearchOpen(false); };
  const openSearch = useCallback(() => {
    setCollapsed(false);
    setNarrowSidebarOpen(narrowWindow);
    setProfileMenuOpen(false);
    setMenu(null);
    setSearchOpen(true);
  }, [narrowWindow]);

  const startNewTask = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
    setNarrowSidebarOpen(false);
    setProfileMenuOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
    setMode(defaultMode);
    setSelectedTask(null);
    setDraft('');
    setAttachments([]);
    setPanel('Chat');
    setScreen('home');
    setMenu(null);
  }, [defaultMode]);

  useEffect(() => {
    const shortcuts = NativeModules.OmiShortcuts ? new NativeEventEmitter(NativeModules.OmiShortcuts) : null;
    const listener = shortcuts?.addListener('OmiShortcut', (action: string) => {
      if (action === 'newTask') startNewTask();
      else if (action === 'search') openSearch();
      else if (action === 'settings') { setNarrowSidebarOpen(false); setProfileMenuOpen(false); setSearchOpen(false); setQuery(''); setSettingsTab('General'); setScreen('settings'); setMenu(null); }
    });
    return () => listener?.remove();
  }, [startNewTask, openSearch]);

  useEffect(() => {
    if (!NativeModules.OmiShortcuts?.updateMiniState) return;
    const events = new NativeEventEmitter(NativeModules.OmiShortcuts);
    const listener = events.addListener('OmiMiniCommand', (command: MiniCommand) => miniHandler.current(command));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    NativeModules.OmiShortcuts?.updateMiniState?.({
      ready: historyReady && providersReady,
      startupError: historyReady ? '' : historyError,
      busy: isResponding || Boolean(approvalPrompt),
      model: defaultProviderId ? 'Omi' : 'Omi Auto',
      workspace: activeWorkspace.split('/').filter(Boolean).pop() ?? '',
      runningTitle: respondingTask ?? '',
      status: approvalPrompt ? 'Waiting for approval' : isResponding ? workingLabel : '',
      phase: approvalPrompt ? 'approval' : isResponding ? mascotPhase : 'idle',
      outcome: mascotOutcome,
      reply: miniReply,
      chat: miniTask,
      recentChats: tasks.filter(task => !archivedTasks.includes(task)).slice(0, 12),
      approval: approvalPrompt?.mini ? approvalPrompt : null,
      voice: miniVoice,
      access: computerAccessMode,
      tools: WORK_STARTERS,
    });
  }, [historyReady, providersReady, historyError, isResponding, approvalPrompt, defaultProviderId, activeWorkspace, respondingTask, workingLabel, mascotPhase, mascotOutcome, miniReply, miniVoice, miniTask, tasks, archivedTasks, computerAccessMode]);

  const updateHistory = (update: (current: LocalHistory) => LocalHistory) => {
    const next = update(historyRef.current);
    historyRef.current = next;
    setHistory(next);
    pendingHistoryWrite.current = pendingHistoryWrite.current
      .then(() => saveLocalHistory(next))
      .then(() => setHistoryError(''), () => setHistoryError('Omi could not save the latest chat changes on this Mac.'));
  };

  const forgetReply = (cancel = false) => {
    const active = pendingReply.current;
    if (cancel && active) {
      active.controller.abort();
      void NativeModules.OmiSecureStore?.cancelCodingTask?.();
      if (desktopHandlers.current) {
        desktopHandlers.current = null;
        void NativeModules.OmiSecureStore?.stopOpenSkyTask?.();
        setDesktopRuntimeBusy(false);
      }
    }
    pendingReply.current = null;
    setRespondingTask(null);
  };

  const stopMessage = () => {
    const active = pendingReply.current;
    if (!active) return;
    forgetReply(true);
    updateHistory(current => {
      const turns = current.conversations[active.task] ?? [];
      if (turns.at(-1)?.role !== 'user') return current;
      return { ...current, conversations: { ...current.conversations, [active.task]: [...turns, { role: 'assistant', text: 'Stopped by you.', timestamp: Date.now() }] } };
    });
    setMascotOutcome({ id: ++mascotOutcomeId.current, kind: 'cancelled' });
  };

  const deleteChat = (task: string) => {
    setMenu(null);
    Alert.alert('Delete chat?', `“${task}” and its messages will be permanently removed from Omi on this Mac.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Chat', style: 'destructive', onPress: () => {
        if (pendingReply.current?.task === task) forgetReply(true);
        if (miniTask === task) { setMiniTask(null); setMiniReply(null); }
        if (selectedTask === task) {
          setSelectedTask(null);
          setDraft('');
        }
        updateHistory(current => {
          const conversations = { ...current.conversations };
          delete conversations[task];
          return {
            tasks: current.tasks.filter(item => item !== task),
            conversations,
            archivedTasks: current.archivedTasks?.filter(item => item !== task) ?? [],
          };
        });
      } },
    ]);
  };

  const approveProviderAction = async (action: string, detail: string, canEdit = false, mini = false, hasAttachments = false) => {
    if (computerAccessMode === 'full-access' || (computerAccessMode === 'ask-sensitive' && !canEdit && !hasAttachments)) return;
    if (!await requestConfirmation(action, detail, 'Allow', mini)) throw new Error('Cancelled. Omi did not run the request.');
  };

  const setWorkingLabel = (label: string, event?: MiniCommand) => {
    const active = pendingReply.current;
    if (!active) return;
    const last = active.steps.at(-1);
    label = displayActivity(activityLabel(cleanTranscript(label) || 'Working…'));
    if (last === label && !event?.command && !event?.output && (!event || label === 'Omi is working…')) return;
    const step: WorkStep = event?.stepID || event?.command || event?.output ? {
      stepID: event.stepID,
      label, command: displayActivity(cleanTranscript(event.command) || ''), output: displayActivity(cleanTranscript(event.output) || ''),
      exit: event.exit, toJSON: () => event.command ? 'Terminal command · ' + label : label,
    } : label;
    const index = event?.stepID ? active.steps.findIndex(item =>
      typeof item !== 'string' && item.stepID === event.stepID) : -1;
    active.steps = index < 0 ? [...active.steps, step].slice(-60)
      : active.steps.map((item, i) => i === index ? step : item);
    setSteps(active.steps);
    setStatus(event?.command ? 'Omi · Terminal' : label);
  };

  useEffect(() => {
    const emitter = NativeModules.OmiShortcuts ? new NativeEventEmitter(NativeModules.OmiShortcuts) : null;
    const subscription = emitter?.addListener('OmiOpenSkyEvent', (event: {type?: string; text?: string; answer?: string}) => {
      const handlers = desktopHandlers.current;
      if (!handlers) return;
      if (event.type === 'confirm') {
        void handlers.confirm(event.text || 'Approve this desktop action?').then(allowed =>
          NativeModules.OmiSecureStore?.respondOpenSkyConfirmation?.(allowed),
        );
      } else if ((event.type === 'status' || event.type === 'tool' || event.type === 'say') && event.text) {
        handlers.progress(event.text);
      } else if (event.type === 'finished') {
        desktopHandlers.current = null;
        setDesktopRuntimeBusy(false);
        handlers.finish(event.answer || 'Task finished.');
        forgetReply();
      } else if (event.type === 'error') {
        desktopHandlers.current = null;
        setDesktopRuntimeBusy(false);
        handlers.finish(event.text || 'Omi could not complete the desktop task.', true);
        forgetReply();
      }
    });
    return () => subscription?.remove();
  }, []);

  const sendMessage = async (fromMini?: { id: string; text: string; mode: string; attachments: Attachment[] }) => {
    const files = (fromMini ? fromMini.attachments : attachments).slice(0, 6);
    const prompt = (fromMini?.text ?? draft).trim();
    const value = prompt || (files.length ? 'Review the attached items.' : '');
    if (!fromMini && !files.length && /^\/status$/i.test(value)) {
      setDraft('');
      setStatusOpen(true);
      setMenu(null);
      return;
    }
    // A follow-up steers the running desktop agent. Starting another executor
    // at the same time would make both agents fight for the same pointer.
    if (desktopRuntimeBusy && desktopHandlers.current && !fromMini) {
      const active = pendingReply.current;
      if (!prompt || !active || active.task !== selectedTask) return;
      if (files.length) {
        Alert.alert('Finish the desktop task first', 'File attachments can be sent after the current desktop task finishes. You can type a new instruction now.');
        return;
      }
      const steer = NativeModules.OmiSecureStore?.steerOpenSkyTask;
      if (!steer) {
        Alert.alert('Desktop task update unavailable', 'Rebuild and reopen Omi to send instructions while a desktop task is running.');
        return;
      }
      const turn: Message = { role: 'user', text: prompt, timestamp: Date.now() };
      updateHistory(current => ({
        ...current,
        conversations: { ...current.conversations, [active.task]: [...(current.conversations[active.task] ?? []), turn] },
      }));
      setDraft('');
      setWorkingLabel('Omi is following your latest instruction…');
      try { await steer(prompt); }
      catch (error) { Alert.alert('Could not update the desktop task', error instanceof Error ? error.message : 'Try sending the instruction again.'); }
      return;
    }
    if (!value || pendingReply.current || !historyReady) return;
    const task = fromMini ? miniTask : selectedTask;
    const selectedMode = fromMini?.mode ?? mode;
    const itemCreation = selectedMode !== 'Plan' && !files.length ? parseWorkspaceCreation(value) : null;
    const autoWork = selectedMode === 'Ask' && isWorkspaceTask(value);
    const requestMode = autoWork ? 'Code' : selectedMode;
    const baseTitle = value.length > 38 ? `${value.slice(0, 38)}…` : value;
    let title = task ?? baseTitle;
    if (task === null) {
      for (let suffix = 2; historyRef.current.tasks.includes(title) || Object.hasOwn(historyRef.current.conversations, title) || Object.hasOwn(phoneHistory.conversations, title); suffix += 1) {
        title = `${baseTitle} (${suffix})`;
      }
    }
    const provider = providers.find(item => item.id === defaultProviderId);
    const fast = fastMode ?? (provider?.kind === 'OpenRouter' && provider.model === 'openrouter/free');
    const started = Date.now();
    const request = { task: title, controller: new AbortController(), started, steps: [] as WorkStep[], id: (fast ? 'fast-' : 'work-') + started };
    setPreview('');
    pendingReply.current = request;
    const previous = task && Object.hasOwn(historyRef.current.conversations, task) ? historyRef.current.conversations[task] : EMPTY_MESSAGES;
    const visibleText = files.length ? `${value}\n\nAttachments: ${files.map(file => file.name).join(', ')}` : value;
    const userTurn = { role: 'user' as const, text: visibleText, timestamp: Date.now() };
    const userTurns = [...previous, userTurn];
    const sharedTurns = [...(task && Object.hasOwn(conversations, task) ? conversations[task] : EMPTY_MESSAGES), userTurn]
      .map(({ role, text }) => ({ role, text }));
    const team = providers;
    const useTeam = !fromMini && !files.length && collaborativeMode && team.length > 1 && requestMode !== 'Code';
    setWorkingLabel('Preparing your request…');
    setMascotPhase('thinking');
    setMascotOutcome(null);
    setRespondingTask(title);
    if (fromMini) {
      setMiniTask(title);
      setMiniReply({ id: fromMini.id, prompt: value, text: '' });
    } else {
      setSelectedTask(title);
      setDraft('');
      setAttachments([]);
      setMenu(null);
    }
    updateHistory(current => ({
      ...current,
      tasks: [title, ...current.tasks.filter(task => task !== title)],
      conversations: { ...current.conversations, [title]: userTurns },
    }));
    let desktopRunsInBackground = false;
    const finish = (text: string, error = false, cancelled = false) => {
      if (pendingReply.current !== request) return;
      if (fromMini) setMiniReply({ id: fromMini.id, prompt: value, text, error });
      setMascotOutcome({ id: ++mascotOutcomeId.current, kind: cancelled ? 'cancelled' : error ? 'error' : 'success' });
      updateHistory(current => {
        const currentTurns = current.conversations[title] ?? userTurns;
        return {
          ...current,
          conversations: { ...current.conversations, [title]: [...currentTurns, { role: 'assistant', text, timestamp: Date.now(),
            work: {steps: request.steps, seconds: Math.floor((Date.now() - started) / 1000)} }] },
        };
      });
    };

    try {
      const speed = !files.length && /^\/fast(?:\s+(on|off))?$/i.exec(value);
      if (speed) {
        const enabled = speed[1]?.toLowerCase() !== 'off';
        setFastMode(enabled);
        finish(enabled ? 'Fast mode is on for this session. Send your question or task. Use /fast off for standard replies.' : 'Standard replies are on for this session.');
        return;
      }
      if (desktopControlEnabled && !fromMini && !files.length && selectedMode !== 'Plan') {
        if (!(desktopEngine === 'flow' ? desktopFlowReady : desktopRuntimeReady)) {
          finish('Open Settings → Computer use and set up desktop control first.', true);
          return;
        }
        if (!desktopProvider) {
          finish('Choose a local vision model in Settings → Models first. Desktop control only sends screen images to a local model.', true);
          return;
        }
        if (!await approveDesktopSession('Omi will view the screen and may control the mouse or keyboard. Screen images and task text stay on this Mac.')) {
          finish('Desktop task cancelled.', false, true);
          return;
        }
        if (pendingReply.current !== request) return;
        const store = NativeModules.OmiSecureStore;
        if (!store?.startOpenSkyTask) throw new Error('Desktop control needs the updated Omi macOS app. Rebuild Omi, then try again.');
        setDesktopRuntimeBusy(true);
        setWorkingLabel('Omi is looking at the screen…');
        setMascotPhase('working');
        desktopHandlers.current = {
          finish,
          progress: text => setWorkingLabel(text),
          confirm: text => requestConfirmation('Approve this desktop action?', text, 'Allow'),
        };
        try {
          await store.startOpenSkyTask(value, desktopProvider.baseUrl, desktopProvider.model, desktopEngine);
          desktopRunsInBackground = true;
        } catch (error) {
          desktopHandlers.current = null;
          setDesktopRuntimeBusy(false);
          throw error;
        }
        return;
      }
      const appAction = files.length ? null : parseAppAction(value);
      if (selectedMode === 'Plan' && !files.length && (appAction || parseComputerCommands(value).length)) {
        finish('You’re in Plan mode. Switch to Ask to run this desktop action.', true);
        return;
      }
      if (appAction && selectedMode !== 'Plan') {
        const { app, control, text, submit } = appAction;
        const details = [control && `Click “${control}”`, text && `Type “${text}”`, submit && `Click “${submit}”`].filter(Boolean).join('\n');
        if (!await requestConfirmation(`Run this action in ${app}?`, details, submit === 'Send' ? 'Send message' : 'Run action', Boolean(fromMini))) {
          finish('App action cancelled.', false, true);
          return;
        }
        if (pendingReply.current !== request) return;
        const run = NativeModules.OmiSecureStore?.runAppAction;
        if (!run) throw new Error('App controls require the updated macOS build of Omi.');
        setWorkingLabel(`Working in ${app}…`);
        setMascotPhase('working');
        const result = await run(app, c…45073 tokens truncated…ll => {
    const chat = stripPhoneAnnotation(rawName.trim().replace(/[.!?]+$/, '')
      .replace(/^(?:a\s+)?name\s+starting\s+with\s+/i, '').trim());
    return validWhatsAppChatName(chat)
      ? { target: 'WhatsApp', chat, whatsappCall: rawKind?.toLowerCase() === 'video' ? 'video' : 'voice' }
      : null;
  };
  // “Call Suzuki on WhatsApp”, “WhatsApp video call Suzuki”, “make a WhatsApp call to Suzuki”.
  const callFirst = command.match(new RegExp(`^(?:make\\s+a\\s+)?(?:a\\s+)?(?:${WHATSAPP_NAME}\\s+)?(video|voice)?\\s*call\\s+(?:to\\s+)?([^\\r\\n]+?)\\s+(?:on|in|via)\\s+${WHATSAPP_NAME}[.!?]*$`, 'i'))
    ?? command.match(new RegExp(`^${WHATSAPP_NAME}\\s+(?:make\\s+a\\s+)?(video|voice)?\\s*call\\s+(?:to\\s+)?([^\\r\\n]+?)[.!?]*$`, 'i'));
  if (callFirst) return finish(callFirst[2], callFirst[1]);

  // “Susu tea Kalacker in WhatsApp voice call”, “Suzuki in WhatsApp call”.
  const nameFirst = command.match(new RegExp(`^([^\\r\\n]+?)\\s+(?:in|on|via)\\s+${WHATSAPP_NAME}\\s+(?:make\\s+a\\s+)?(video|voice)?\\s*call[.!?]*$`, 'i'))
    ?? command.match(new RegExp(`^([^\\r\\n]+?)\\s+${WHATSAPP_NAME}\\s+(?:make\\s+a\\s+)?(video|voice)?\\s*call[.!?]*$`, 'i'));
  if (nameFirst) return finish(nameFirst[1], nameFirst[2]);

  // “… and call”, “… then just make a call”, “… and is there is anyone then just make a call”.
  const tail = command.match(/^([\s\S]+?)(?:\s*,?\s*(?:and\s+)?(?:if\s+there\s+is\s+anyone|(?:is\s+)?there\s+is\s+anyone|is\s+there\s+anyone)\s*,?\s*(?:then\s+)?|\s*,?\s*(?:and\s+then|then|and)\s+|\s*,\s*)(?:just\s+)?(?:make\s+(?:a\s+)?)?(video|voice)?\s*(?:whatsapp\s+)?call\s*(?:them|him|her)?[.!?]*$/i);
  if (!tail) return null;
  const chat = whatsappChatName(tail[1].trim());
  return chat ? finish(chat, tail[2]) : null;
}

export function parseComputerCommand(text: string): ComputerCommand | null {
  const command = text.trim().replace(requestLead, '').replace(/\s+please[.!?]*$/i, '');
  const hindiReveal = command.match(/^([^\r\n]+?)\s+(?:ko\s+)?finder\s+(?:mein|me)\s+(?:dikhao|dikha\s+do|reveal\s+karo)[.!?]*$/i);
  if (hindiReveal && !/\b(?:kaise|kyun|mat|nahi|agar)\b/i.test(hindiReveal[1])) {
    return parseComputerCommand(`Reveal file ${hindiReveal[1]} in Finder`);
  }
  const hindiBrowser = command.match(/^(chrome|google chrome|safari)\s+(?:mein|me|par|pe)\s+([^\r\n]+?)\s+(?:khol(?:o|na|\s+do|\s+dena)|open\s+kar(?:o|\s+do)|search\s+kar(?:o|\s+do)|(?:dhoondh?|dhundh?)\s*o|dhoond\s+do)[.!?]*$/i);
  if (hindiBrowser) {
    const query = /\s(?:search\s+kar(?:o|\s+do)|(?:dhoondh?|dhundh?)\s*o|dhoond\s+do)[.!?]*$/i.test(command);
    const target = hindiBrowser[1];
    const subject = hindiBrowser[2];
    if (!query && /^(?:ek\s+)?(?:naya|new|fresh)\s+tab$/i.test(subject)) {
      return parseComputerCommand(`Open a new tab in ${target}`);
    }
    return parseComputerCommand(`${query ? 'Search for' : 'Open'} ${subject} in ${target}`);
  }
  const hindiOpen = command.match(/^([\p{L}\p{N}][\p{L}\p{M}\p{N} ._+()-]{0,79}?)(?:\s+app)?(?:\s+zara)?\s+(?:kholo|kholna|khol\s+do|khol\s+dena|(?:open|launch)\s+kar(?:o|\s+do))[.!?]*$/iu);
  if (hindiOpen && !/\b(?:kaise|kyun|mat|nahi|agar|mein|par|phir|fir|mere|liye)\b/i.test(hindiOpen[1])) {
    return parseComputerCommand(`Open ${hindiOpen[1]}`) ?? parseComputerCommand(`Open app ${hindiOpen[1]}`);
  }
  const namedBrowser = command.match(/\s+in\s+(chrome|google chrome|safari)[.!?]*$/i);
  const browserName = (name: string) => name.toLowerCase() === 'safari' ? 'Safari' : 'Google Chrome';
  const searchIn = (target: string, query: string) => ({ target, search: query.trim(), url: `https://www.google.com/search?q=${encodeURIComponent(query.trim())}` });
  if (namedBrowser) {
    const target = browserName(namedBrowser[1]);
    const action = command.slice(0, namedBrowser.index).trim();
    const tab = action.match(/^(?:(?:open|switch to|show)(?:\s+(?:a|the))?\s+)?(new|next|previous)\s+tab$/i);
    if (tab) return { target, tabAction: tab[1].toLowerCase() as BrowserTabAction };
    if (/^(?:count(?: the)? tabs|how many tabs(?: are open)?)$/i.test(action)) return { target, tabAction: 'count' };
    const page = action.match(/^(?:open|visit)\s+(https?:\/\/[^\s]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#][^\s]*)?)$/i)?.[1];
    if (page) return { target, url: /^https?:\/\//i.test(page) ? page : `https://${page}` };
    const query = action.match(/^search\s+(?:the\s+web\s+)?(?:for\s+)?([^\r\n]{1,300})$/i)?.[1];
    if (query?.trim()) return searchIn(target, query);
  }
  const browserSearch = command.match(/^search\s+(?:in\s+)?(chrome|google chrome|safari)\s+(?:for\s+)?([^\r\n]{1,300})$/i);
  if (browserSearch?.[2].trim()) return searchIn(browserName(browserSearch[1]), browserSearch[2]);
  const search = command.match(/^(?:search\s+(?:the\s+)?web|search\s+google|google)\s+(?:for\s+)?([^\r\n]{1,300})$/i)?.[1]?.trim();
  if (search) return { target: '', search, url: `https://www.google.com/search?q=${encodeURIComponent(search)}` };
  const local = command.match(/^(open|reveal)\s+(?:(?:the\s+)?(file|folder)\s+)?([^\r\n]+?)(?:\s+(in\s+finder))?$/i);
  if (local) {
    const path = local[3].trim().replace(/^["“](.*)["”]$/, '$1');
    const shortcut = local[2]?.toLowerCase() !== 'file' && /^(desktop|documents|downloads)\s*$/i.test(path)
      ? `~/${path[0].toUpperCase()}${path.slice(1).toLowerCase()}` : undefined;
    const reveal = local[1].toLowerCase() === 'reveal' || Boolean(local[4]);
    const explicit = local[2] && !/^(?:~[^/]|\.\.?(?:\/|$))|:\/\//.test(path) && !/(?:^|\/)\.\.(?:\/|$)/.test(path);
    if (shortcut || /^(?:\/|~\/)/.test(path) || explicit) return { target: '', path: shortcut ?? path, reveal };
  }
  const whatsappCall = parseWhatsAppCall(command);
  if (whatsappCall) return whatsappCall;
  const chat = whatsappChatName(command);
  if (chat) return { target: 'WhatsApp', chat };
  const call = command.match(/^(?:call|facetime)(?:\s+(?:to|at))?\s+(.+)$/i);
  if (call) {
    const rawRecipient = call[1].trim().replace(/[.!?]+$/, '');
    const phone = rawRecipient.replace(/[\s().-]/g, '');
    const isPhone = /^\+?\d{7,20}$/.test(phone);
    const isEmail = /^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(rawRecipient);
    const recipient = isPhone ? phone : rawRecipient;
    if (isPhone || isEmail) return { target: '', url: `facetime://${recipient}`, confirmation: recipient };
    return null;
  }
  const website = command.match(/^(?:open|visit|go to)\s+(https?:\/\/\S+|(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|dev|in|co|ai)(?:[/?#][^\s]*)?)$/i);
  if (website) return { target: '', url: /^https?:\/\//i.test(website[1]) ? website[1] : `https://${website[1]}` };
  if (/^(?:open|launch|start)\s+(?:the\s+)?(?:whats\s*app|wast\s*app)[.!?]*$/i.test(command)) return { target: 'WhatsApp' };
  const app = command.match(/^(?:open|launch|start)\s+(?:the\s+)?(?:app\s+)?(finder|notes|calendar|calculator|photos|mail|messages|music|preview|system settings|textedit|firefox|brave browser|microsoft edge|visual studio code|whatsapp|slack|discord|telegram|spotify|zoom)[.!?]*$/i)
    ?? command.match(/^(?:open|launch|start)\s+app\s+([\p{L}\p{N}][\p{L}\p{M}\p{N} ._+()-]{0,79})$/iu);
  if (app) return { target: app[1].trim() };
  const match = command.match(/^(?:open|launch|start)\s+(?:the\s+)?(web|internet|browser|chrome|google chrome|safari)(?:\s+(?:browser|at|to)\s+(https?:\/\/\S+))?[.!?]*$/i);
  if (!match) return null;
  const requested = match[1].toLowerCase();
  const target = requested === 'web' || requested === 'internet' || requested === 'browser' ? '' : requested === 'chrome' ? 'Google Chrome' : requested === 'safari' ? 'Safari' : 'Google Chrome';
  return { target, url: match[2]?.replace(/[.!?]+$/, '') };
}

// Format activity only. Keep the original command and model IDs for execution.
function activityFormatter(providers: ProviderConfig[]) {
  const names = [...PROVIDERS.map(p => p.kind), 'OpenCode', 'Claude', ...providers.flatMap(p => [p.label, p.model])]
    .filter(name => name && name.length > 2 && !/^(omi|custom|default)$/i.test(name))
    .sort((a,b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp('(^|[^a-z0-9])(' + names.join('|') + ')(?![a-z0-9])', 'gi');
  return (text: string) => text.replace(pattern, '$1Omi');
}

function activityLabel(label: string) {
  if (/^Waiting for (?!approval)/i.test(label)) return 'Omi is working…';
  if (/^Combining \d+ model responses/.test(label)) return 'Omi is combining replies…';
  return label;
}

function settingsIcon(tab: string): OmiIconName {
  const icons: Record<string, OmiIconName> = {
    General: 'settings', Appearance: 'palette', 'Mini & Avatar': 'mini', 'Mini & Pets': 'mini',
    'Keyboard shortcuts': 'keyboard', Models: 'layers', Plugins: 'link', 'Computer use': 'monitor',
    Browser: 'browser', Voice: 'mic', Environments: 'folder', 'Code Review': 'review',
    Notifications: 'bell', Import: 'download', 'Privacy & Security': 'lock',
    'Archived chats': 'archive', 'API Keys': 'lock', Profile: 'profile', 'Usage & billing': 'usage', Help: 'help',
  };
  return icons[tab] ?? 'settings';
}

function ProviderMark({ kind, size = 23 }: { kind: ProviderKind; size?: number }) {
  const marks: Record<ProviderKind, { label: string; color: string }> = {
    DeepSeek: { label: 'D', color: '#6289E8' },
    Mistral: { label: 'M', color: '#F5A34A' },
    'Together AI': { label: 'T', color: '#9271D2' },
    'Fireworks AI': { label: 'F', color: '#D47C69' },
    'llama.cpp': { label: 'L', color: '#76A64B' },
    'OpenCode CLI': { label: 'OC', color: '#8B7CF6' },
    'OpenCode Console': { label: 'OC', color: '#6F65D8' },
    OpenAI: { label: 'AI', color: '#4C9B79' },
    Anthropic: { label: 'A', color: '#D68B5A' },
    Gemini: { label: '✦', color: '#6289E8' },
    Grok: { label: 'X', color: '#7D8792' },
    Groq: { label: 'G', color: '#D47C69' },
    OpenRouter: { label: 'OR', color: '#9271D2' },
    NVIDIA: { label: 'N', color: '#76A64B' },
    Ollama: { label: 'O', color: '#6F9C8D' },
    Custom: { label: 'API', color: '#8793A4' },
  };
  const mark = Object.prototype.hasOwnProperty.call(marks, kind) ? marks[kind] : marks.Custom;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.providerMark, { width: size, height: size, borderRadius: Math.max(5, size * 0.25), backgroundColor: `${mark.color}25`, borderColor: `${mark.color}65` }]}><Text style={[styles.providerMarkText, { color: mark.color, fontSize: size < 20 ? 8 : 9 }]}>{mark.label}</Text></View>;
}

function ShortcutRow({ title, keys }: { title: string; keys: string }) {
  return <View style={styles.shortcutRow}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.shortcutKey}>{keys}</Text></View>;
}

const rawStyles = StyleSheet.create({
  approvalBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10000, elevation: 10000, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.72)' },
  approvalDialog: { width: '100%', maxWidth: 430, borderWidth: 1, borderColor: '#49423A', borderRadius: 13, padding: 22, backgroundColor: '#222222', shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  approvalEyebrow: { color: '#D4A36E', fontSize: 10.5, fontWeight: '700', letterSpacing: 1, marginBottom: 10 },
  approvalTitle: { color: '#F1F1F1', fontSize: 17, fontWeight: '700', lineHeight: 23 },
  approvalMessage: { color: '#B2B2B2', fontSize: 12, lineHeight: 18, marginTop: 9 },
  approvalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 22 },
  approvalCancel: { minWidth: 84, minHeight: 36, paddingHorizontal: 14, borderRadius: 7, borderWidth: 1, borderColor: '#4A4A4A', alignItems: 'center', justifyContent: 'center' },
  approvalCancelText: { color: '#D4D4D4', fontSize: 12.5, fontWeight: '600' },
  approvalAllow: { minWidth: 84, minHeight: 36, paddingHorizontal: 14, borderRadius: 7, backgroundColor: '#D59B60', alignItems: 'center', justifyContent: 'center' },
  approvalAllowText: { color: '#1B1B1B', fontSize: 12.5, fontWeight: '700' },
  root: { flex: 1, flexDirection: 'row', backgroundColor: COLORS.app, minWidth: 0, minHeight: 0 },
  drawerScrim: {...StyleSheet.absoluteFillObject, zIndex: 12, backgroundColor: 'rgba(0,0,0,.4)'},
  profileMenuScrim: { ...StyleSheet.absoluteFillObject, zIndex: 15 },
  profileMenu: { position: 'absolute', left: 64, bottom: 8, width: 260, padding: 9, zIndex: 16, backgroundColor: '#282828', borderWidth: 1, borderColor: '#414141', borderRadius: 12, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 7 } },
  profileMenuHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 5, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#3C3C3C', marginBottom: 5 },
  profileMenuItem: { minHeight: 34, borderRadius: 6, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, gap: 9 },
  profileMenuIcon: { color: '#B7B7B7', fontSize: 14, width: 18, textAlign: 'center' },
  profileMenuText: { color: '#E0E0E0', fontSize: 12.5, flex: 1 },
  profileMenuChevron: { color: '#999999', fontSize: 15 },
  profileMenuShortcut: { color: '#9A9A9A', fontSize: 10.5 },
  profileMenuDivider: { height: 1, backgroundColor: '#3C3C3C', marginVertical: 5 },
  pressed: {opacity: .74, backgroundColor: COLORS.hover},
  noResults: {color: COLORS.muted, fontSize: 13, paddingVertical: 18},
  profileAvatar: { width: 27, height: 27, borderRadius: 15, backgroundColor: '#39312A', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  profileImage: { width: 26, height: 26, resizeMode: 'contain' },
  profileName: { color: '#DDDDDD', fontSize: 12.5, fontWeight: '600' },
  profilePlan: { color: '#858585', fontSize: 11.5, marginTop: 2 },
  main: {flex: 1, minWidth: 0, backgroundColor: COLORS.app},
  topBar: {height: 53, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: COLORS.line},
  returnLink: {flexDirection: 'row', alignItems: 'center', maxWidth: '95%', gap: 6, height: 32, paddingHorizontal: 9, borderRadius: 8},
  topTitle: {color: '#CCCCCC', fontSize: 13, fontWeight: '500', flexShrink: 1},
  content: {flex: 1, minHeight: 0},
  chatArea: {flex: 1, alignItems: 'center', paddingBottom: 12, minHeight: 0},
  topSpace: {flex: .78},
  belowWelcome: {flex: 1.25},
  welcome: {width: '100%', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 1, minHeight: 0, overflow: 'hidden'},
  welcomeTitle: {fontSize: 34, fontWeight: '600', letterSpacing: -1.05, color: COLORS.text, textAlign: 'center', marginBottom: 26},
  chatTitle: {fontSize: 17, fontWeight: '600', color: COLORS.text, marginBottom: 22},
  composerWrap: {width: '100%', maxWidth: 720, position: 'relative', zIndex: 5},
  addHeading: { color: '#C4A58B', fontSize: 12.5, fontWeight: '600', marginTop: 7, marginBottom: 4, marginHorizontal: 9 },
  addItemDetail: { color: COLORS.secondary, fontSize: 11.5, marginTop: 3 },
  attachmentStrip: { flexGrow: 0, marginBottom: 8 },
  attachmentStripContent: { gap: 7, alignItems: 'center' },
  attachmentCard: { flexDirection: 'row', alignItems: 'center', gap: 7, width: 162, height: 44, paddingHorizontal: 7, backgroundColor: '#302A26', borderColor: '#524034', borderWidth: 1, borderRadius: 8 },
  attachmentImage: { width: 31, height: 31, borderRadius: 4, resizeMode: 'cover' },
  attachmentGlyph: { color: COLORS.accent, fontSize: 17 },
  attachmentName: { flex: 1, fontSize: 12.5, color: COLORS.text },
  attachmentRemove: { alignItems: 'center', justifyContent: 'center', width: 24, height: 26 },
  attachmentRemoveText: { color: COLORS.secondary, fontSize: 17 },
  composer: {minHeight: 125, borderWidth: 1, borderRadius: 21, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12,
    shadowColor: '#000', shadowRadius: 18, shadowOffset: {width: 0, height: 5}},
  composerInput: {minHeight: 53, maxHeight: 115, color: COLORS.text, fontSize: 15, paddingHorizontal: 5, paddingVertical: 4, textAlignVertical: 'top', outlineStyle: 'none'} as any,
  composerBottom: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 8},
  composerLeft: {flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, minWidth: 0},
  plusButton: {width: 32, height: 32, borderWidth: 1, borderColor: '#434343', borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: 4},
  composerChip: {minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, paddingHorizontal: 8},
  modelChip: {maxWidth: '100%', flexShrink: 1},
  modelChipText: {flexShrink: 1, maxWidth: 198},
  chipText: {color: '#CCCCCC', fontSize: 12, fontWeight: '500'},
  composerRight: {flexDirection: 'row', alignItems: 'center', gap: 7, marginLeft: 'auto'},
  voiceButton: {width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17},
  dictationError: {color: '#F0A09A', fontSize: 12, lineHeight: 17, marginVertical: 5},
  sendButton: {width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  disclaimer: {color: COLORS.muted, fontSize: 12.5, textAlign: 'center', marginTop: 10, marginBottom: 2},
  messages: {flex: 1, minHeight: 0, alignSelf: 'stretch'},
  chatColumn: {alignSelf: 'center', width: '100%', maxWidth: 720},
  liveWork: {marginTop: 18, paddingLeft: 41, paddingRight: 10},
  messageContent: {paddingTop: 24, paddingBottom: 16},
  messageSeparator: {height: 24},
  messageRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 11, width: '100%'},
  userMessageRow: {justifyContent: 'flex-end'},
  messageAvatar: {width: 30, height: 34, alignItems: 'center'},
  messageAvatarImage: {width: 30, height: 34, resizeMode: 'contain'},
  messageBubble: {flex: 1, minWidth: 0, paddingRight: 10},
  userBubble: {width: '84%', maxWidth: 420, minWidth: 0, backgroundColor: '#292929', borderRadius: 17, borderTopRightRadius: 5, paddingHorizontal: 16, paddingBottom: 13, paddingTop: 5},
  messageHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 1},
  assistantName: {color: '#D8B28E', fontSize: 13, fontWeight: '600'},
  copyButton: {alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6, borderRadius: 6, marginLeft: 'auto'},
  copyLabel: {color: '#B8B8B8', fontSize: 12.5, fontWeight: '500'},
  messageText: {color: '#E4E4E4', fontSize: 14.5, lineHeight: 23, flexShrink: 1},
  phoneActivity: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginVertical: 5, padding: 8,
    borderRadius: 7, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line },
  emptyPanel: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyPanelIcon: { color: '#A8896D', fontSize: 24, marginBottom: 12 },
  emptyPanelTitle: { color: '#E5E5E5', fontSize: 16, fontWeight: '600' },
  emptyPanelCopy: { color: '#8A8A8A', fontSize: 12.5, marginTop: 7, maxWidth: 360, textAlign: 'center', lineHeight: 17 },
  panelEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  panelTitle: { color: '#E7E7E7', fontSize: 16, fontWeight: '700' },
  panelCopy: { color: '#929292', fontSize: 12.5, lineHeight: 17, marginTop: 6 },
  panelButton: { minHeight: 34, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 7, backgroundColor: '#44372C', borderWidth: 1, borderColor: '#71583F' },
  panelButtonText: { color: '#F0C08E', fontSize: 12.5, fontWeight: '700' },
  panelButtonDisabled: { opacity: 0.5 },
  workspacePanel: { flex: 1, minHeight: 0, padding: 12 },
  panelToolbar: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#333333' },
  panelPath: { flex: 1, minWidth: 0, color: '#C8C8C8', fontSize: 11.5, fontWeight: '600' },
  panelToolbarAction: { color: COLORS.accent, fontSize: 11.5, fontWeight: '600', paddingVertical: 8 },
  panelStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  panelError: { color: '#F2ABAA', fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 6 },
  fileList: { flex: 1 },
  fileListContent: { paddingVertical: 6 },
  fileRow: { minHeight: 31, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderRadius: 5 },
  fileIcon: { width: 17, color: COLORS.accent, textAlign: 'center', fontSize: 14 },
  fileName: { flex: 1, color: '#DADADA', fontSize: 12.5 },
  fileSize: { color: '#777777', fontSize: 10.5 },
  filePreview: { flex: 1, marginTop: 8, backgroundColor: '#1B1B1B', borderRadius: 7 },
  filePreviewContent: { padding: 12 },
  filePreviewName: { color: COLORS.accent, fontSize: 11.5, fontWeight: '700', marginBottom: 10 },
  filePreviewText: { color: '#D2D2D2', fontFamily: 'Menlo', fontSize: 11.5, lineHeight: 15 },
  terminalOutput: { flex: 1, marginTop: 8, marginBottom: 8, backgroundColor: '#161616', borderRadius: 7 },
  terminalOutputContent: { padding: 12 },
  terminalText: { color: '#D8D8D8', fontFamily: 'Menlo', fontSize: 11.5, lineHeight: 15 },
  terminalInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  terminalInput: { flex: 1, minHeight: 38, maxHeight: 95, borderWidth: 1, borderColor: '#3B3B3B', backgroundColor: '#222222', borderRadius: 7, paddingHorizontal: 10, paddingVertical: 9, color: '#EEEEEE', fontFamily: 'Menlo', fontSize: 11.5 },
  browserPanel: { flex: 1, padding: 22, alignItems: 'center', justifyContent: 'center' },
  browserPanelHero: { width: '100%', maxWidth: 600, marginBottom: 18 },
  browserUrlInput: { width: '100%', maxWidth: 600, minHeight: 42, borderWidth: 1, borderColor: '#3B3B3B', backgroundColor: '#222222', borderRadius: 7, paddingHorizontal: 12, paddingVertical: 10, color: '#EEEEEE', fontSize: 12 },
  browserChoiceRow: { width: '100%', maxWidth: 600, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 9 },
  browserChoice: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7, backgroundColor: '#222222', borderWidth: 1, borderColor: '#3B3B3B' },
  browserChoiceActive: { backgroundColor: '#382F27', borderColor: '#71583F' },
  browserChoiceText: { color: '#BDBDBD', fontSize: 11.5 },
  browserChoiceTextActive: { color: '#F0C08E', fontWeight: '700' },
  panelNotice: { width: '100%', maxWidth: 600, color: '#BDBDBD', fontSize: 11.5, marginTop: 12 },
  menuScrim: {...StyleSheet.absoluteFillObject, top: 61, zIndex: 8},
  menuBackdrop: {...StyleSheet.absoluteFillObject, zIndex: 4},
  floatingMenu: {position: 'absolute', zIndex: 9, left: 0, bottom: '100%', marginBottom: 7, width: 305, maxWidth: '100%', borderRadius: 14, borderWidth: 1, borderColor: '#484848', backgroundColor: '#292929', padding: 6, shadowColor: '#000', shadowOpacity: 0.24, shadowRadius: 16, shadowOffset: {width: 0, height: 6}},
  headerMenu: {left: undefined, top: 54, right: 14, bottom: undefined},
  accessMenu: { width: 390 },
  accessChoice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10, marginBottom: 3, borderRadius: 7 },
  accessIcon: { width: 20, textAlign: 'center', color: COLORS.secondary, fontSize: 17 },
  accessCopy: { flex: 1, minWidth: 0 },
  fullAccessText: { color: COLORS.accent },
  historyError: { color: '#F2ABAA', paddingHorizontal: 12, paddingVertical: 6 },
  menuItem: {minHeight: 37, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8},
  menuItemSelected: { backgroundColor: '#382F27' },
  menuItemText: { color: '#D9D9D9', fontSize: 12.5, flex: 1 },
  menuCheck: { color: COLORS.accent, fontSize: 12 },
  pageBody: { flex: 1, padding: 34, maxWidth: 870, width: '100%', alignSelf: 'center' },
  automationPage: { flex: 1 },
  pageHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 26 },
  pageTitle: {color: COLORS.text, fontSize: 26, fontWeight: '600', letterSpacing: -.65},
  pageSubtitle: {color: COLORS.muted, fontSize: 13, marginTop: 7},
  primaryButton: {minHeight: 39, borderRadius: 10, paddingHorizontal: 15, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFB582'},
  buttonBusy: { opacity: 0.78 },
  primaryButtonText: { color: '#241A11', fontSize: 12, fontWeight: '700' },
  automationCard: { borderWidth: 1, borderColor: '#363636', backgroundColor: '#222222', borderRadius: 10, minHeight: 86, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 13 },
  automationIcon: { width: 35, height: 35, backgroundColor: '#332B24', borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  automationIconText: { color: '#DEB38B', fontSize: 16 },
  automationForm: { borderWidth: 1, borderColor: '#514437', backgroundColor: '#242321', borderRadius: 11, padding: 18, gap: 10, marginBottom: 15 },
  formTitle: { color: '#F0F0F0', fontSize: 15, fontWeight: '700', marginBottom: 3 },
  setupNotice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: '#302C25', borderRadius: 7, padding: 10 },
  textAction: { paddingVertical: 7, paddingHorizontal: 8 },
  textActionText: { color: '#E7B77E', fontSize: 12, fontWeight: '600' },
  automationInput: { minHeight: 40, borderWidth: 1, borderColor: '#444444', backgroundColor: '#1C1C1C', borderRadius: 7, paddingHorizontal: 10, paddingVertical: 9, color: '#EEEEEE', fontSize: 12.5, outlineStyle: 'none' } as any,
  automationPrompt: { minHeight: 90, maxHeight: 170, textAlignVertical: 'top' },
  automationOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  automationOption: { minHeight: 32, maxWidth: '100%', borderWidth: 1, borderColor: '#414141', backgroundColor: '#292929', borderRadius: 7, paddingHorizontal: 10, justifyContent: 'center' },
  automationOptionSelected: { backgroundColor: '#3A3027', borderColor: '#A4784E' },
  automationOptionText: { color: '#ADADAD', fontSize: 12 },
  automationOptionTextSelected: { color: '#F1C899', fontWeight: '600' },
  formHint: { color: '#8C8C8C', fontSize: 11.5, lineHeight: 15 },
  automationDetails: { flex: 1, minWidth: 0, gap: 7 },
  automationTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  automationStatus: { color: '#9CC99B', fontSize: 11, fontWeight: '600' },
  automationStatusError: { color: '#F0A09A' },
  automationMeta: { color: '#939393', fontSize: 11, lineHeight: 14 },
  automationResult: { borderLeftWidth: 2, borderLeftColor: '#8D6742', paddingLeft: 9, paddingVertical: 4, marginTop: 3 },
  automationResultLabel: { color: '#D5AE83', fontSize: 11, fontWeight: '700', marginBottom: 4 },
  automationResultText: { color: '#C6C6C6', fontSize: 12, lineHeight: 16 },
  automationActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 3 },
  cardTitle: {color: COLORS.text, fontSize: 14, fontWeight: '600'},
  cardBody: {color: COLORS.muted, fontSize: 12.5, marginTop: 5, lineHeight: 18},
  historyList: { marginTop: 22, borderTopWidth: 1, borderTopColor: '#343434' },
  historyRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: 1, borderBottomColor: '#343434', paddingHorizontal: 4 },
  historyOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  historyRowCopy: { flex: 1, minWidth: 0, gap: 3 },
  historyTitle: { flex: 1, minWidth: 0 },
  historyPreview: { color: '#929292', fontSize: 12 },
  deleteText: { color: '#F2A3A0', fontSize: 12.5, fontWeight: '600' },
  archiveAction: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 5, backgroundColor: '#2B2B2B' },
  libraryPage: {padding: 32, width: '100%', maxWidth: 910, alignSelf: 'center'},
  libraryGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 13, marginTop: 26},
  libraryCard: {flexGrow: 1, flexBasis: 202, minHeight: 174, borderWidth: 1, borderColor: '#393939', backgroundColor: '#222222', borderRadius: 16, padding: 19},
  libraryUse: {flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 19},
  imagePage: { flex: 1 },
  imageComposer: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8, marginTop: 22, borderWidth: 1, borderColor: '#434343', backgroundColor: COLORS.panel, borderRadius: 17, padding: 14},
  imagePrompt: { flex: 1, minHeight: 54, maxHeight: 110, color: '#E7E7E7', fontSize: 12.5, padding: 7, outlineStyle: 'none' } as any,
  imageEmpty: { minHeight: 180, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#3D3D3D', borderRadius: 10, marginTop: 18, padding: 18 },
  generatedImage: {width: '100%', maxWidth: 480, aspectRatio: 1, alignSelf: 'center', marginTop: 18, borderRadius: 14, backgroundColor: COLORS.panel},
  settingsRoot: {flex: 1, flexDirection: 'row', width: '100%', minWidth: 0},
  settingsRootCompact: {flexDirection: 'column'},
  settingsCompactNav: {flexGrow: 0, flexShrink: 0, maxHeight: 49, borderBottomWidth: 1, borderBottomColor: COLORS.line},
  settingsCompactNavContent: {alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6},
  settingsCompactTab: {minHeight: 32, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8},
  settingsNav: {width: 222, paddingTop: 23, paddingHorizontal: 14, borderRightWidth: 1, borderRightColor: COLORS.line},
  settingsNavTitle: {color: COLORS.text, fontSize: 19, fontWeight: '600', marginHorizontal: 8, marginBottom: 15},
  settingsGroupHeading: {color: COLORS.muted, fontSize: 12.5, fontWeight: '600', paddingHorizontal: 9, paddingTop: 16, paddingBottom: 8},
  settingsSearch: {height: 35, borderWidth: 1, borderColor: '#414141', backgroundColor: COLORS.panel, borderRadius: 9, paddingLeft: 10, marginBottom: 5, flexDirection: 'row', alignItems: 'center', gap: 8},
  settingsNavItem: {minHeight: 35, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8, marginBottom: 2},
  settingsNavText: {color: '#CFCFCF', fontSize: 12.5, flexShrink: 1},
  settingsNavTextSelected: {color: '#FFC18F', fontWeight: '600'},
  settingsEmptySearch: {color: COLORS.muted, fontSize: 12, lineHeight: 17, paddingHorizontal: 9, paddingVertical: 12},
  settingsScroll: {flex: 1, minWidth: 0},
  settingsContent: {paddingHorizontal: 31, paddingTop: 26, paddingBottom: 34, maxWidth: 740, width: '100%', alignSelf: 'center'},
  settingsContentCompact: {paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24},
  workingRow: { width: '100%', maxWidth: 750, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 12, marginBottom: 8, borderRadius: 9, borderWidth: 1, borderColor: '#3C352D', backgroundColor: '#242321' },
  workingText: { color: '#D2B894', fontSize: 12.5 },
  formattedMessage: { gap: 2 },
  markdownParagraphSpace: { height: 7 },
  markdownHeading: {color: COLORS.text, fontSize: 17, lineHeight: 25, fontWeight: '600', marginTop: 9, marginBottom: 4},
  markdownStrong: { fontWeight: '700' },
  markdownEmphasis: { fontStyle: 'italic' },
  markdownCode: { color: '#F0C28F', fontFamily: 'Menlo', fontSize: 12.5, backgroundColor: '#303030' },
  codeBlock: {backgroundColor: '#161616', borderWidth: 1, borderColor: COLORS.line, borderRadius: 11, paddingHorizontal: 13, paddingBottom: 12, marginVertical: 8},
  markdownCodeBlock: {color: '#E7C9A6', fontFamily: 'Menlo', fontSize: 12.5, lineHeight: 19},
  markdownListRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  markdownBullet: { color: '#E0AE78', width: 10, fontSize: 12, lineHeight: 18 },
  markdownNumber: { color: '#E0AE78', minWidth: 17, fontSize: 12.5, lineHeight: 18 },
  settingsTitle: {color: COLORS.text, fontSize: 25, fontWeight: '600', letterSpacing: -.65, marginBottom: 23},
  settingRow: {minHeight: 66, paddingVertical: 13, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: COLORS.line, flexDirection: 'row', alignItems: 'center', gap: 11},
  settingTitle: {color: COLORS.text, fontSize: 14, fontWeight: '600'},
  settingDetail: {color: COLORS.muted, fontSize: 12.5, lineHeight: 18, marginTop: 5},
  themeSetting: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#303030' },
  themeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  themeChoice: { minHeight: 32, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 11, borderWidth: 1, borderColor: '#414141', borderRadius: 7, backgroundColor: '#252525' },
  themeChoiceActive: { borderColor: '#A97B4E', backgroundColor: '#382F27' },
  themeChoiceText: { color: '#BDBDBD', fontSize: 11.5 },
  themeChoiceTextActive: { color: '#F0C393', fontWeight: '700' },
  settingValue: {color: COLORS.secondary, fontSize: 12, fontWeight: '500', maxWidth: '38%'},
  settingValueActive: { color: '#E5B77E', fontWeight: '700' },
  settingToggle: { width: 34, height: 19, borderRadius: 10, backgroundColor: '#414141', borderWidth: 1, borderColor: '#525252', justifyContent: 'center', paddingHorizontal: 2 },
  settingToggleKnob: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#D0D0D0', alignSelf: 'flex-start' },
  infoBanner: { backgroundColor: '#302C25', borderWidth: 1, borderColor: '#4A3F30', padding: 11, borderRadius: 7, marginBottom: 10 },
  infoBannerText: { color: '#D2B894', fontSize: 12, lineHeight: 15 },
  secondaryButton: { alignSelf: 'flex-start', paddingHorizontal: 11, minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: '#454545', borderRadius: 6, justifyContent: 'center', marginTop: 12 },
  secondaryButtonText: { color: '#D0D0D0', fontSize: 12 },
  modelsSectionHeading: { color: '#898989', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.8, marginTop: 14, marginBottom: 7 },
  modelsEmpty: { color: '#929292', fontSize: 12, lineHeight: 16, marginTop: 8 },
  providerCard: { minHeight: 68, borderWidth: 1, borderColor: '#363636', backgroundColor: '#232323', borderRadius: 9, paddingHorizontal: 11, marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  providerCardSelected: { borderColor: '#B88759', backgroundColor: '#28241F' },
  providerMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 },
  providerMark: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  providerMarkText: { fontWeight: '800', letterSpacing: -0.25 },
  providerRadio: { width: 15, height: 15, borderRadius: 8, borderWidth: 1, borderColor: '#707070', alignItems: 'center', justifyContent: 'center' },
  providerRadioActive: { borderColor: COLORS.accent },
  providerRadioDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.accent },
  providerName: { color: '#E1E1E1', fontSize: 12, fontWeight: '600' },
  providerDetail: { color: '#858585', fontSize: 10.5, marginTop: 4 },
  providerAction: { minHeight: 36, minWidth: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 6, borderRadius: 5 },
  providerActionText: { color: '#D5B18B', fontSize: 11 },
  providerRemoveText: { color: '#C98478', fontSize: 11 },
  providerNotice: { color: '#B8A88D', fontSize: 11.5, lineHeight: 15, marginTop: 9 },
  providerForm: { borderWidth: 1, borderColor: '#383838', borderRadius: 8, padding: 13, marginTop: 13, backgroundColor: '#222222', gap: 8 },
  providerChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minWidth: 0 },
  providerChoice: { minHeight: 36, minWidth: 145, maxWidth: '100%', flexGrow: 1, flexBasis: 170, paddingHorizontal: 8, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 7, borderWidth: 1, borderColor: '#414141', backgroundColor: '#292929' },
  providerChoiceActive: { borderColor: '#B88759', backgroundColor: '#382F27' },
  providerChoiceText: { color: '#D1D1D1', fontSize: 11 },
  providerFormStep: { color: '#D8AF82', fontSize: 11, fontWeight: '700', letterSpacing: 0.7, marginTop: 8, marginBottom: 3, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#3A3A3A' },
  providerFormHint: { color: '#949494', fontSize: 11, lineHeight: 14, marginVertical: 4 },
  providerInput: { minHeight: 34, borderWidth: 1, borderColor: '#414141', backgroundColor: '#1B1B1B', borderRadius: 6, paddingHorizontal: 9, paddingVertical: 7, color: '#EFEFEF', fontSize: 12, marginTop: -4 },
  apiKeyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  apiKeyInput: { flex: 1 },
  apiKeyToggle: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 10, marginTop: -4, borderWidth: 1, borderColor: '#414141', borderRadius: 6 },
  apiKeyToggleText: { color: '#D6B283', fontSize: 11.5, fontWeight: '600' },
  apiKeyError: { color: '#F28B82', fontSize: 11.5, lineHeight: 15, marginTop: 5 },
  discoveredModels: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, maxHeight: 110, overflow: 'scroll' } as any,
  discoveredModel: { maxWidth: 190, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 5, borderWidth: 1, borderColor: '#3A3A3A', backgroundColor: '#292929' },
  discoveredModelText: { color: '#D2D2D2', fontSize: 10.5 },
  collaborationCard: { borderWidth: 1, borderColor: '#3A3A3A', backgroundColor: '#242424', borderRadius: 10, padding: 14, marginTop: 14, marginBottom: 7 },
  collaborationHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  collaborationTitle: { color: '#EAEAEA', fontSize: 13, fontWeight: '700' },
  teamCount: { color: '#BFA17F', fontSize: 11.5, fontWeight: '600' },
  collaborationCopy: { color: '#929292', fontSize: 12, lineHeight: 15, marginTop: 5, marginBottom: 3 },
  teamUsageNote: { color: '#C0A47F', fontSize: 11.5, lineHeight: 15, marginTop: 8, padding: 9, borderRadius: 6, backgroundColor: '#302A23' },
  sizeChoices: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  sizeChoice: {minWidth: 72, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#424242', borderRadius: 9, backgroundColor: '#262626'},
  sizeChoiceActive: { borderColor: '#A97B4E', backgroundColor: '#342B22' },
  sizeChoiceText: { color: '#BDBDBD', fontSize: 12 },
  sizeChoiceTextActive: { color: '#F0C393', fontWeight: '700' },
  profileSettings: { alignItems: 'center', paddingVertical: 23, borderBottomWidth: 1, borderBottomColor: '#303030', marginBottom: 5 },
  largeAvatar: { width: 82, height: 82, borderRadius: 24, backgroundColor: '#332C25', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  largeAvatarImage: { width: 75, height: 78, resizeMode: 'contain' },
  profileSettingsName: { color: '#E4E4E4', fontSize: 13, fontWeight: '600', marginTop: 10 },
  profileSettingsSub: { color: '#888888', fontSize: 11.5, marginTop: 4 },
  shortcutRow: { height: 42, borderBottomWidth: 1, borderBottomColor: '#303030', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shortcutKey: { color: '#BDBDBD', backgroundColor: '#2E2E2E', borderWidth: 1, borderColor: '#414141', borderRadius: 5, paddingHorizontal: 9, paddingVertical: 4, fontSize: 11.5 },
  settingsFooter: { color: '#666666', fontSize: 11, marginTop: 27 },
  searchInput: {flex: 1, padding: 0, color: COLORS.text, fontSize: 12.5, outlineStyle: 'none'} as any,
});

function resolveStyles(theme: ResolvedTheme) {
  return Object.fromEntries(Object.entries(rawStyles).map(([key, value]) => [key, themedStyle(value, theme)])) as typeof rawStyles;
}
const styleSheets = {light: resolveStyles('light'), dark: resolveStyles('dark'), night: resolveStyles('night')};
let styles = styleSheets.dark;

export default App;
