import React, {useEffect, useMemo, useState} from 'react';
import {NativeEventEmitter, NativeModules, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {SurfaceButton, usePalette} from './DesktopUI';
import {askProvider, isFreeLocalProvider, type ProviderConfig, type ChatTurn} from '../models';

type Tool = 'worlds' | 'detective' | 'desk' | 'live';
type Row = Record<string, string>;
type Booking = {name: string; service: string; time: string; day: string};
const sampleCSV = 'date,channel,visitors,orders,revenue\n2026-12-10,Search,420,31,1860\n2026-12-10,Social,260,18,920\n2026-12-11,Search,510,42,2520\n2026-12-11,Email,190,24,1440\n2026-12-12,Social,340,22,1210\n2026-12-12,Email,230,29,1740\n2026-12-13,Search,560,47,2820\n2026-12-13,Social,390,28,1540';
const starters = [
  {character: 'A tiny astronomer', setting: 'a lighthouse above a sea of clouds'},
  {character: 'Mira and her clockwork fox', setting: 'a midnight train that forgot its destination'},
  {character: 'A shy dragon', setting: 'a city where everyone speaks in music'},
];
const slots = ['10:00 AM', '11:30 AM', '1:00 PM', '2:30 PM', '4:00 PM'];

export function StudioScreen({workspace, providers, computerAccessMode = 'ask-sensitive', desktopEngine = 'omi', desktopEngineReady = false, onSetupDesktopControl = async () => false, onChooseWorkspace, onOpenChat, onOpenSkyConfirm, onDesktopActionConfirm = async () => false}: {
  workspace: string; providers: ProviderConfig[]; computerAccessMode?: 'ask-every-time' | 'ask-sensitive' | 'full-access'; desktopEngine?: 'omi' | 'flow'; desktopEngineReady?: boolean; onSetupDesktopControl?: () => Promise<boolean>; onChooseWorkspace: () => void; onOpenChat: (prompt: string) => void;
  onOpenSkyConfirm: (description: string) => Promise<boolean>;
  onDesktopActionConfirm?: (description: string) => Promise<boolean>;
}) {
  const p = usePalette();
  const [tool, setTool] = useState<Tool>('worlds');
  const [character, setCharacter] = useState('Mira, a curious little stargazer');
  const [setting, setSetting] = useState('an old observatory above the clouds');
  const [story, setStory] = useState<string[]>([]);
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyError, setStoryError] = useState('');
  const [idea, setIdea] = useState('');
  const [csv, setCsv] = useState(sampleCSV);
  const [csvName, setCsvName] = useState('Sample shop data');
  const [csvError, setCsvError] = useState('');
  const [reportSaved, setReportSaved] = useState('');
  const [customer, setCustomer] = useState('');
  const [service, setService] = useState('Consultation');
  const [slot, setSlot] = useState('11:30 AM');
  const [pending, setPending] = useState<Booking | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [livePrompt, setLivePrompt] = useState('');
  const [openSkyReady, setOpenSkyReady] = useState(false);
  const [openSkyBusy, setOpenSkyBusy] = useState(false);
  const [openSkyStatus, setOpenSkyStatus] = useState('');
  const [openSkyAnswer, setOpenSkyAnswer] = useState('');
  const [openSkyError, setOpenSkyError] = useState('');
  const [openSkySteps, setOpenSkySteps] = useState<string[]>([]);

  useEffect(() => {
    NativeModules.OmiSecureStore?.getPreference?.('studioBookings')
      .then((value: string | null) => { if (value) setBookings(JSON.parse(value)); }).catch(() => {});
  }, []);

  const parsed = useMemo(() => parseCSV(csv), [csv]);
  const analytics = useMemo(() => summarize(parsed.rows), [parsed.rows]);
  const localProvider = providers.find(provider => isFreeLocalProvider(provider)
    && /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(provider.baseUrl));
  const openSkyProvider = providers.find(provider => isFreeLocalProvider(provider)
    && /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(provider.baseUrl)
    && /(?:vision|qwen3\.5|qwen2\.5-vl|gemma3|llava|minicpm-v)/i.test(provider.model));

  useEffect(() => { setOpenSkyReady(desktopEngineReady); }, [desktopEngineReady]);

  useEffect(() => {
    const emitter = NativeModules.OmiShortcuts ? new NativeEventEmitter(NativeModules.OmiShortcuts) : null;
    const subscription = emitter?.addListener('OmiOpenSkyEvent', (event: {type?: string; text?: string; answer?: string}) => {
      if (event.type === 'confirm') {
        setOpenSkyStatus('Waiting for your approval…');
        void onDesktopActionConfirm(event.text ?? 'Allow this desktop action?').then(allowed =>
          NativeModules.OmiSecureStore?.respondOpenSkyConfirmation?.(allowed),
        );
      } else if (event.type === 'finished') {
        setOpenSkyAnswer(event.answer || 'Task finished.'); setOpenSkyBusy(false); setOpenSkyStatus('Finished');
      } else if (event.type === 'error') {
        setOpenSkyError(event.text || 'Omi could not complete the task.'); setOpenSkyBusy(false); setOpenSkyStatus('Stopped with an error');
      } else if (event.type === 'status' || event.type === 'tool') {
        setOpenSkyStatus(event.text || 'Omi is working…');
        if (event.text) setOpenSkySteps(current => [...current.slice(-7), event.text!]);
      } else if (event.type === 'say' && event.text) {
        setOpenSkySteps(current => [...current.slice(-7), event.text!]);
      }
    });
    return () => subscription?.remove();
  }, [onDesktopActionConfirm]);
  const generateScene = async (direction = '') => {
    setStoryBusy(true);
    setStoryError('');
    try {
      const n = story.length;
      const fallback = n === 0
        ? `${character} stepped into ${setting}. A brass telescope clicked by itself, and a constellation appeared where the ceiling should have been. On its rim, a note read: “Choose what you are brave enough to discover.”`
        : direction.trim()
          ? `${direction.trim()} — ${character} followed that idea into the next part of ${setting}. A small clue glimmered nearby, and the world seemed to make room for one more surprising possibility.`
          : `${character} chose a new path through ${setting}. The next doorway opened onto a quiet, glowing place, where a helpful stranger offered one curious clue.`;
      let scene = fallback;
      if (localProvider) {
        const turns: ChatTurn[] = [{role: 'user', text: `Continue this family-friendly story. Character: ${character}. Setting: ${setting}. Previous scenes: ${story.join('\n\n') || '(opening scene)'}. Next choice or idea: ${direction || '(begin the story)'}. Write one vivid scene in 70–110 words, preserve established facts, and end with a gentle hook. Return only story prose.`}];
        try { scene = (await askProvider(localProvider, turns, '', 'Ask')).trim() || fallback; }
        catch { setStoryError('The local model is unavailable, so Omi used the offline story demo.'); }
      }
      setStory(current => [...current, scene]); setIdea('');
    } finally { setStoryBusy(false); }
  };
  const loadCSV = async () => {
    setCsvError(''); setReportSaved('');
    try {
      const picked = await NativeModules.OmiSecureStore?.selectAttachments?.();
      if (!picked?.length) return;
      const item = picked.find((entry: {name: string}) => entry.name.toLowerCase().endsWith('.csv'));
      if (!item) throw new Error('Choose a CSV file.');
      const contents = await NativeModules.OmiSecureStore?.readAttachments?.([item.path]);
      const text = contents?.[0]?.text;
      if (typeof text !== 'string' || text.length > 500_000) throw new Error('Could not read this CSV (maximum 500 KB).');
      const result = parseCSV(text);
      if (result.error) throw new Error(result.error);
      setCsv(text); setCsvName(item.name);
    } catch (error) { setCsvError(error instanceof Error ? error.message : 'Could not open the CSV.'); }
  };
  const saveReport = async () => {
    setCsvError(''); setReportSaved('');
    if (!workspace) { onChooseWorkspace(); return; }
    const report = `# Data Detective report\n\nSource: ${csvName}\nRows analyzed: ${analytics.count}\n\n## Findings\n\n${analytics.findings.map(x => `- ${x}`).join('\n')}\n\n## Caveats\n\nThis report was calculated locally from the rows present in the CSV. It does not infer causation, validate data collection, or use a hosted AI model. Blank/non-numeric values are excluded from numeric totals.\n`;
    try {
      const path = await NativeModules.OmiSecureStore?.createWorkspaceFile?.(workspace, 'data-detective-report.md', report);
      if (!path) throw new Error('Could not save the report.');
      setReportSaved(path);
    } catch (error) { setCsvError(error instanceof Error ? error.message : 'Could not save the report.'); }
  };
  const prepareBooking = () => {
    if (!customer.trim()) return;
    setPending({name: customer.trim(), service, time: slot, day: new Date().toLocaleDateString()});
  };
  const confirmBooking = () => {
    if (!pending) return;
    const next = [pending, ...bookings]; setBookings(next); setPending(null); setCustomer('');
    void NativeModules.OmiSecureStore?.setPreference?.('studioBookings', JSON.stringify(next)).catch(() => {});
  };

  return <ScrollView style={{flex: 1}} contentContainerStyle={s.page}>
    <View style={s.hero}>
      <Text style={[s.kicker, {color: p.accent}]}>OMI STUDIO · FREE & LOCAL</Text>
      <Text style={[s.title, {color: p.text}]}>Small tools. Your device.</Text>
      <Text style={[s.copy, {color: p.muted}]}>Story, CSV, and booking demos need no cloud API key. Your CSV and bookings stay on this Mac; Live Desk uses the model selected in Omi chat.</Text>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
      {([['worlds', 'Tiny Worlds', '✦'], ['detective', 'Data Detective', '⌕'], ['desk', 'Front Desk', '◷'], ['live', 'Live Desk', '◉']] as [Tool, string, string][]).map(([id, label, icon]) =>
        <SurfaceButton key={id} onPress={() => setTool(id)} style={[s.tab, {backgroundColor: tool === id ? p.warm : p.panel, borderColor: tool === id ? p.ring : p.line}]}>
          <Text style={{color: tool === id ? p.accent : p.muted, fontSize: 17}}>{icon}</Text><Text style={{color: tool === id ? p.text : p.secondary, fontWeight: '600'}}>{label}</Text>
        </SurfaceButton>)}
    </ScrollView>

    {tool === 'worlds' && <View style={[s.card, {backgroundColor: p.panel, borderColor: p.line}]}>
      <Text style={[s.heading, {color: p.text}]}>Tiny Worlds</Text>
      <Text style={[s.copy, {color: p.muted}]}>Build a story scene, then choose where it goes. {localProvider ? 'Your configured local model can write scenes.' : 'Without a local model, Omi uses offline story templates.'} The scene art is decorative in this free demo.</Text>
      {!!storyError && <Text style={[s.small, {color: p.accent, marginTop: 10}]}>{storyError}</Text>}
      <View style={s.starters}>{starters.map(item => <SurfaceButton key={item.character} onPress={() => { setCharacter(item.character); setSetting(item.setting); setStory([]); }} style={[s.chip, {borderColor: p.outline}]}><Text style={{color: p.secondary}}>{item.character}</Text></SurfaceButton>)}</View>
      <Field label="Character" value={character} onChangeText={setCharacter} />
      <Field label="Setting" value={setting} onChangeText={setSetting} />
      {!story.length ? <Primary label={storyBusy ? 'Making a scene…' : 'Create opening scene'} disabled={storyBusy} onPress={() => generateScene()} /> : <>
        {story.map((part, index) => <View key={`${index}-${part.slice(0, 10)}`} style={[s.scene, {backgroundColor: p.elevated, borderColor: p.outline}]}>
          <Text style={{fontSize: 26, marginBottom: 10}}>🌙 ✨ 🏰</Text><Text style={[s.copy, {color: p.text, lineHeight: 23}]}>{part}</Text>
          <View style={s.choices}>{['Follow the glowing map', 'Ask the stranger for a clue', 'Open the tiny blue door'].map(choice => <SurfaceButton key={choice} onPress={() => generateScene(choice)} style={[s.choice, {borderColor: p.outline}]}><Text style={{color: p.secondary}}>{choice} →</Text></SurfaceButton>)}</View>
          <Field label="Or add your own idea" value={idea} onChangeText={setIdea} />
          <Primary label={storyBusy ? 'Continuing…' : 'Continue story'} disabled={storyBusy || !idea.trim()} onPress={() => generateScene(idea)} />
        </View>)}
        <Action label="Restart story" onPress={() => { setStory([]); setIdea(''); }} />
      </>}
    </View>}

    {tool === 'detective' && <View style={[s.card, {backgroundColor: p.panel, borderColor: p.line}]}>
      <Text style={[s.heading, {color: p.text}]}>Data Detective</Text>
      <Text style={[s.copy, {color: p.muted}]}>Load a CSV or explore the included sample. Analysis runs locally in Omi—no hosted agent or Python sandbox is used.</Text>
      <View style={s.row}><Text style={[s.label, {color: p.secondary}]}>{csvName}</Text><Action label="Choose CSV…" onPress={() => { void loadCSV(); }} /></View>
      <View style={s.metrics}>{[['Rows', String(analytics.count)], ['Columns', String(parsed.headers.length)], ['Numeric fields', String(analytics.numeric.length)]].map(([label, value]) => <View key={label} style={[s.metric, {backgroundColor: p.elevated}]}><Text style={[s.metricValue, {color: p.text}]}>{value}</Text><Text style={[s.small, {color: p.muted}]}>{label}</Text></View>)}</View>
      {parsed.headers.length > 0 && <View style={[s.table, {borderColor: p.outline}]}>
        <View style={s.tableRow}>{parsed.headers.slice(0, 5).map(header => <Text key={header} numberOfLines={1} style={[s.cell, s.tableHead, {color: p.accent}]}>{header}</Text>)}</View>
        {parsed.rows.slice(0, 6).map((row, i) => <View key={i} style={[s.tableRow, {borderTopColor: p.line}]}>{parsed.headers.slice(0, 5).map(header => <Text key={header} numberOfLines={1} style={[s.cell, {color: p.secondary}]}>{row[header]}</Text>)}</View>)}
      </View>}
      <Text style={[s.subhead, {color: p.text}]}>Findings</Text>
      {analytics.findings.map(item => <Text key={item} style={[s.bullet, {color: p.secondary}]}>•  {item}</Text>)}
      {!!analytics.numeric.length && <View style={s.chart}>{analytics.numeric.slice(0, 4).map(item => <View key={item.name} style={s.barRow}><Text style={[s.small, {color: p.muted, width: 112}]} numberOfLines={1}>{item.name}</Text><View style={[s.barTrack, {backgroundColor: p.elevated}]}><View style={[s.bar, {backgroundColor: p.accent, width: `${Math.max(3, item.percent)}%`}]} /></View><Text style={[s.small, {color: p.secondary, width: 76, textAlign: 'right'}]}>{formatNumber(item.sum)}</Text></View>)}</View>}
      {!!csvError && <Text style={{color: '#F28B82', marginTop: 12}}>{csvError}</Text>}
      {!!reportSaved && <Text selectable style={[s.small, {color: p.mint, marginTop: 10}]}>Saved: {reportSaved}</Text>}
      <Primary label={workspace ? 'Save findings report to workspace' : 'Choose workspace to save report'} onPress={() => { void saveReport(); }} />
      <Action label="Reset to sample data" onPress={() => { setCsv(sampleCSV); setCsvName('Sample shop data'); setCsvError(''); setReportSaved(''); }} />
    </View>}

    {tool === 'desk' && <View style={[s.card, {backgroundColor: p.panel, borderColor: p.line}]}>
      <Text style={[s.heading, {color: p.text}]}>Front Desk</Text>
      <Text style={[s.copy, {color: p.muted}]}>A sample appointment desk with a local demo calendar. No external booking service or model is connected.</Text>
      <Field label="Your name" value={customer} onChangeText={setCustomer} placeholder="Name" />
      <Text style={[s.label, {color: p.secondary}]}>Service</Text><View style={s.starters}>{['Consultation', 'Follow-up', '30-minute visit'].map(value => <SurfaceButton key={value} onPress={() => setService(value)} style={[s.chip, {borderColor: service === value ? p.ring : p.outline, backgroundColor: service === value ? p.warm : 'transparent'}]}><Text style={{color: service === value ? p.accent : p.secondary}}>{value}</Text></SurfaceButton>)}</View>
      <Text style={[s.label, {color: p.secondary, marginTop: 12}]}>Available today</Text><View style={s.starters}>{slots.map(value => <SurfaceButton key={value} onPress={() => setSlot(value)} style={[s.chip, {borderColor: slot === value ? p.ring : p.outline, backgroundColor: slot === value ? p.warm : 'transparent'}]}><Text style={{color: slot === value ? p.accent : p.secondary}}>{value}</Text></SurfaceButton>)}</View>
      <Primary label="Review appointment" disabled={!customer.trim()} onPress={prepareBooking} />
      {pending && <View style={[s.scene, {backgroundColor: p.elevated, borderColor: p.outline}]}><Text style={[s.subhead, {color: p.text}]}>Confirm before saving</Text><Text style={[s.copy, {color: p.secondary}]}>{pending.name} · {pending.service} · {pending.day} at {pending.time}</Text><View style={s.row}><Action label="Change" onPress={() => setPending(null)} /><Primary label="Confirm booking" onPress={confirmBooking} /></View></View>}
      <Text style={[s.subhead, {color: p.text, marginTop: 20}]}>Demo calendar · {bookings.length} saved</Text>
      {bookings.length ? bookings.map((booking, i) => <Text key={`${booking.name}-${i}`} style={[s.bullet, {color: p.secondary}]}>◷  {booking.time} · {booking.name} · {booking.service}</Text>) : <Text style={[s.copy, {color: p.muted}]}>No appointments yet. Confirm one above to try it.</Text>}
    </View>}

    {tool === 'live' && <View style={[s.card, {backgroundColor: p.panel, borderColor: p.line}]}>
      <Text style={[s.heading, {color: p.text}]}>Live Desk</Text>
      <Text style={[s.copy, {color: p.muted}]}>Omi can use a local vision model to view this screen and operate the mouse or keyboard. Screenshots and task text stay on this Mac. {computerAccessMode === 'full-access' ? 'Full access runs actions without Omi approval prompts; macOS permissions still apply.' : 'Actions follow the approval setting in chat; sensitive actions pause for review.'} You can send follow-up instructions while Omi works. Microphone and always-on listening stay off.</Text>
      <View style={[s.scene, {backgroundColor: p.elevated, borderColor: p.outline}]}><Text style={{fontSize: 28, marginBottom: 10}}>◉</Text><Text style={[s.subhead, {color: p.text}]}>Local screen session</Text><Text style={[s.copy, {color: p.muted}]}>{openSkyProvider ? 'Ready to use your local vision model.' : 'Choose a local vision model in Settings → Models.'} macOS may ask for Screen Recording, Accessibility, and Input Monitoring access.</Text></View>
      <Field label="What should Omi help with?" value={livePrompt} onChangeText={setLivePrompt} placeholder="Describe the task…" multiline />
      {!openSkyReady ? <Primary label={openSkyBusy ? 'Setting up…' : 'Set up desktop control'} disabled={openSkyBusy} onPress={() => {
        setOpenSkyBusy(true); setOpenSkyError(''); setOpenSkyStatus('Preparing Omi desktop control…');
        void onSetupDesktopControl().then(ready => { setOpenSkyReady(ready); setOpenSkyBusy(false); setOpenSkyStatus(ready ? 'Desktop control is ready on this Mac.' : 'The selected engine is not ready yet. Check its setup requirements.'); });
      }} /> : <View style={s.row}>
        <Primary label={openSkyBusy ? 'Omi is working…' : 'Start local desktop task'} disabled={openSkyBusy || !livePrompt.trim() || !openSkyProvider} onPress={() => {
          if (!openSkyProvider) return;
          const selectedLocalModel = openSkyProvider;
          void onOpenSkyConfirm('Omi will capture the screen and control the mouse/keyboard for this task. Screen images and task text go only to your local model server.').then(async allowed => {
            if (!allowed) return;
            setOpenSkyBusy(true); setOpenSkyError(''); setOpenSkyAnswer(''); setOpenSkySteps([]); setOpenSkyStatus('Omi is starting…');
            try { await NativeModules.OmiSecureStore?.startOpenSkyTask?.(livePrompt.trim(), selectedLocalModel.baseUrl, selectedLocalModel.model, desktopEngine, computerAccessMode); }
            catch (error) { setOpenSkyBusy(false); setOpenSkyError(error instanceof Error ? error.message : 'Could not start desktop control.'); }
          });
        }} />
        {openSkyBusy && <Action label="Stop" onPress={() => { void NativeModules.OmiSecureStore?.stopOpenSkyTask?.(); setOpenSkyBusy(false); setOpenSkyStatus('Stopped by you'); }} />}
      </View>}
      {!!openSkyStatus && <Text style={[s.small, {color: p.accent, marginTop: 10}]}>{openSkyStatus}</Text>}
      {openSkyBusy && openSkySteps.map((step, index) => <Text key={`${index}-${step}`} style={[s.small, {color: p.muted, marginTop: 5}]}>· {step}</Text>)}
      {!!openSkyError && <Text style={[s.small, {color: '#F28B82', marginTop: 8}]}>{openSkyError}</Text>}
      {!!openSkyAnswer && <View style={[s.scene, {backgroundColor: p.elevated, borderColor: p.outline, marginTop: 12}]}><Text style={[s.copy, {color: p.text}]}>{openSkyAnswer}</Text></View>}
      <Action label="Continue as a normal Omi chat" onPress={() => { if (livePrompt.trim()) onOpenChat(livePrompt); }} />
    </View>}
    <Text style={[s.footer, {color: p.muted}]}>Local demos · Live Desk follows your selected chat model</Text>
  </ScrollView>;
}

