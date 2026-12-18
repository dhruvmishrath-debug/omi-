import {GoogleAccount} from './GoogleAccount';
import React, {createContext, useContext, useState} from 'react';
import {
  Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type ViewStyle,
} from 'react-native';
import {OmiIcon, type OmiIconName} from './OmiIcon';

export type Screen = 'home' | 'history' | 'library' | 'images' | 'automations' | 'settings';
export type Panel = 'Chat' | 'Activity' | 'Files' | 'Terminal' | 'Browser';
export type Mascot = 'omi' | 'khushi';
export const avatarImages = {omi: require('../assets/omi-mascot.png'), khushi: require('../assets/khushi.png')};

export const palettes = {
  dark: {
    app: '#1B1B1E', sidebar: '#141416', panel: '#242426', elevated: '#29292C',
    hover: '#2E2E32', line: '#303034', outline: '#414145', text: '#F6F4F2',
    secondary: '#CECCCF', muted: '#A09FA6', accent: '#FFB582', warm: '#3A2B24',
    ring: '#986346', onAccent: '#291A12', mint: '#86CDB5', blue: '#8BBBF0', purple: '#C1AAF6',
  },
  night: {
    app: '#191714', sidebar: '#12110F', panel: '#24211D', elevated: '#2B2723',
    hover: '#342F29', line: '#332F29', outline: '#484039', text: '#F3EBDF',
    secondary: '#D2C9BA', muted: '#B1A595', accent: '#F6B777', warm: '#3B2B1F',
    ring: '#95633F', onAccent: '#22160F', mint: '#99C6AB', blue: '#A2B9E4', purple: '#CAB2E2',
  },
  light: {
    app: '#FCFBFA', sidebar: '#F4F3F1', panel: '#FFFFFF', elevated: '#F4F3F1',
    hover: '#EAE8E5', line: '#E6E4E1', outline: '#D6D3CF', text: '#242329',
    secondary: '#504D52', muted: '#6F6B71', accent: '#AC4B18', warm: '#FBE8DC',
    ring: '#D47B4B', onAccent: '#FFFFFF', mint: '#18765C', blue: '#286BA9', purple: '#734BA9',
  },
};
export const DesktopTheme = createContext(palettes.dark);
export const usePalette = () => useContext(DesktopTheme);

type ButtonProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  tooltip?: string;
  hoverStyle?: StyleProp<ViewStyle>;
};

export function SurfaceButton({style, hoverStyle, ...props}: ButtonProps) {
  const p = usePalette();
  const [over, setOver] = useState(false);
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" {...props}
    accessibilityState={{...props.accessibilityState, disabled: props.disabled ?? props.accessibilityState?.disabled}}
    onFocus={event => { setFocused(true); props.onFocus?.(event); }}
    onBlur={event => { setFocused(false); props.onBlur?.(event); }}
    onHoverIn={event => { setOver(true); props.onHoverIn?.(event); }}
    onHoverOut={event => { setOver(false); props.onHoverOut?.(event); }}
    style={({pressed}) => [
      style, !props.disabled && over && (hoverStyle ?? {backgroundColor: p.hover}),
      focused && !props.disabled && {outlineColor: p.ring, outlineWidth: 2, outlineOffset: 1},
      pressed && {opacity: 0.76},
    ]} />;
}

export function IconButton({name, label, onPress, size = 17, active = false, tip}: {
  name: OmiIconName; label: string; onPress: () => void; size?: number; active?: boolean; tip?: string;
}) {
  const p = usePalette();
  return <SurfaceButton accessibilityLabel={label} tooltip={tip ?? label} onPress={onPress}
    style={[s.icon, active && {backgroundColor: p.warm}]}>
    <OmiIcon name={name} size={size} color={active ? p.accent : p.secondary} />
  </SurfaceButton>;
}

