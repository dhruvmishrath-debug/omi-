import React, { useEffect, useState } from 'react';
import { NativeModules, Pressable, Text, View } from 'react-native';
import { usePalette } from './DesktopUI';
import { OmiIcon } from './OmiIcon';
type Entry = {
  name: string;
  path: string;
  isDirectory: boolean;
  size?: number;
};
export function Badge({ path }: { path: string }) {
  const p = usePalette(),
    ext = path.split('.').pop()?.toLowerCase() || '';
  const [label, tint] = (
    {
      py: ['Py', p.blue],
      ts: ['TS', p.blue],
      tsx: ['TS', p.blue],
      js: ['JS', p.accent],
      json: ['{}', p.accent],
      swift: ['S', p.accent],
      md: ['ⓘ', p.blue],
      css: ['#', p.purple],
      html: ['<>', p.accent],
      go: ['Go', p.mint],
      rs: ['Rs', p.accent],
    } as Record<string, string[]>
  )[ext] || ['≡', p.muted];
  return (
    <Text
      style={{
        width: 20,
        fontSize: 11,
        color: tint,
        fontWeight: '700',
        textAlign: 'center',
      }}
    >
      {label}
    </Text>
  );
}
type Props = {
  root: string;
  entries: Entry[];
  active: string;
  folder: string;
  choose: (path: string) => void;
  open: (path: string) => void;
  revision: number;
  filter: string;
  depth?: number;
  reveal: string;
};
export function ProjectTree(props: Props) {
  return (
    <>
      {props.entries.map(e => (
        <Branch key={e.path} {...props} entry={e} />
      ))}
    </>
  );
}
function Branch(props: Props & { entry: Entry }) {
  const {
    root,
    active,
    folder,
    choose,
    open,
    revision,
    filter,
    entry: e,
    depth = 0,
    reveal,
  } = props;
  const p = usePalette();
  const [expanded, toggle] = useState(false),
    [children, list] = useState<Entry[]>([]),
    [error, fail] = useState(false);
  useEffect(() => {
    if (reveal.startsWith(e.path + '/')) toggle(true);
  }, [e.path, reveal]);
  useEffect(() => {
    if (!expanded || !e.isDirectory) return;
    let live = true;
    fail(false);
    NativeModules.OmiSecureStore.listWorkspaceFiles(root, e.path)
      .then((items: Entry[]) => {
        if (live) list(items);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [root, e.path, expanded, e.isDirectory, revision]);
  const selected = active === e.path,
    focused = folder === e.path;
  if (
    filter &&
    !e.name.toLowerCase().includes(filter.toLowerCase()) &&
    !e.isDirectory
  )
    return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Open ' + e.path}
        accessibilityState={e.isDirectory ? { expanded } : { selected }}
        onPress={() => {
          if (!e.isDirectory) return open(e.path);
          toggle(!expanded);
          choose(expanded ? e.path.split('/').slice(0, -1).join('/') : e.path);
        }}
        style={({ pressed }) => ({
          height: 26,
          paddingLeft: 6 + depth * 13,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          borderLeftWidth: 2,
          borderLeftColor: selected ? p.blue : 'transparent',
          backgroundColor: pressed
            ? p.hover
            : selected
            ? p.blue + '24'
            : focused
            ? p.elevated
            : 'transparent',
        })}
      >
        {e.isDirectory ? (
          <>
            <OmiIcon
              name={expanded ? 'chevronDown' : 'chevronRight'}
              size={11}
              color={p.secondary}
            />
            <OmiIcon
              name="folder"
              size={14}
              color={expanded ? p.blue : p.muted}
            />
          </>
        ) : (
          <>
            <View style={{ width: 6 }} />
            <Badge path={e.path} />
          </>
        )}
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            fontSize: 13,
            color: selected ? p.text : p.secondary,
          }}
        >
          {e.name}
        </Text>
      </Pressable>
      {expanded && e.isDirectory && (
        <View>
          {error ? (
            <Text style={{ color: p.accent }}>Cannot open folder</Text>
          ) : (
            <ProjectTree {...props} depth={depth + 1} entries={children} />
          )}
        </View>
      )}
    </>
  );
}