function Field({label, value, onChangeText, placeholder, multiline}: {label: string; value: string; onChangeText: (text: string) => void; placeholder?: string; multiline?: boolean}) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  return <View style={{marginTop: 14}}><Text style={[s.label, {color: p.secondary}]}>{label}</Text><TextInput accessibilityLabel={label} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} selectionColor={p.accent} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={p.muted} multiline={multiline} style={[s.input, {color: p.text, backgroundColor: p.app, borderColor: focused ? p.ring : p.outline}, multiline && {minHeight: 72, textAlignVertical: 'top'}]} /></View>;
}
function Primary({label, onPress, disabled}: {label: string; onPress: () => void; disabled?: boolean}) {
  const p = usePalette(); return <SurfaceButton disabled={disabled} onPress={onPress} style={[s.primary, {backgroundColor: p.warm, borderColor: p.ring}, disabled && {opacity: .45}]}><Text style={{color: p.accent, fontWeight: '700'}}>{label}</Text></SurfaceButton>;
}
function Action({label, onPress}: {label: string; onPress: () => void}) {
  const p = usePalette(); return <SurfaceButton onPress={onPress} style={[s.action, {borderColor: p.outline}]}><Text style={{color: p.secondary, fontWeight: '600'}}>{label}</Text></SurfaceButton>;
}
function parseCSV(text: string): {headers: string[]; rows: Row[]; error: string} {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) return {headers: [], rows: [], error: 'The CSV is empty.'};
  const parseLine = (line: string) => { const cells: string[] = []; let value = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
      else if (ch === '"') quoted = !quoted; else if (ch === ',' && !quoted) { cells.push(value.trim()); value = ''; } else value += ch; }
    cells.push(value.trim()); return cells; };
  const headers = parseLine(lines[0]).map((value, index) => value || `Column ${index + 1}`);
  if (headers.length > 80) return {headers: [], rows: [], error: 'This demo supports up to 80 columns.'};
  const rows = lines.slice(1, 5001).map(parseLine).filter(cells => cells.some(Boolean)).map(cells => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ''])));
  return {headers, rows, error: ''};
}
function summarize(rows: Row[]) {
  const numeric = Object.keys(rows[0] ?? {}).map(name => { const values = rows.map(row => row[name].trim()).filter(value => value !== '').map(Number).filter(Number.isFinite);
    return {name, sum: values.reduce((total, value) => total + value, 0), values}; }).filter(item => item.values.length > 0);
  const max = Math.max(1, ...numeric.map(item => Math.abs(item.sum)));
  const findings = [`${rows.length} data row${rows.length === 1 ? '' : 's'} loaded.`];
  if (numeric.length) { const top = [...numeric].sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum))[0]; findings.push(`${top.name} has the largest numeric total (${formatNumber(top.sum)}).`); }
  if (rows.length) { const firstKey = Object.keys(rows[0])[0]; const distinct = new Set(rows.map(row => row[firstKey]).filter(Boolean)).size; findings.push(`${distinct} distinct value${distinct === 1 ? '' : 's'} appear in “${firstKey}”.`); }
  return {count: rows.length, numeric: numeric.map(item => ({...item, percent: Math.round(Math.abs(item.sum) / max * 100)})), findings};
}
function formatNumber(value: number) { return new Intl.NumberFormat(undefined, {maximumFractionDigits: 2}).format(value); }