const links: {screen: Screen; title: string; icon: OmiIconName}[] = [
  {screen: 'history', title: 'History', icon: 'history'},
  {screen: 'library', title: 'Library', icon: 'library'},
  {screen: 'images', title: 'Images', icon: 'image'},
  {screen: 'automations', title: 'Automations', icon: 'automation'},
];

type SidebarProps = {
  screen: Screen; rail: boolean; compact: boolean; overlay: boolean; mascot: Mascot;
  tasks: string[]; selectedTask: string | null; runningTask: string | null;
  query: string; setQuery: (text: string) => void; searching: boolean;
  onSearch: () => void; onCloseSearch: () => void; onToggle: () => void;
  onNew: () => void; onTask: (title: string) => void; onScreen: (value: Screen) => void;
  onMini: () => void; onProfile: () => void;
};

export function Sidebar({screen, rail, compact, overlay, mascot, tasks, selectedTask, runningTask,
  query, setQuery, searching, onSearch, onCloseSearch, onToggle, onNew, onTask, onScreen, onMini, onProfile}: SidebarProps) {
  const p = usePalette();
  const account = React.useContext(GoogleAccount);
  const miniName = mascot === 'omi' ? 'Omi' : 'Khushi';
  const nav = (name: OmiIconName, title: string, act: () => void, selected = false, keys?: string) =>
    <SurfaceButton key={title} accessibilityLabel={rail && title === 'Automations' ? 'More' : title}
      accessibilityState={{selected}} tooltip={rail ? title : undefined} onPress={act}
      style={[s.navRow, rail && s.center, selected && {backgroundColor: p.elevated}]}>
      <OmiIcon name={name} color={selected ? p.accent : p.muted} />
      {!rail && <Text numberOfLines={1} style={[s.navText, {color: selected ? p.text : p.secondary}]}>{title}</Text>}
      {!rail && keys && <Text style={[s.keys, {color: p.muted}]}>{keys}</Text>}
    </SurfaceButton>;
  return <View style={[s.sidebar, {backgroundColor: p.sidebar, borderColor: p.line, width: compact ? 213 : 238},
    rail && s.rail, overlay && s.drawer]}>
    <View style={[s.brand, rail && s.center]}>
      {!rail && <SurfaceButton accessibilityLabel="Home" onPress={() => onScreen('home')} style={s.brandButton} hoverStyle={{opacity: .8}}>
        <Image source={avatarImages.omi} style={s.logo} />
        <Text style={[s.wordmark, {color: p.text}]}>omi</Text>
      </SurfaceButton>}
      <IconButton name="sidebar" label={rail ? 'Show sidebar' : 'Collapse sidebar'} onPress={onToggle} size={18} />
    </View>
    <SurfaceButton accessibilityLabel="New task" tooltip="New task  ⌘N" onPress={onNew}
      hoverStyle={{borderColor: p.ring}} style={[s.navRow, s.newTask, rail && s.center, {backgroundColor: p.warm, borderColor: p.accent + '30'}]}>
      <OmiIcon name="plus" size={19} color={p.accent} />
      {!rail && <><Text style={[s.navText, {fontWeight: '600', color: p.accent}]}>New task</Text>
        <Text style={[s.keys, {color: p.accent}]}>⌘N</Text></>}
    </SurfaceButton>
    <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {rail && nav('home', 'Home', () => onScreen('home'), screen === 'home')}
      {!rail && searching ? <View style={[s.navRow, s.search, {backgroundColor: p.panel, borderColor: p.ring}]}>
        <OmiIcon name="search" size={16} color={p.muted} />
        <TextInput autoFocus accessibilityLabel="Search tasks" placeholder="Search tasks" value={query}
          placeholderTextColor={p.muted} style={[s.input, {color: p.text}]} onChangeText={setQuery}
          onSubmitEditing={() => { if (tasks[0]) onTask(tasks[0]); }}
          onKeyPress={({nativeEvent}) => { if (nativeEvent.key === 'Escape') onCloseSearch(); }} />
        <IconButton name="close" label="Close search" size={14} onPress={onCloseSearch} />
      </View> : nav('search', 'Search', onSearch, false, '⌘K')}
      {(!searching || rail) && links.map(item => nav(item.icon, item.title, () => onScreen(item.screen), screen === item.screen))}
      {!rail && <View style={[s.recent, {borderColor: p.line}]}>
        <View style={s.recentHeader}>
          <Text style={[s.section, {color: p.muted}]}>{searching ? 'Search results' : 'Recent chats'}</Text>
          <IconButton name="chevronRight" label="Open chat history" size={14} onPress={() => onScreen('history')} />
        </View>
        {tasks.map(task => {
          const active = screen === 'home' && task === selectedTask;
          return <SurfaceButton key={task} accessibilityState={{selected: active, busy: task === runningTask}} accessibilityLabel={task} tooltip={task} onPress={() => onTask(task)}
            style={[s.navRow, s.recentRow, active && {backgroundColor: p.elevated}]}>
            <OmiIcon name={task === runningTask ? 'activity' : 'chat'} size={15} color={active || task === runningTask ? p.accent : p.muted} />
            <Text numberOfLines={1} style={[s.recentText, active && {fontWeight: '600'}, {color: active ? p.text : p.secondary}]}>{task}</Text>
          </SurfaceButton>;
        })}
        {!tasks.length && <Text style={[s.empty, {color: p.muted}]}>{query.trim() ? 'No matching chats' : 'Your chats will appear here.'}</Text>}
      </View>}
    </ScrollView>
    <View style={[s.bottom, {borderColor: p.line}]}>
      <SurfaceButton style={[s.navRow, s.mini, rail && s.center, {backgroundColor: p.panel, borderColor: p.line}]}
        onPress={onMini} tooltip="Mini & Avatar" accessibilityLabel="Mini & Avatar">
        <Image source={avatarImages[mascot]} style={s.avatar} />
        {!rail && <><View style={s.grow}><Text style={[s.name, {color: p.text}]}>{miniName}</Text>
          <Text style={[s.caption, {color: p.muted}]}>Mini &amp; Avatar</Text></View>
          <OmiIcon name="chevronRight" color={p.muted} size={15} /></>}
      </SurfaceButton>
      {nav('settings', 'Settings', () => onScreen('settings'), screen === 'settings', '⌘,')}
      <SurfaceButton style={[s.navRow, rail && s.center]} onPress={onProfile} accessibilityLabel="Profile menu" tooltip="Profile menu">
        <View style={[s.person, {backgroundColor: p.elevated}]}>{account?.profile?.photo ? <Image source={{uri: account.profile.photo}} style={{width: 26, height: 26, borderRadius: 13, resizeMode: 'cover'}} /> : <OmiIcon name="profile" size={16} color={p.secondary} />}</View>
        {!rail && <><Text numberOfLines={1} style={[s.navText, {color: p.secondary}]}>{account?.profile?.name || 'Omi User'}</Text>
          <OmiIcon name="more" size={18} color={p.muted} /></>}
      </SurfaceButton>
    </View>
  </View>;
}

