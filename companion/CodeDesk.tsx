import { shellFrame } from './terminalKeys';
import { localBuild } from './localBuild';
import { answerParts, transcript, sourceLines } from './deskOutput';
import { ProjectTree, Badge } from './ProjectTree';
import { OmiIcon } from './OmiIcon';
import { analyse, complete, parsePack, type Pack } from './codeLanguage';
import type { Attachment, ChatTurn } from '../models';
import React, { useState, useEffect, useRef } from 'react';
import {
  NativeModules,
  NativeEventEmitter,
  Image,
  ScrollView,
  Text,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import { usePalette } from './DesktopUI';

type FileRow = {
  size?: number;
  path: string;
  name: string;
  isDirectory: boolean;
};
type BufferTab = {
  page?: number;
  pages?: number;
  path: string;
  original: string;
  text: string;
};
type Props = {
  saveRef?: { current: null | (() => void) };
  workspace: string;
  previewPath: string;
  choose: () => void;
  consume: () => void;
  fullAccess: boolean;
  toggleAccess: () => void;
  codeApproval: (
    title: string,
    body: string,
    scope: { all: boolean },
  ) => Promise<boolean>;
  run: (
    command: string,
    tail?: (text: string) => void,
    scope?: { all: boolean },
  ) => Promise<string>;
  models: { id: string; label: string }[];
  ask: (
    question: string,
    context: string,
    providerId: string,
    files: Attachment[],
    history: ChatTurn[],
  ) => Promise<string>;
  model: string;
  activity: string[];
  dirty: (value: boolean) => void;
  confirm: (title: string, body: string, button: string) => Promise<boolean>;
};
const tools = [
  'Problems',
  'Output',
  'Terminal',
  'Assistant',
  'Activity',
] as const;
type Tool = (typeof tools)[number];
const mono = { fontFamily: 'Menlo', fontSize: 13, lineHeight: 20 };
export function CodeDesk({
  saveRef,
  workspace,
  previewPath,
  consume,
  choose,
  run,
  fullAccess,
  toggleAccess,
  codeApproval,
  ask,
  models,
  model,
  activity,
  dirty,
  confirm,
}: Props) {
  const p = usePalette(),
    store = NativeModules.OmiSecureStore;
  const [width, size] = useState(960),
    [height, tall] = useState(600);
  const [directory, cd] = useState(''),
    [entries, list] = useState<FileRow[]>([]),
    [filter, search] = useState('');
  const [tabs, setTabs] = useState<BufferTab[]>([]),
    [active, select] = useState('');
  const [error, fail] = useState(''),
    [revision, reload] = useState(0),
    [creating, create] = useState(false),
    [name, rename] = useState('');
  const [tool, switchTool] = useState<Tool>('Terminal'),
    [expanded, expand] = useState(true),
    [files, showFiles] = useState(true);
  const [largeDock, enlarge] = useState(false);
  const [copied, markCopied] = useState('');
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => markCopied(''), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  async function copyValue(value: string, key: string) {
    try {
      if (!(await NativeModules.OmiSecureStore.copyText(value)))
        throw Error('Could not copy text');
      markCopied(key);
    } catch (e) {
      report(e);
    }
  }
  const consoleView = useRef<ScrollView>(null);
  const messages = useRef<ScrollView>(null);
  const newShell = () => ({
    job: '',
    cursor: -1,
    filter: '',
    filtering: false,
    scratch: '',
    command: '',
    output: '',
    running: false,
    history: [] as string[],
  });
  const [shells, setShells] = useState([newShell()]);
  const [shell, setShell] = useState(0);
  const [otherShell, compareShell] = useState<number | null>(null);
  const [options, showOptions] = useState(false);
  const terminalInput = useRef<TextInput>(null);
  const secondConsole = useRef<ScrollView>(null);
  function addTerminal(beside = false) {
    if (shells.length >= 5) return;
    compareShell(beside ? shell : null);
    setShell(shells.length);
    setShells(old => [...old, newShell()]);
    showOptions(false);
  }
  function activate(i: number) {
    if (i === otherShell) compareShell(shell);
    setShell(i);
  }
  const termFont = {
    fontFamily: 'Monaco',
    fontSize: 12,
    lineHeight: 17,
    color: p.text,
  };
  const prompt = (workspace.split('/').pop() || '~') + ' % ';
  function recall(delta: number) {
    const v = shells[shell];
    const cursor = Math.min(
      v.history.length - 1,
      Math.max(-1, v.cursor + delta),
    );
    const scratch = v.cursor === -1 ? v.command : v.scratch;
    patchShell({
      cursor,
      scratch,
      command: cursor < 0 ? scratch : v.history[v.history.length - 1 - cursor],
    });
  }
  const { command, output, running } = shells[shell];
  const { filter: termFilter, filtering } = shells[shell];
  const frame = React.useMemo(
    () =>
      shells[shell].job ? shellFrame(output) : { text: output, cursor: 0 },
    [output, shells[shell].job],
  );
  const shown = React.useMemo(
    () => transcript(frame.text, filtering ? termFilter : ''),
    [frame.text, filtering, termFilter],
  );
  const patchShell = (data: Partial<ReturnType<typeof newShell>>) =>
    setShells(old => old.map((v, i) => (i === shell ? { ...v, ...data } : v)));
  const newChat = () => ({
    question: '',
    history: [] as ChatTurn[],
    thinking: false,
    attach: '',
    files: [] as Attachment[],
    providerId: '',
    error: '',
  });
  const [chats, setChats] = useState([newChat()]);
  const [chat, setChat] = useState(0);
  const {
    question,
    history,
    thinking,
    attach,
    files: uploads,
    providerId,
    error: chatError,
  } = chats[chat];
  const patch = (data: Partial<ReturnType<typeof newChat>>) =>
    setChats(old => old.map((v, i) => (i === chat ? { ...v, ...data } : v)));
  const [menu, setMenu] = useState<'add' | 'model' | null>(null);
  const [caret, setCaret] = useState(0);
  const [pack, setPack] = useState<Pack>();
  useEffect(() => {
    store
      ?.getPreference?.('codePack')
      ?.then((v: string) => {
        if (v) setPack(parsePack(v));
      })
      .catch(() => {});
  }, []);
  const include = (v: boolean) =>
    patch({ attach: v ? runFile?.path || active : '' });
  const [events, log] = useState<string[]>([]),
    [saving, saveBusy] = useState(false);
  const [line, setLine] = useState(1);
  const [find, setFind] = useState(''),
    [position, locate] = useState(0);
  const input = useRef<TextInput>(null),
    sequence = useRef(0);
  const current = tabs.find(t => t.path === active),
    compact = width < 640;
  const text = current?.text || '';
  const language = React.useMemo(
    () => analyse(active, text, pack),
    [active, text, pack],
  );
  const completion = React.useMemo(
    () => complete(text, caret, language.words),
    [text, caret, language.words],
  );
  const lines = React.useMemo(() => sourceLines(text), [text]);
  const location = lines.at(caret);
  const followLog = useRef(true);
  const followAgent = useRef(true);
  const nearBottom = (event: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    return contentSize.height - contentOffset.y - layoutMeasurement.height < 36;
  };
  useEffect(() => {
    followLog.current = true;
  }, [shell, tool]);
  useEffect(() => {
    followAgent.current = true;
  }, [chat]);
  const blocks = React.useMemo(
    () =>
      history.map(h =>
        h.role === 'user'
          ? [{ body: h.text, language: undefined }]
          : answerParts(h.text),
      ),
    [history],
  );

  const [diagnostic, diagnose] = useState('');
  const ext = active.split('.').pop()?.toLowerCase() || '';
  const runtime: Record<string, string> = {
    py: 'python3 -u',
    js: 'node',
    mjs: 'node',
    cjs: 'node',
    rb: 'ruby',
    swift: 'swift',
    sh: 'sh',
    zsh: 'zsh',
    go: 'go run',
  };
  useEffect(() => {
    diagnose('');
    if (
      !saveRef ||
      !['py', 'js', 'cjs', 'mjs'].includes(ext) ||
      text.length > 60000 ||
      current?.pages
    )
      return;
    let live = true;
    const timer = setTimeout(
      () =>
        store
          .checkSource?.(text, ext)
          .then((v: string) => {
            if (live) diagnose(v);
          })
          .catch(() => {}),
      550,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [saveRef, text, active, ext, store, current?.pages]);
  const issue = current?.pages ? '' : diagnostic || language.issue;
  useEffect(() => {
    if (!saveRef || !current || text.length > 60000) return;
    const timer = setTimeout(
      () =>
        store.paintCode?.(
          text,
          language.tokens.map(t => [
            t.start,
            t.end,
            parseInt(p[t.colour].slice(1), 16),
          ]),
        ),
      80,
    );
    return () => clearTimeout(timer);
  }, [saveRef, language, p, text, active, files, width, store]);
  const change = (value: string) =>
    setTabs(old =>
      old.map(t => (t.path === active ? { ...t, text: value } : t)),
    );
  const [focusLayout, restoreLayout] = useState<{
    files: boolean;
    agent: boolean;
    dock: boolean;
  } | null>(null);
  const toggleFocus = () => {
    if (focusLayout) {
      showFiles(focusLayout.files);
      showAgent(focusLayout.agent);
      expand(focusLayout.dock);
      restoreLayout(null);
    } else {
      restoreLayout({ files, agent: agentVisible, dock: expanded });
      showFiles(false);
      showAgent(false);
      expand(false);
    }
  };
  const side = files && (!compact || !current);
  const [agentVisible, showAgent] = useState(true);
  const [pinned, pin] = useState('');
  const [outline, toggleOutline] = useState(false);
  const [searching, showSearch] = useState(false);
  const [rightFocus, focusRight] = useState(false);
  const secondary = tabs.find(t => t.path === pinned && pinned !== active);
  const pair = !!secondary && width >= 780;
  const split = agentVisible && width >= (pair ? 1320 : 880) && height >= 460;
  const right = pair && rightFocus ? secondary : undefined;
  const runFile = right || current;
  const runExt = runFile?.path.split('.').pop()?.toLowerCase() || '';
  const symbols = React.useMemo(
    () =>
      text.length > 60000
        ? []
        : Array.from(
            text.matchAll(
              /^\s*(?:(?:export|async|public|private|static)\s+)*(?:def|class|function|func|struct|enum|interface|type|fn|const)\s+([a-zA-Z_$][\w$]*)/gm,
            ),
          ).map(m => ({
            name: m[1],
            offset: m.index! + m[0].lastIndexOf(m[1]),
          })),
    [text],
  );
  useEffect(() => {
    if (!pair || !secondary || secondary.text.length > 60000 || !saveRef)
      return;
    const timer = setTimeout(
      () =>
        store.paintCode?.(
          secondary.text,
          analyse(secondary.path, secondary.text, pack).tokens.map(t => [
            t.start,
            t.end,
            parseInt(p[t.colour].slice(1), 16),
          ]),
        ),
      100,
    );
    return () => clearTimeout(timer);
  }, [pair, secondary, pack, p, store, saveRef]);
  const event = (label: string) =>
    log(prev =>
      [new Date().toLocaleTimeString() + '   ' + label, ...prev].slice(0, 80),
    );
  const report = (e: unknown) =>
    fail(e instanceof Error ? e.message : 'Operation failed.');
  const changed = tabs.some(t => t.text !== t.original);
  useEffect(() => {
    dirty(changed);
  }, [changed]);
  useEffect(() => {
    if (!workspace) return;
    let live = true;
    list([]);
    store
      .listWorkspaceFiles(workspace, '')
      .then((rows: FileRow[]) => {
        if (live) list(rows);
      })
      .catch((e: unknown) => {
        if (live) report(e);
      });
    return () => {
      live = false;
    };
  }, [workspace, revision]);
  async function open(path: string, force = false, page = 0) {
    const request = ++sequence.current;
    fail('');
    include(false);
    setFind('');
    locate(0);
    setLine(1);
    setCaret(0);
    try {
      if (force || !tabs.some(t => t.path === path)) {
        let text: string, pages: number | undefined;
        try {
          if (
            (entries.find(e => e.path === path)?.size || 0) > 8388608 ||
            page > 0
          )
            throw Error('8 MiB');
          text = await store.readWorkspaceFile(workspace, path);
        } catch (err) {
          if (!String(err).includes('8 MiB')) throw err;
          const data = await store.readCodePage(workspace, path, page);
          text = data.text;
          pages = data.pages;
        }
        if (request !== sequence.current) return;
        if (typeof text !== 'string' || text.includes('\0'))
          throw Error('Choose a UTF-8 source file.');
        setTabs(old => [
          ...old.filter(t => t.path !== path),
          { path, text, original: text, page, pages },
        ]);
      }
      if (path === pinned) pin(active);
      focusRight(false);
      select(path);
      if (compact) showFiles(false);
    } catch (e) {
      report(e);
    }
  }
  useEffect(() => {
    if (previewPath && workspace) {
      cd(previewPath.split('/').slice(0, -1).join('/'));
      void open(previewPath);
      consume();
    }
  }, [previewPath, workspace]);
  async function save(fresh = false, target = right || current) {
    if (saving || (!fresh && !target)) return;
    const path = fresh
      ? [directory, name.trim()].filter(Boolean).join('/')
      : target!.path;
    if (fresh && (!name.trim() || /^[.]|[/:]/.test(name)))
      return fail('Enter a filename such as main.py.');
    fail('');
    saveBusy(true);
    try {
      const text = fresh ? '' : target!.text;
      await store.saveCodeFile(
        workspace,
        path,
        fresh ? null : target!.original,
        text,
      );
      if (fresh) {
        create(false);
        rename('');
        reload(n => n + 1);
        await open(path);
      } else
        setTabs(old =>
          old.map(t => (t.path === path ? { ...t, original: text } : t)),
        );
      event((fresh ? 'Created ' : 'Saved ') + path);
    } catch (e) {
      report(e);
    } finally {
      saveBusy(false);
    }
  }
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = () => {
      if ((right || current)?.text !== (right || current)?.original)
        void save();
    };
    return () => {
      saveRef.current = null;
    };
  });
  async function close(tab: BufferTab) {
    if (
      tab.original !== tab.text &&
      !(await confirm('Discard unsaved edits?', tab.path, 'Discard'))
    )
      return;
    if (tab.path === pinned) pin('');
    const rest = tabs.filter(t => t.path !== tab.path);
    setTabs(rest);
    if (active === tab.path) {
      select(rest.at(-1)?.path || '');
      include(false);
      if (!rest.length) showFiles(true);
    }
  }
  const sessions = useRef(new Set<string>());
  const alive = useRef(false);
  const opening = useRef(new Set<number>());
  const job = shells[shell].job;
  useEffect(() => {
    alive.current = true;
    const jobs = sessions.current;
    return () => {
      alive.current = false;
      jobs.forEach(id => store.closeShell(id));
      jobs.clear();
    };
  }, [store]);
  async function connect() {
    if (opening.current.has(shell) || running || job || building.current)
      return;
    opening.current.add(shell);
    try {
      if (
        !fullAccess &&
        !(await confirm(
          'Start interactive zsh?',
          'Commands you type in this session run immediately with your Mac permissions, including outside ' +
            workspace +
            '. Do not enter passwords here. Close the shell when finished.',
          'Start shell',
        ))
      )
        return;
      const id = await store.openShell(workspace);
      if (!alive.current) {
        store.closeShell(id);
        return;
      }
      sessions.current.add(id);
      patchShell({
        job: id,
        output: '',
        command: '',
        history: [],
        filtering: false,
        cursor: -1,
        scratch: '',
      });
    } catch (e) {
      report(e);
    } finally {
      opening.current.delete(shell);
    }
  }
  async function exchange(id: string, value: string) {
    try {
      const result = await store.shellIO(id, value);
      if (!alive.current || !sessions.current.has(id)) return;
      if (result.done) sessions.current.delete(id);
      if (result.text || result.done)
        setShells(old =>
          old.map(v =>
            v.job !== id
              ? v
              : {
                  ...v,
                  job: result.done ? '' : id,
                  command: result.done ? '' : v.command,
                  output: (
                    (result.done
                      ? shellFrame(v.output + result.text).text
                      : v.output + result.text) +
                    (result.done ? '\n[Shell exited]\n' : '')
                  ).slice(-55000),
                },
          ),
        );
    } catch (e) {
      if (sessions.current.delete(id)) {
        store.closeShell(id);
        setShells(old =>
          old.map(v => (v.job === id ? { ...v, job: '', command: '' } : v)),
        );
        report(e);
      }
    }
  }
  useEffect(() => {
    const ids = [job, otherShell === null ? '' : shells[otherShell].job].filter(
      Boolean,
    );
    if (!ids.length) return;
    let busy = false;
    const timer = setInterval(async () => {
      if (!busy) {
        busy = true;
        await Promise.all(ids.map(id => exchange(id, '')));
        busy = false;
      }
    }, 100);
    return () => clearInterval(timer);
  }, [job, otherShell, otherShell === null ? null : shells[otherShell].job]);
  useEffect(() => {
    if (
      !job ||
      !store ||
      !NativeModules.OmiShortcuts ||
      !saveRef ||
      !expanded ||
      tool !== 'Terminal'
    )
      return;
    const listener = new NativeEventEmitter(
      NativeModules.OmiShortcuts,
    ).addListener('OmiTerminalKey', (key: { job: string; input: string }) => {
      if (key.job !== job || !sessions.current.has(job)) return;
      followLog.current = true;
      void exchange(job, key.input);
    });
    return () => listener.remove();
  }, [job, store, saveRef, expanded, tool]);
  useEffect(() => {
    if (job && expanded && tool === 'Terminal' && saveRef) {
      const frameID = requestAnimationFrame(() =>
        terminalInput.current?.focus(),
      );
      return () => cancelAnimationFrame(frameID);
    }
  }, [job, expanded, tool, saveRef]);
  function disconnect() {
    sessions.current.delete(job);
    store.closeShell(job);
    patchShell({
      job: '',
      command: '',
      output: shellFrame(output).text + '\n[Shell closed]\n',
    });
  }
  function submitLine() {
    followLog.current = true;
    if (!job) {
      void execute();
      return;
    }
    if (command.includes('\n') || command.includes('\r')) {
      fail('Send one line at a time.');
      return;
    }
    void exchange(job, command + '\n');
    patchShell({ command: '', filtering: false });
  }
  async function execute(explicit?: string) {
    const cmd = explicit || command.trim();
    if (!cmd || running) return;
    const prefix = output.slice(-9000) + prompt + cmd + '\n';
    patchShell({
      output: prefix,
      filtering: false,
      cursor: -1,
      scratch: '',
      running: true,
      command: '',
      history: [...shells[shell].history, cmd].slice(-50),
    });
    event('Terminal ' + (shell + 1) + ' started');
    try {
      const result = await run(cmd, chunk =>
        patchShell({ output: prefix + chunk }),
      );
      patchShell({
        output: (prefix + result + '\n').slice(-55000),
      });
      event('Terminal ' + (shell + 1) + ' finished');
      reload(r => r + 1);
    } catch (e) {
      patchShell({ output: prefix + String(e) + '\n' });
      event('Terminal stopped');
    } finally {
      patchShell({ running: false });
    }
  }
  const latestTabs = useRef(tabs);
  latestTabs.current = tabs;
  const building = useRef(false);
  async function buildLocal() {
    if (job || running || building.current)
      throw Error('Choose an idle command tab for this build.');
    if (!models.some(m => m.id === 'apple-on-device'))
      throw Error('This local workflow needs Apple Intelligence on this Mac.');
    if (uploads.length || attach)
      throw Error('Detach files first. Local build uses only the named file.');
    const scope = { all: false };
    building.current = true;
    let logText = output;
    patchShell({ running: true, filtering: false });
    try {
      return await localBuild(question, {
        status: message => {
          event(message);
          patch({ error: message });
        },
        read: async path => {
          const tab = latestTabs.current.find(t => t.path === path);
          if (tab && tab.text !== tab.original)
            throw Error('Save your edits to ' + path + ' before starting.');
          return store.readWorkspaceFile(workspace, path);
        },
        generate: prompt => store.localCode(prompt),
        save: async (path, original, next) => {
          const ok = await codeApproval(
            (original === null ? 'Create ' : 'Replace ') + path + '?',
            workspace +
              '\nReview the complete proposed file before saving. Running code can affect files outside the workspace.\n\n' +
              next,
            scope,
          );
          if (!ok || !alive.current) throw Error('Save cancelled.');
          const dirty = () =>
            latestTabs.current.some(
              t => t.path === path && t.original !== t.text,
            );
          if (dirty()) throw Error('Unsaved changes detected.');
          if (!(await store.saveCodeFile(workspace, path, original, next)))
            throw Error('Save failed.');
          setTabs(old =>
            old.some(t => t.path === path && t.original !== t.text)
              ? old
              : [
                  ...old.filter(t => t.path !== path),
                  { path, text: next, original: next },
                ],
          );
          select(path);
          reload(r => r + 1);
          event('Saved ' + path);
        },
        run: async cmd => {
          if (!alive.current) throw Error('Workspace closed.');
          switchTool('Terminal');
          expand(true);
          const prefix = logText.slice(-9000) + prompt + cmd + '\n';
          const result = await run(
            cmd,
            chunk => patchShell({ output: prefix + chunk }),
            scope,
          );
          logText = prefix + result + '\n';
          patchShell({ output: logText });
          return result;
        },
      });
    } finally {
      building.current = false;
      patchShell({ running: false });
    }
  }
  async function assist() {
    if (!question.trim() || thinking) return;
    followAgent.current = true;
    patch({ thinking: true, error: '' });
    const context = tabs.find(t => t.path === attach);
    try {
      if (attach && !context) throw Error('Reattach the closed file.');
      const result = /^\/(build|fix)\b/.test(question.trim())
        ? await buildLocal()
        : await ask(
            question,
            context ? context.path + '\n' + context.text : '',
            providerId,
            uploads,
            history.slice(-6),
          );
      patch({
        error: '',
        question: '',
        files: [],
        attach: '',
        history: [
          ...history,
          { role: 'user' as const, text: question },
          { role: 'assistant' as const, text: result },
        ].slice(-40),
      });
      event('Code session ' + (chat + 1) + ' finished');
      reload(r => r + 1);
    } catch (e) {
      patch({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      patch({ thinking: false });
    }
  }
  async function addFiles() {
    try {
      const selected: Attachment[] = await store.selectAttachments();
      patch({
        files: [
          ...new Map([...uploads, ...selected].map(f => [f.path, f])).values(),
        ].slice(0, 6),
      });
    } catch (e) {
      report(e);
    }
  }
  async function install() {
    try {
      const [file] = await store.selectAttachments();
      if (!file) return;
      if (!file.name.endsWith('.json'))
        throw Error('Choose a JSON language pack.');
      const [data] = await store.readAttachments([file.path]);
      const next = parsePack(data.text);
      if (
        !(await confirm(
          'Install .' + next.extension + ' keywords?',
          next.keywords.length +
            ' keywords for highlighting and completion. Replaces the previous custom pack. No executable code.',
          'Install',
        ))
      )
        return;
      await store.setPreference('codePack', JSON.stringify(next));
      setPack(next);
      event('Installed .' + next.extension + ' keywords');
    } catch (e) {
      report(e);
    }
  }
  const row = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  };
  const field = {
    color: p.text,
    backgroundColor: p.panel,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    fontSize: 13,
  };
  const btn = (
    label: string,
    action: () => void,
    on = false,
    disabled = false,
    id = label,
  ) => (
    <Pressable
      key={id}
      accessibilityLabel={id}
      accessibilityRole="button"
      disabled={disabled}
      onPress={action}
      style={({ pressed }) => ({
        paddingVertical: 6,
        paddingHorizontal: 7,
        borderRadius: 5,
        opacity: disabled ? 0.45 : 1,
        backgroundColor: pressed ? p.hover : on ? p.elevated : 'transparent',
      })}
    >
      <Text
        numberOfLines={1}
        style={{
          fontSize: 12,
          fontWeight: '600',
          color: on ? p.accent : p.secondary,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const visibleLines = React.useMemo(
    () => (job && !filtering ? shown.lastIndexOf('\n') : null),
    [job, filtering, shown],
  );
  const livePrompt = visibleLines === null ? '' : shown.slice(visibleLines + 1);
  const bodyText =
    visibleLines === null
      ? shown.replace(/\n$/, '')
      : shown.slice(0, visibleLines + 1).trimEnd();
  const logOutput = React.useMemo(
    () => (bodyText ? renderLog(bodyText) : null),
    [bodyText, p],
  );
  function renderLog(content: string) {
    return (
      <Text selectable style={termFont}>
        {content
          .split(
            /(^[^\n]{0,60}(?:Error:|error:|Exit code [1-9]|Timed out)[^\n]*|^Exit code 0$|\bnpm error\b)/gm,
          )
          .map((item, i) =>
            i % 2 ? (
              <Text
                key={i}
                style={{
                  color: item === 'Exit code 0' ? p.mint : p.accent,
                  fontWeight: '600',
                }}
              >
                {item}
              </Text>
            ) : (
              item
            ),
          )}
      </Text>
    );
  }
  const mark = (width: number) => (
    <Image
      accessible={false}
      resizeMode="contain"
      tintColor={p.text}
      style={{ width, height: (width * 256) / 480 }}
      source={require('../assets/omi-code-mark.png')}
    />
  );
  const logo = mark(78);
  const focusConsole = () =>
    requestAnimationFrame(() => terminalInput.current?.focus());
  const dockAction = (
    icon: 'plus' | 'sidebar' | 'more' | 'close' | 'arrowUp' | 'resize',
    label: string,
    action: () => void,
    active = false,
    disabled = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={action}
      style={({ pressed }) => ({
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        opacity: disabled ? 0.42 : 1,
        backgroundColor: pressed
          ? p.hover
          : active
          ? p.elevated
          : 'transparent',
      })}
    >
      {icon === 'resize' ? (
        <View
          style={{
            width: 14,
            height: 12,
            borderRadius: 2,
            borderWidth: 1.4,
            borderColor: active ? p.accent : p.secondary,
            justifyContent: active ? 'flex-end' : 'flex-start',
          }}
        >
          <View
            style={{
              height: 2,
              margin: 1,
              backgroundColor: active ? p.accent : p.secondary,
            }}
          />
        </View>
      ) : (
        <OmiIcon
          name={icon}
          size={16}
          color={active ? p.accent : p.secondary}
        />
      )}
    </Pressable>
  );
  const newDocument = () => {
    create(true);
    showFiles(true);
    if (compact) select('');
  };
  if (!workspace)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {logo}
        <Text style={{ color: p.text, fontSize: 25, fontWeight: '600' }}>
          Welcome to Omi Code
        </Text>
        <Text style={{ color: p.secondary }}>
          Choose a project to edit files, run commands and ask Omi.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open folder…"
          onPress={choose}
          style={({ pressed }) => ({
            borderRadius: 7,
            backgroundColor: pressed ? '#4137a4' : '#5840cc',
            paddingHorizontal: 25,
            paddingVertical: 10,
          })}
        >
          <Text style={{ fontWeight: '600', color: '#fff' }}>Open folder…</Text>
        </Pressable>
      </View>
    );
  const assistant = (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        padding: 8,
        gap: 5,
        backgroundColor: p.sidebar,
        borderLeftWidth: 1,
        borderColor: p.line,
      }}
    >
      <View
        style={[
          row,
          { borderBottomWidth: 1, borderColor: p.line, paddingBottom: 6 },
        ]}
      >
        <Text
          numberOfLines={1}
          style={{ flex: 1, color: p.text, fontWeight: '600', fontSize: 13 }}
        >
          Agent
        </Text>
        {chats.length > 1 &&
          chats.map((c, i) =>
            btn(
              (c.thinking ? '● ' : '') + (i + 1),
              () => {
                setChat(i);
                setMenu(null);
              },
              chat === i,
              false,
              'Code chat ' + (i + 1),
            ),
          )}
        {split && btn('×', () => showAgent(false), false, false, 'Close agent')}
      </View>

      <ScrollView
        ref={messages}
        scrollEventThrottle={80}
        onScroll={e => {
          followAgent.current = nearBottom(e);
        }}
        onContentSizeChange={() =>
          followAgent.current &&
          messages.current?.scrollToEnd({ animated: false })
        }
        key={chat}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'flex-end',
          paddingBottom: 8,
        }}
      >
        {!history.length && !thinking && (
          <View
            style={{
              flexGrow: 1,
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 12,
              gap: 8,
            }}
          >
            {mark(56)}
            <Text
              style={{
                color: p.text,
                fontSize: 18,
                fontWeight: '500',
                letterSpacing: -0.4,
                marginTop: 7,
              }}
            >
              Omi Agent
            </Text>
            <Text style={{ color: p.secondary, fontSize: 13 }}>
              What would you like to build?
            </Text>
          </View>
        )}
        {history.map((h, i) => (
          <View
            key={i}
            style={{
              borderRadius: 10,
              backgroundColor: h.role === 'user' ? p.elevated : p.sidebar,
              borderLeftWidth: 2,
              borderLeftColor: h.role === 'user' ? p.blue : p.purple,
              padding: 12,
              marginBottom: 6,
            }}
          >
            <Text
              style={{
                color: p.secondary,
                fontWeight: '700',
                fontSize: 11,
                marginBottom: 6,
              }}
            >
              {h.role === 'user' ? 'YOU' : '✦  OMI'}
            </Text>
            {blocks[i].map(({ language, body }, n) => {
              const key = chat + '-' + i + '-' + n;
              return language ? (
                <View
                  key={key}
                  style={{
                    borderRadius: 10,
                    borderColor: p.line,
                    borderWidth: 1,
                    backgroundColor: p.panel,
                    overflow: 'hidden',
                    marginVertical: 7,
                  }}
                >
                  <View
                    style={[
                      row,
                      { backgroundColor: p.elevated, paddingHorizontal: 9 },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: p.secondary,
                        fontSize: 11,
                        fontWeight: '600',
                      }}
                    >
                      {language}
                    </Text>
                    {btn(
                      copied === key ? '✓ Copied' : 'Copy',
                      () => copyValue(body, key),
                      false,
                      false,
                      'Copy code ' + key,
                    )}
                  </View>
                  <ScrollView horizontal>
                    <Text
                      selectable
                      style={[termFont, { padding: 10, lineHeight: 19 }]}
                    >
                      {body}
                    </Text>
                  </ScrollView>
                </View>
              ) : (
                <Text
                  key={key}
                  selectable
                  style={{ fontSize: 13, lineHeight: 20, color: p.text }}
                >
                  {body}
                </Text>
              );
            })}
          </View>
        ))}
        {!!chatError && !thinking && (
          <Text selectable style={{ color: p.accent }}>
            {chatError}
          </Text>
        )}
        {thinking && (
          <View
            style={[
              row,
              {
                padding: 12,
                backgroundColor: p.panel,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: p.line,
              },
            ]}
          >
            <Text style={{ color: p.mint }}>●</Text>
            <Text
              accessibilityLiveRegion="polite"
              style={{ color: p.text, flex: 1, fontSize: 13 }}
            >
              {chatError || 'Working on chat ' + (chat + 1) + '…'}
            </Text>
          </View>
        )}
      </ScrollView>
      {menu === 'model' && (
        <ScrollView
          style={{
            maxHeight: Math.min(176, height * 0.28),
            flexGrow: 0,
            backgroundColor: p.panel,
            borderRadius: 8,
          }}
        >
          {models.map(m =>
            btn(
              m.label,
              () => {
                patch({ providerId: m.id });
                setMenu(null);
              },
              providerId ? providerId === m.id : model === m.label,
              false,
              'Use ' + m.label,
            ),
          )}
        </ScrollView>
      )}
      {!!uploads.length && (
        <ScrollView horizontal style={{ maxHeight: 32 }}>
          {uploads.map(f =>
            btn(
              f.name + ' ×',
              () => patch({ files: uploads.filter(v => v.path !== f.path) }),
              true,
              thinking,
              f.path,
            ),
          )}
        </ScrollView>
      )}
      <View
        style={{
          backgroundColor: p.panel,
          borderWidth: 1,
          borderColor: thinking || question ? p.purple : p.line,
          borderRadius: 13,
          padding: 6,
          shadowColor: p.purple,
          shadowOpacity: 0.09,
          shadowRadius: 10,
        }}
      >
        <View
          style={[
            row,
            {
              padding: 1,
              backgroundColor: p.panel,
            },
          ]}
        >
          <TextInput
            style={[
              field,
              {
                flex: 1,
                minHeight: split ? 58 : 44,
                maxHeight: 94,
                textAlignVertical: 'top',
              },
            ]}
            accessibilityLabel="Code prompt"
            editable={!thinking}
            multiline
            blurOnSubmit={false}
            onFocus={() => setMenu(null)}
            placeholder="Describe a coding task…"
            placeholderTextColor={p.muted}
            value={question}
            onChangeText={v => patch({ question: v })}
          />
        </View>
        {menu === 'add' && (
          <View
            style={{
              borderTopWidth: 1,
              borderColor: p.line,
              paddingVertical: 4,
            }}
          >
            {chats.length < 5 &&
              btn(
                'New chat',
                () => {
                  setChat(chats.length);
                  setChats(old => [...old, newChat()]);
                  setMenu(null);
                },
                false,
                false,
                'New code chat',
              )}
            {btn(
              'Files and images',
              () => {
                setMenu(null);
                addFiles();
              },
              false,
              thinking || uploads.length >= 6,
              'Attach files and images',
            )}
            {current &&
              !attach &&
              btn(
                'Current editor file',
                () => {
                  include(true);
                  setMenu(null);
                },
                false,
                thinking,
                '+ Attach file',
              )}
          </View>
        )}
        {!!attach &&
          btn(
            attach.split('/').pop() + '  ×',
            () => include(false),
            true,
            thinking,
            'Detach file',
          )}
        <View style={[row, { gap: 3 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to Agent"
            accessibilityState={{ expanded: menu === 'add' }}
            onPress={() => setMenu(menu === 'add' ? null : 'add')}
            style={({ pressed }) => ({
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed || menu === 'add' ? p.hover : p.elevated,
            })}
          >
            <Text style={{ fontSize: 19, color: p.text }}>
              {menu === 'add' ? '×' : '+'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose coding model"
            accessibilityState={{
              expanded: menu === 'model',
              disabled: thinking,
            }}
            disabled={thinking}
            onPress={() => setMenu(menu === 'model' ? null : 'model')}
            style={({ pressed }) => [
              row,
              {
                flex: 1,
                minWidth: 0,
                height: 30,
                paddingHorizontal: 5,
                borderRadius: 7,
                backgroundColor:
                  pressed || menu === 'model' ? p.hover : 'transparent',
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: p.text,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              {(models.find(v => v.id === providerId)?.label || model).replace(
                / · default$/,
                '',
              )}
            </Text>
            <Text style={{ color: p.secondary }}>
              {menu === 'model' ? '⌃' : '⌄'}
            </Text>
          </Pressable>
          {btn(
            fullAccess ? 'Full Access ✓' : 'Approve',
            () => {
              setMenu(null);
              toggleAccess();
            },
            fullAccess,
            false,
            fullAccess ? 'Return to approval prompts' : 'Request Full Access',
          )}
          <Pressable
            accessibilityLabel="Send coding task"
            accessibilityRole="button"
            disabled={thinking || !question.trim()}
            onPress={() => {
              setMenu(null);
              void assist();
            }}
            style={({ pressed }) => ({
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor:
                thinking || !question.trim() ? p.elevated : p.text,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: thinking || !question.trim() ? p.secondary : p.panel,
              }}
            >
              ↑
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
  return (
    <View
      style={{ flex: 1, minHeight: 0 }}
      onLayout={e => {
        size(e.nativeEvent.layout.width);
        tall(e.nativeEvent.layout.height);
      }}
    >
      <View
        style={[row, { padding: 6, borderBottomWidth: 1, borderColor: p.line }]}
      >
        {btn(
          'Files',
          () => {
            if (compact && current) {
              select('');
              showFiles(true);
            } else showFiles(!files);
          },
          side,
        )}
        <Text
          numberOfLines={1}
          style={{ flex: 1, color: p.text, fontWeight: '600' }}
        >
          {workspace.split('/').pop()}
        </Text>
        {runFile &&
          Object.hasOwn(runtime, runExt) &&
          !compact &&
          btn(
            '▶ Run',
            () => {
              expand(true);
              switchTool('Terminal');
              void execute(
                runtime[runExt] +
                  " './" +
                  runFile.path.replaceAll("'", "'\\''") +
                  "'",
              );
            },
            true,
            !!job || running || runFile.text !== runFile.original,
            'Run saved file',
          )}
        {btn('Plugins', install, false, false, 'Install JSON language pack')}
        {btn('New file', newDocument)}
        {!compact &&
          btn(
            focusLayout ? 'Restore layout' : 'Focus',
            toggleFocus,
            !!focusLayout,
            false,
            'Toggle editor focus',
          )}
        {!compact &&
          btn(
            'Agent',
            () => {
              if (width < (pair ? 1320 : 880) || height < 460) {
                switchTool('Assistant');
                expand(true);
              } else showAgent(!agentVisible);
            },
            split,
            false,
            'Toggle agent',
          )}
        {btn(
          'Save  ⌘S',
          () => save(),
          true,
          !(right || current) ||
            (right || current)?.text === (right || current)?.original ||
            saving,
          'Save',
        )}
      </View>
      {!!error && (
        <Pressable onPress={() => fail('')}>
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: p.text, backgroundColor: p.elevated, padding: 8 }}
          >
            {error} ×
          </Text>
        </Pressable>
      )}
      <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
        {side && (
          <View
            style={{
              width: compact ? '100%' : Math.min(218, width * 0.195),
              borderRightWidth: 1,
              borderColor: p.line,
              backgroundColor: p.sidebar,
              padding: 7,
              gap: 6,
            }}
          >
            <View style={row}>
              <Text
                style={{
                  flex: 1,
                  fontSize: 11,
                  letterSpacing: 1,
                  color: p.secondary,
                  paddingLeft: 6,
                }}
              >
                Explorer
              </Text>
              {btn('+', newDocument, false, false, 'New explorer file')}
              <Pressable
                accessibilityLabel="Search explorer"
                accessibilityRole="button"
                onPress={() => {
                  showSearch(!searching);
                  search('');
                }}
                style={{ padding: 5 }}
              >
                <OmiIcon name="search" size={15} color={p.secondary} />
              </Pressable>
              {btn(
                '↻',
                () => reload(r => r + 1),
                false,
                false,
                'Refresh files',
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select project root"
              onPress={() => cd('')}
              style={[
                row,
                { height: 26, paddingLeft: 4, backgroundColor: p.panel },
              ]}
            >
              <OmiIcon name="folder" size={14} color={p.blue} />
              <Text
                numberOfLines={1}
                style={{
                  color: p.text,
                  fontSize: 12,
                  fontWeight: '700',
                  flex: 1,
                }}
              >
                {workspace.split('/').pop()}
              </Text>
            </Pressable>
            {creating && (
              <Text style={{ color: p.muted, fontSize: 11 }}>
                Create in {directory || 'project root'}
              </Text>
            )}
            {creating ? (
              <View style={row}>
                <TextInput
                  autoFocus
                  accessibilityLabel="New filename"
                  value={name}
                  onChangeText={rename}
                  style={[field, { flex: 1 }]}
                  placeholder="main.py"
                  placeholderTextColor={p.muted}
                  onSubmitEditing={() => save(true)}
                />
                {btn('+', () => save(true), true, saving, 'Create file')}
                {btn('×', () => create(false), false, false, 'Cancel new file')}
              </View>
            ) : null}
            {searching && (
              <TextInput
                autoFocus
                accessibilityLabel="Filter files"
                placeholder="Filter expanded files"
                value={filter}
                onChangeText={search}
                style={field}
                placeholderTextColor={p.muted}
              />
            )}
            <ScrollView style={{ flex: 1 }}>
              <ProjectTree
                root={workspace}
                entries={entries}
                active={active}
                folder={directory}
                choose={cd}
                open={open}
                revision={revision}
                filter={filter}
                reveal={active}
              />
            </ScrollView>
            <Pressable
              accessibilityLabel="Outline"
              accessibilityRole="button"
              accessibilityState={{ expanded: outline }}
              onPress={() => toggleOutline(!outline)}
              style={[
                row,
                { paddingVertical: 9, borderTopWidth: 1, borderColor: p.line },
              ]}
            >
              <OmiIcon
                name={outline ? 'chevronDown' : 'chevronRight'}
                size={12}
                color={p.muted}
              />
              <Text
                style={{ color: p.secondary, fontWeight: '600', fontSize: 11 }}
              >
                OUTLINE {symbols.length}
              </Text>
            </Pressable>
            {outline && (
              <ScrollView style={{ maxHeight: 155 }}>
                {symbols.map(v =>
                  btn(
                    'ƒ   ' + v.name,
                    () => {
                      input.current?.focus();
                      input.current?.setSelection(
                        v.offset,
                        v.offset + v.name.length,
                      );
                    },
                    false,
                    false,
                    'Symbol ' + v.name + ' ' + v.offset,
                  ),
                )}
              </ScrollView>
            )}
          </View>
        )}
        {(!compact || !side) && (
          <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
            <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
              <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                <View
                  style={{
                    height: 36,
                    flexDirection: 'row',
                    backgroundColor: p.sidebar,
                    borderBottomWidth: 1,
                    borderColor: p.line,
                  }}
                >
                  <ScrollView
                    horizontal
                    style={{ flex: 1, height: 36 }}
                    contentContainerStyle={row}
                  >
                    {tabs.map(t => (
                      <View
                        key={t.path}
                        style={[
                          row,
                          {
                            gap: 0,
                            paddingLeft: 6,
                            backgroundColor:
                              active === t.path ? p.app : p.sidebar,
                            borderTopWidth: 2,
                            borderTopColor:
                              active === t.path ? p.blue : 'transparent',
                            borderRightWidth: 1,
                            borderRightColor: p.line,
                          },
                        ]}
                      >
                        <Badge path={t.path} />
                        {btn(
                          (t.text !== t.original ? '● ' : '') +
                            t.path.split('/').pop(),
                          () => open(t.path),
                          active === t.path,
                          false,
                          'Tab ' + t.path,
                        )}
                        {btn(
                          '×',
                          () => close(t),
                          false,
                          saving,
                          'Close ' + t.path,
                        )}
                      </View>
                    ))}
                  </ScrollView>
                  {width >= 780 &&
                    current &&
                    btn(
                      pair ? 'Unsplit' : '◫ Split',
                      () => {
                        if (pair) {
                          pin('');
                          focusRight(false);
                          return;
                        }
                        const other = tabs.find(t => t.path !== active);
                        if (other) pin(other.path);
                        else {
                          pin(active);
                          showFiles(true);
                          fail('Choose a second file to open side by side.');
                        }
                      },
                      !!pinned,
                      false,
                      'Split editor',
                    )}
                </View>
                {current ? (
                  <>
                    <View style={[row, { paddingHorizontal: 8 }]}>
                      <Text
                        style={{ flex: 1, color: p.muted, fontSize: 11 }}
                        numberOfLines={1}
                      >
                        {current.path.split('/').join('   ›   ')}
                      </Text>
                      <TextInput
                        accessibilityLabel="Find in code"
                        style={[field, { width: 95 }]}
                        value={find}
                        onChangeText={v => {
                          setFind(v);
                          locate(0);
                        }}
                        placeholder="Find"
                        placeholderTextColor={p.muted}
                      />
                      {btn(
                        'Next',
                        () => {
                          let i = current.text.indexOf(find, position);
                          if (i < 0) i = current.text.indexOf(find);
                          if (i < 0) return fail('No match');
                          input.current?.focus();
                          input.current?.setSelection(i, i + find.length);
                          locate(i + find.length);
                        },
                        false,
                        !find,
                      )}
                      {btn(
                        'Reload',
                        async () => {
                          if (
                            current.original === current.text ||
                            (await confirm(
                              'Discard edits and reload?',
                              active,
                              'Reload',
                            ))
                          )
                            void open(active, true);
                        },
                        false,
                        saving,
                      )}
                    </View>
                    <TextInput
                      key={active}
                      onFocus={() => focusRight(false)}
                      ref={input}
                      multiline
                      autoCapitalize="none"
                      autoCorrect={false}
                      spellCheck={false}
                      accessibilityLabel="Code editor"
                      editable={!current.pages}
                      onSelectionChange={e => {
                        const n = e.nativeEvent.selection.start;
                        setCaret(n);
                        setLine(lines.at(n).line);
                      }}
                      value={current.text}
                      onChangeText={change}
                      style={[
                        mono,
                        {
                          flex: 1,
                          textAlignVertical: 'top',
                          padding: 12,
                          color: p.text,
                          backgroundColor: p.app,
                        },
                      ]}
                    />
                    {!!current.pages ? (
                      <View style={row}>
                        {btn(
                          '‹',
                          () => open(active, true, current.page! - 1),
                          false,
                          !current.page,
                        )}
                        <Text style={{ color: p.secondary }}>
                          Read only · {(current.page || 0) + 1} /{' '}
                          {current.pages}
                        </Text>
                        {btn(
                          '›',
                          () => open(active, true, current.page! + 1),
                          false,
                          current.page! + 1 >= current.pages,
                        )}
                      </View>
                    ) : (
                      completion.items.length > 0 && (
                        <ScrollView
                          horizontal
                          keyboardShouldPersistTaps="always"
                          style={{ maxHeight: 32 }}
                        >
                          {completion.items.map(w =>
                            btn(
                              w,
                              () => {
                                const next =
                                  caret - completion.prefix.length + w.length;
                                change(
                                  text.slice(
                                    0,
                                    caret - completion.prefix.length,
                                  ) +
                                    w +
                                    text.slice(caret),
                                );
                                setCaret(next);
                                requestAnimationFrame(() => {
                                  input.current?.focus();
                                  input.current?.setSelection(next, next);
                                });
                              },
                              true,
                            ),
                          )}
                        </ScrollView>
                      )
                    )}
                    {!!issue && (
                      <Text
                        numberOfLines={2}
                        style={{ color: p.accent, fontSize: 12 }}
                      >
                        {issue}
                      </Text>
                    )}
                    <Text
                      style={{
                        color: p.secondary,
                        backgroundColor: p.panel,
                        fontSize: 11,
                        padding: 5,
                      }}
                    >
                      Ln {line}, Col {location.column} · {lines.count} lines ·{' '}
                      {ext.toUpperCase() || 'Text'} · UTF-8 ·{' '}
                      {current.original === current.text ? 'Saved' : 'Unsaved'}
                    </Text>
                  </>
                ) : (
                  <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={{
                      flexGrow: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 14,
                    }}
                  >
                    <View style={{ width: '100%', maxWidth: 330 }}>
                      <View
                        style={{
                          alignItems: 'center',
                          gap: 16,
                        }}
                      >
                        {logo}
                        <Text
                          style={{
                            color: p.secondary,
                            fontSize: 21,
                            fontWeight: '500',
                            letterSpacing: -0.5,
                          }}
                        >
                          Omi Code
                        </Text>
                      </View>
                    </View>
                  </ScrollView>
                )}
              </View>
              {pair && secondary && (
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    borderLeftWidth: 1,
                    borderColor: p.outline,
                  }}
                >
                  <View
                    style={[
                      row,
                      {
                        height: 36,
                        backgroundColor: p.sidebar,
                        paddingHorizontal: 7,
                        borderTopWidth: 2,
                        borderColor: rightFocus ? p.blue : p.line,
                      },
                    ]}
                  >
                    <Badge path={secondary.path} />
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: p.text, fontSize: 12 }}
                    >
                      {secondary.original !== secondary.text ? '● ' : ''}
                      {secondary.path.split('/').pop()}
                    </Text>
                    {btn(
                      '⇄',
                      () => open(secondary.path),
                      false,
                      false,
                      'Swap editors',
                    )}
                    {btn(
                      '×',
                      () => {
                        pin('');
                        focusRight(false);
                      },
                      false,
                      false,
                      'Close split',
                    )}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{ color: p.muted, fontSize: 11, padding: 9 }}
                  >
                    {secondary.path.split('/').join('   ›   ')}
                  </Text>
                  <TextInput
                    multiline
                    key={secondary.path}
                    accessibilityLabel="Right code editor"
                    value={secondary.text}
                    editable={!secondary.pages}
                    onFocus={() => focusRight(true)}
                    onChangeText={value =>
                      setTabs(old =>
                        old.map(t =>
                          t.path === secondary.path ? { ...t, text: value } : t,
                        ),
                      )
                    }
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    style={[
                      mono,
                      {
                        flex: 1,
                        textAlignVertical: 'top',
                        padding: 12,
                        color: p.text,
                        backgroundColor: p.app,
                      },
                    ]}
                  />
                  <Text
                    style={{
                      color: p.secondary,
                      backgroundColor: p.panel,
                      fontSize: 11,
                      padding: 5,
                    }}
                  >
                    UTF-8 ·{' '}
                    {secondary.text === secondary.original
                      ? 'Saved'
                      : 'Unsaved'}
                  </Text>
                </View>
              )}
            </View>
            <View
              style={[
                row,
                { borderTopWidth: 1, borderColor: p.line, padding: 4 },
              ]}
            >
              <ScrollView
                horizontal
                style={{ flex: 1, maxHeight: 30 }}
                contentContainerStyle={row}
              >
                {tools
                  .filter(t => !split || t !== 'Assistant')
                  .map(t =>
                    btn(
                      t,
                      () => {
                        switchTool(t);
                        expand(true);
                      },
                      expanded && tool === t,
                    ),
                  )}
              </ScrollView>
              {expanded && tool === 'Terminal' && (
                <View style={[row, { gap: 1, maxWidth: '66%', minWidth: 0 }]}>
                  {dockAction(
                    'plus',
                    'New terminal',
                    () => {
                      addTerminal();
                      focusConsole();
                    },
                    false,
                    shells.length >= 5,
                  )}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator
                    style={{ flexShrink: 1, maxHeight: 30 }}
                    contentContainerStyle={{ alignItems: 'center', gap: 3 }}
                  >
                    {shells.length > 1 &&
                      shells.map((v, i) => (
                        <Pressable
                          key={i}
                          accessibilityRole="button"
                          accessibilityLabel={'Terminal ' + (i + 1)}
                          accessibilityState={{ selected: shell === i }}
                          accessibilityValue={{
                            text: v.job
                              ? 'Interactive zsh'
                              : v.running
                              ? 'Running'
                              : 'Command',
                          }}
                          onPress={() => {
                            activate(i);
                            showOptions(false);
                            focusConsole();
                          }}
                          style={({ pressed }) => [
                            row,
                            {
                              gap: 5,
                              paddingHorizontal: 8,
                              height: 26,
                              borderRadius: 6,
                              backgroundColor: pressed
                                ? p.hover
                                : shell === i
                                ? p.elevated
                                : 'transparent',
                            },
                          ]}
                        >
                          {(v.job || v.running) && (
                            <View
                              style={{
                                height: 6,
                                width: 6,
                                borderRadius: 3,
                                backgroundColor: v.job ? p.mint : p.accent,
                              }}
                            />
                          )}
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '600',
                              color: shell === i ? p.accent : p.secondary,
                            }}
                          >
                            {i + 1}
                          </Text>
                        </Pressable>
                      ))}
                    {store?.openShell &&
                      (job ? (
                        btn(
                          '⌃C',
                          () => exchange(job, '\x03'),
                          false,
                          false,
                          'Interrupt shell',
                        )
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Start interactive shell"
                          disabled={running}
                          onPress={connect}
                          style={({ pressed }) => [
                            row,
                            {
                              gap: 5,
                              height: 26,
                              paddingHorizontal: 7,
                              borderRadius: 6,
                              opacity: running ? 0.5 : 1,
                              backgroundColor: pressed
                                ? p.hover
                                : 'transparent',
                            },
                          ]}
                        >
                          <OmiIcon
                            name="terminal"
                            size={15}
                            color={p.secondary}
                          />
                          <Text style={{ fontSize: 12, color: p.text }}>
                            zsh
                          </Text>
                        </Pressable>
                      ))}
                  </ScrollView>
                  <View
                    style={{
                      width: 1,
                      height: 15,
                      backgroundColor: p.line,
                      marginHorizontal: 4,
                    }}
                  />
                  {dockAction(
                    'sidebar',
                    'Split terminal',
                    () => {
                      if (otherShell !== null) compareShell(null);
                      else if (shells.length > 1)
                        compareShell(shell === 0 ? 1 : 0);
                      else addTerminal(true);
                      focusConsole();
                    },
                    otherShell !== null,
                  )}
                  {dockAction(
                    'more',
                    'Terminal options',
                    () => showOptions(!options),
                    options,
                  )}
                </View>
              )}
              {expanded &&
                dockAction(
                  'resize',
                  'Resize bottom panel',
                  () => enlarge(!largeDock),
                  largeDock,
                )}
              {dockAction(
                expanded ? 'close' : 'arrowUp',
                'Toggle bottom panel',
                () => expand(!expanded),
              )}
            </View>
            {expanded && (
              <View
                style={{
                  height: Math.max(
                    tool === 'Assistant' ? 175 : 108,
                    largeDock
                      ? Math.max(108, height * 0.6 - 48)
                      : Math.min(230, height * 0.3),
                  ),
                  backgroundColor: p.sidebar,
                }}
              >
                {tool === 'Assistant' && !split ? (
                  assistant
                ) : tool === 'Problems' ? (
                  <ScrollView>
                    <Text
                      selectable
                      style={{ padding: 12, color: issue ? p.accent : p.muted }}
                    >
                      {issue
                        ? active + '   ' + issue
                        : 'No diagnostics for the active file.'}
                    </Text>
                  </ScrollView>
                ) : tool === 'Output' ? (
                  <ScrollView style={{ padding: 10 }}>
                    {renderLog(
                      output
                        ? transcript(output, '')
                        : 'No output in this session.',
                    )}
                  </ScrollView>
                ) : tool === 'Activity' ? (
                  <ScrollView>
                    <Text
                      selectable
                      style={{
                        color: p.secondary,
                        padding: 10,
                        lineHeight: 21,
                      }}
                    >
                      {[...events, ...activity].join('\n') ||
                        'No activity yet.'}
                    </Text>
                  </ScrollView>
                ) : (
                  <>
                    {options && (
                      <ScrollView
                        horizontal
                        style={{ maxHeight: 32 }}
                        contentContainerStyle={row}
                      >
                        {job && btn('Close shell', disconnect)}
                        {!job &&
                          !!shells[shell].history.length &&
                          btn(
                            'Last command',
                            () => {
                              recall(1);
                              showOptions(false);
                              terminalInput.current?.focus();
                            },
                            false,
                            running,
                            'Recall last command',
                          )}
                        {job &&
                          btn(
                            '^D',
                            () => exchange(job, '\x04'),
                            false,
                            false,
                            'Send EOF',
                          )}
                        {store?.systemTerminal &&
                          btn(
                            'Terminal ↗',
                            () => store.systemTerminal(workspace).catch(report),
                            false,
                            false,
                            'Open in Apple Terminal',
                          )}
                        {btn(
                          'Clear',
                          () => patchShell({ output: '' }),
                          false,
                          running,
                        )}
                        {btn(
                          'Filter',
                          () => patchShell({ filtering: !filtering }),
                          filtering,
                          false,
                          'Filter output',
                        )}
                        {btn(
                          copied === 'shell' + shell ? '✓ Copied' : 'Copy',
                          () => copyValue(shown, 'shell' + shell),
                          false,
                          !shown,
                          'Copy terminal output',
                        )}
                      </ScrollView>
                    )}
                    {filtering && (
                      <TextInput
                        autoFocus
                        accessibilityLabel="Filter terminal lines"
                        placeholder="Filter output by text…"
                        placeholderTextColor={p.muted}
                        style={field}
                        value={termFilter}
                        onChangeText={v => patchShell({ filter: v })}
                      />
                    )}
                    <View style={{ flex: 1, flexDirection: 'row' }}>
                      <ScrollView
                        key={shell}
                        ref={consoleView}
                        scrollEventThrottle={80}
                        onScroll={e => {
                          followLog.current = nearBottom(e);
                        }}
                        onContentSizeChange={() =>
                          followLog.current &&
                          consoleView.current?.scrollToEnd({ animated: false })
                        }
                        style={{
                          flex: 1,
                          flexBasis: 0,
                          backgroundColor: p.sidebar,
                        }}
                        contentContainerStyle={{
                          paddingHorizontal: 12,
                          paddingTop: 6,
                        }}
                      >
                        {logOutput}
                        {filtering && !shown && renderLog('No matching lines')}
                        <View
                          style={[
                            row,
                            { gap: 0, minHeight: 21, marginBottom: 8 },
                          ]}
                        >
                          <Text
                            numberOfLines={job ? undefined : 1}
                            style={[
                              termFont,
                              { maxWidth: job ? '94%' : '70%' },
                            ]}
                          >
                            {job ? (
                              <>
                                {livePrompt.slice(0, frame.cursor)}
                                <Text
                                  style={{
                                    backgroundColor: p.text,
                                    color: p.sidebar,
                                  }}
                                >
                                  {livePrompt[frame.cursor] || ' '}
                                </Text>
                                {livePrompt.slice(frame.cursor + 1)}
                              </>
                            ) : (
                              prompt
                            )}
                          </Text>
                          <TextInput
                            key={job || 'commands'}
                            testID={job ? 'omi-pty-' + job : 'omi-command-line'}
                            ref={terminalInput}
                            accessibilityLabel="Terminal command"
                            autoCorrect={false}
                            autoCapitalize="none"
                            style={[
                              termFont,
                              {
                                flex: 1,
                                padding: 0,
                                backgroundColor: p.sidebar,
                              },
                            ]}
                            value={command}
                            blurOnSubmit={false}
                            onKeyPress={e => {
                              const key = e.nativeEvent.key;
                              if (key === 'ArrowUp' || key === 'ArrowDown')
                                recall(key === 'ArrowUp' ? 1 : -1);
                            }}
                            onChangeText={v => {
                              if (job) {
                                if (!v) return;
                                if (
                                  /[\x00-\x1f\x7f]/.test(v) ||
                                  v.length > 1024
                                ) {
                                  fail(
                                    'Paste a single line of up to 1,024 characters.',
                                  );
                                  return;
                                }
                                void exchange(job, v);
                              } else patchShell({ command: v, cursor: -1 });
                            }}
                            onSubmitEditing={() => {
                              submitLine();
                              requestAnimationFrame(() =>
                                terminalInput.current?.focus(),
                              );
                            }}
                            placeholder={
                              job
                                ? ''
                                : running
                                ? 'Running…'
                                : 'Enter a command…'
                            }
                            placeholderTextColor={p.muted}
                          />
                          {!job &&
                            !!command.trim() &&
                            btn(
                              'Run',
                              submitLine,
                              true,
                              running,
                              'Run terminal command',
                            )}
                        </View>
                      </ScrollView>
                      {otherShell !== null && (
                        <View
                          style={{
                            flex: 1,
                            flexBasis: 0,
                            borderLeftWidth: 1,
                            borderColor: p.line,
                            paddingHorizontal: 9,
                          }}
                        >
                          {btn(
                            '›_ zsh ' + (otherShell + 1) + '   ·   Switch here',
                            () => activate(otherShell),
                            false,
                            false,
                            'Activate split terminal',
                          )}
                          <ScrollView
                            ref={secondConsole}
                            onContentSizeChange={() =>
                              secondConsole.current?.scrollToEnd({
                                animated: false,
                              })
                            }
                          >
                            {renderLog(
                              transcript(shells[otherShell].output, '') ||
                                prompt,
                            )}
                          </ScrollView>
                        </View>
                      )}
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        )}
        {split && (
          <View
            style={{
              width: Math.min(340, width * 0.28),
              backgroundColor: p.sidebar,
            }}
          >
            {assistant}
          </View>
        )}
      </View>
    </View>
  );
}