const s = StyleSheet.create({page: {padding: 24, paddingBottom: 48, gap: 16, maxWidth: 1120, width: '100%', alignSelf: 'center'}, hero: {paddingTop: 18, paddingBottom: 8}, kicker: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2}, title: {fontSize: 30, fontWeight: '700', letterSpacing: -0.7, lineHeight: 37, marginTop: 8}, heading: {fontSize: 22, fontWeight: '600', lineHeight: 28, letterSpacing: -0.35}, copy: {fontSize: 14, lineHeight: 21, marginTop: 8}, tabs: {gap: 8, paddingBottom: 4}, tab: {height: 42, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8}, card: {borderWidth: 1, borderRadius: 18, padding: 20}, starters: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14}, chip: {borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8}, label: {fontSize: 13, fontWeight: '600'}, input: {minHeight: 40, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginTop: 6}, primary: {borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', marginTop: 14, minHeight: 42}, action: {borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', marginTop: 12, minHeight: 38}, scene: {borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 16}, choices: {gap: 8, marginTop: 14}, choice: {borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9}, row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 10}, metrics: {flexDirection: 'row', gap: 8, marginTop: 16}, metric: {flex: 1, minWidth: 70, padding: 12, borderRadius: 12}, metricValue: {fontSize: 20, fontWeight: '700'}, small: {fontSize: 12}, table: {borderWidth: 1, borderRadius: 10, marginTop: 16, overflow: 'hidden'}, tableRow: {flexDirection: 'row', paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth}, tableHead: {fontWeight: '700'}, cell: {flex: 1, minWidth: 50, paddingHorizontal: 7, fontSize: 12}, subhead: {fontSize: 15, fontWeight: '700', marginTop: 16}, bullet: {fontSize: 13, lineHeight: 20, marginTop: 7}, chart: {gap: 10, marginTop: 14}, barRow: {flexDirection: 'row', alignItems: 'center', gap: 8}, barTrack: {height: 10, flex: 1, borderRadius: 5, overflow: 'hidden'}, bar: {height: 10, borderRadius: 5}, footer: {textAlign: 'center', fontSize: 12, paddingTop: 2}});