const panels: [Panel, OmiIconName][] = [
  ['Chat', 'chat'], ['Activity', 'activity'], ['Files', 'files'], ['Terminal', 'terminal'], ['Browser', 'browser'],
];

export function Toolbar({width, panel, onPanel, workspace, onWorkspace, onOptions}: {
  width: number; panel: Panel; onPanel: (panel: Panel) => void; workspace: string;
  onWorkspace: () => void; onOptions?: () => void;
}) {
  const p = usePalette();
  const small = width < 780;
  return <View style={[s.toolbar, {borderColor: p.line, paddingHorizontal: small ? 8 : 22}]}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
      {panels.map(([value, icon]) => {
        const active = value === panel;
        return <SurfaceButton key={value} tooltip={value} accessibilityLabel={value}
          accessibilityState={{selected: active}} style={[s.tab, small && {paddingHorizontal: 8},
            active && {backgroundColor: p.elevated}]} onPress={() => onPanel(value)}>
          <OmiIcon name={icon} size={16} color={active ? p.accent : p.muted}/>
          {(!small || (active && width > 450)) && <Text style={[s.tabLabel, {color: active ? p.text : p.muted}]}>{value}</Text>}
        </SurfaceButton>;
      })}
    </ScrollView>
    <SurfaceButton accessibilityLabel="Workspaces" tooltip={workspace || 'Open a workspace'} onPress={onWorkspace} style={[s.workspace, {borderColor: p.line}]}>
      <OmiIcon name="folder" size={16} color={p.muted} />
      {width > 470 && <Text numberOfLines={1} style={[s.tabLabel, {flexShrink: 1, color: p.secondary}]}>{workspace.split('/').filter(Boolean).pop() || 'Open folder'}</Text>}
      <OmiIcon name="chevronDown" color={p.muted} size={13} />
    </SurfaceButton>
    {onOptions && <IconButton name="more" label="Chat options" onPress={onOptions} />}
  </View>;
}

export function Landscape({mascot, width, onPress, background = true}: {mascot: Mascot; width: number; onPress?: () => void; background?: boolean}) {
  const height = width * 156 / 600;
  const size = height * (mascot === 'khushi' ? .54 : .46);
  const character = <Image source={avatarImages[mascot]} style={{width: size, height: size, resizeMode: 'contain'}} />;
  const position: ViewStyle = {position: 'absolute', bottom: height * .27, alignSelf: 'center'};
  return <View style={{width, height, alignSelf: 'center'}}>
    {background && <Image source={require('../assets/omi-dusk.png')} style={{width, height}} accessible={false}/>}
    {onPress
      ? <SurfaceButton style={position} tooltip="Choose your avatar" accessibilityLabel="Choose your avatar"
          hoverStyle={{transform: [{scale: 1.055}]}} onPress={onPress}>{character}</SurfaceButton>
      : <View style={position}>{character}</View>}
  </View>;
}

const starters = [
  {icon: 'plan', label: 'Plan a task', tint: 'purple', mode: 'Plan', prompt: 'Help me plan '},
  {icon: 'write', label: 'Write', tint: 'accent', mode: 'Ask', prompt: 'Help me write '},
  {icon: 'code', label: 'Explore code', tint: 'mint', mode: 'Code', prompt: 'Explain how this project works and where I should start.'},
  {icon: 'image', label: 'Create image', tint: 'blue', mode: 'Ask', prompt: ''},
] as const;

export function Starters({onChoose, onImages}: {
  onChoose: (mode: string, prompt: string) => void; onImages: () => void;
}) {
  const p = usePalette();
  return <View style={s.starters}>{starters.map(item =>
    <SurfaceButton key={item.label} accessibilityLabel={item.label} style={[s.starter, {borderColor: p.outline}]}
      onPress={() => item.icon === 'image' ? onImages() : onChoose(item.mode, item.prompt)}>
      <OmiIcon name={item.icon} size={16} color={p[item.tint]} />
      <Text style={[s.tabLabel, {color: p.secondary}]}>{item.label}</Text>
    </SurfaceButton>)}</View>;
}

export function AvatarPicker({value, onChange}: {value: Mascot; onChange: (value: Mascot) => void}) {
  const p = usePalette();
  return <View style={s.picker}>
    {(['omi', 'khushi'] as const).map(key => {
      const selected = key === value;
      const label = key === 'omi' ? 'Omi' : 'Khushi';
      return <SurfaceButton key={key} accessibilityRole="radio" accessibilityLabel={label}
        accessibilityState={{checked: selected}} onPress={() => onChange(key)}
        hoverStyle={{borderColor: p.ring}} style={[s.choice, {backgroundColor: selected ? p.warm : p.panel, borderColor: selected ? p.accent : p.outline}]}>
        <View style={[s.radio, {borderColor: selected ? p.accent : p.muted, backgroundColor: selected ? p.accent : undefined}]}>
          {selected && <OmiIcon name="check" color={p.onAccent} size={13} />}
        </View>
        <Image source={avatarImages[key]} style={s.portrait}/>
        <Text style={[s.choiceName, {color: selected ? p.accent : p.text}]}>{label}</Text>
      </SurfaceButton>;
    })}
  </View>;
}

const s = StyleSheet.create({
  sidebar: {paddingHorizontal: 13, paddingTop: 4, paddingBottom: 10, borderRightWidth: 1},
  rail: {width: 60, paddingHorizontal: 9},
  drawer: {position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 13, shadowOpacity: .18, shadowRadius: 16, shadowOffset: {width: 6, height: 0}},
  scroll: {flex: 1, minHeight: 0},
  brand: {height: 53, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 6, marginBottom: 8},
  brandButton: {flexDirection: 'row', alignItems: 'center', gap: 8},
  logo: {width: 27, height: 36, resizeMode: 'contain'},
  wordmark: {fontSize: 22, fontWeight: '700', letterSpacing: -.9},
  icon: {minWidth: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8},
  navRow: {flexDirection: 'row', alignItems: 'center', minHeight: 36, borderRadius: 9, gap: 10, paddingHorizontal: 10, marginBottom: 2},
  navText: {flex: 1, fontSize: 13.5, fontWeight: '500'},
  newTask: {borderWidth: 1, minHeight: 38, marginBottom: 10},
  keys: {fontSize: 11.5, letterSpacing: .7, fontWeight: '500'},
  search: {borderWidth: 1, paddingRight: 2, gap: 6, marginBottom: 9},
  input: {flex: 1, fontSize: 13, padding: 0},
  recent: {marginTop: 14, paddingTop: 10, borderTopWidth: 1},
  recentHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 10, paddingRight: 3, marginBottom: 4},
  section: {fontSize: 12, fontWeight: '600'},
  recentRow: {gap: 11, minHeight: 34, paddingLeft: 11},
  recentText: {fontSize: 13, lineHeight: 18, flex: 1},
  empty: {paddingHorizontal: 10, fontSize: 12, lineHeight: 18, marginTop: 2},
  bottom: {paddingTop: 12, borderTopWidth: 1},
  mini: {paddingHorizontal: 8, gap: 9, paddingVertical: 9, borderWidth: 1, marginBottom: 8, borderRadius: 12},
  avatar: {width: 32, height: 37, resizeMode: 'contain'},
  grow: {flex: 1},
  name: {fontWeight: '600', fontSize: 13},
  caption: {fontSize: 11.5, marginTop: 3},
  person: {width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginHorizontal: -3, borderRadius: 12},
  center: {justifyContent: 'center', paddingHorizontal: 0, paddingLeft: 0},
  toolbar: {height: 61, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8},
  tabs: {flexDirection: 'row', alignItems: 'center', gap: 3},
  tab: {paddingHorizontal: 12, minHeight: 34, borderRadius: 9, flexDirection: 'row', alignItems: 'center', gap: 7},
  tabLabel: {fontWeight: '500', fontSize: 13, lineHeight: 18},
  workspace: {maxWidth: '29%', borderWidth: 1, borderRadius: 9, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 34},
  starters: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16},
  starter: {flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, minHeight: 36, gap: 8},
  picker: {flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 16, marginBottom: 14},
  choice: {flexGrow: 1, flexBasis: 140, borderWidth: 1.5, borderRadius: 16, alignItems: 'center', paddingVertical: 20, gap: 12},
  radio: {position: 'absolute', top: 14, right: 14, width: 18, height: 18, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
  portrait: {width: 90, height: 94, resizeMode: 'contain'},
  choiceName: {fontSize: 15, fontWeight: '600'},
});
