import type { LocalHistory, ChatTurn } from '../models';

export type Organization = {
  interrupted?: Record<string, import('../models').WorkStep[]>;
  projects?: Record<string, string>;
  images?: {
    uri: string;
    prompt: string;
    date: string;
    project: string;
    folder?: string;
  }[];
  phoneAliases?: Record<string, string>;
  desktopLinks?: string[];
  phones?: string[];
  folders?: string[];
  membership?: Record<string, string>;
};

export function moveChat(
  history: LocalHistory,
  title: string,
  folder?: string,
) {
  const membership = { ...history.membership };
  delete membership[title];
  if (folder && history.folders?.includes(folder)) {
    return { ...history, membership: { ...membership, [title]: folder } };
  }
  return { ...history, membership };
}

export function addFolder(history: LocalHistory, input: string) {
  const name = input.trim();
  const folders = history.folders ?? [];
  if (!name || folders.some(item => item.toLowerCase() === name.toLowerCase()))
    return history;
  return { ...history, folders: [...folders, name] };
}

export function mergeTurns(prior: ChatTurn[], incoming: ChatTurn[]) {
  const key = (turn: ChatTurn) =>
    JSON.stringify([turn.timestamp, turn.role, turn.text]);
  const known = new Map<string, number>();
  for (const turn of prior)
    known.set(key(turn), (known.get(key(turn)) ?? 0) + 1);
  const extra = incoming.filter(turn => {
    const id = key(turn);
    const remaining = known.get(id) ?? 0;
    known.set(id, remaining - 1);
    return remaining <= 0;
  });
  return extra.length
    ? [...prior, ...extra].sort(
        (a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0),
      )
    : prior;
}

// Keep the companion file separate. Only local replies need a saved phone marker.
export function indexChats(local: LocalHistory, phone: LocalHistory) {
  const conversations = Object.assign(
    Object.create(null) as Record<string, ChatTurn[]>,
    local.conversations,
  );
  const titles = new Set([...local.tasks, ...Object.keys(local.conversations)]);
  const phones = new Set(local.phones);
  // Expo PhoneChat has historically published this exact title envelope.
  for (const id of titles)
    if (/^Phone · .+ \[[a-z0-9_-]{6}\]$/i.test(id)) phones.add(id);
  const aliases = new Map<string, string>();
  const incoming = new Set([
    ...phone.tasks,
    ...Object.keys(phone.conversations),
  ]);
  for (const name of incoming) {
    if (
      phone.desktopLinks?.includes(name) &&
      titles.has(name) &&
      Object.hasOwn(phone.conversations, name)
    ) {
      aliases.set(name, name);
      conversations[name] = mergeTurns(
        conversations[name] ?? [],
        phone.conversations[name],
      );
      continue;
    }
    const prior = local.phoneAliases?.[name];
    let id =
      typeof prior === 'string' && prior && !incoming.has(prior) ? prior : name;
    for (
      let suffix = 1;
      (titles.has(id) &&
        (!phones.has(id) || [...aliases.values()].includes(id))) ||
      (id !== name && incoming.has(id));
      suffix++
    ) {
      id = name + (suffix === 1 ? ' (Phone)' : ' (Phone ' + suffix + ')');
    }
    aliases.set(name, id);
    titles.add(id);
    phones.add(id);
    if (Object.hasOwn(phone.conversations, name)) {
      conversations[id] = mergeTurns(
        conversations[id] ?? [],
        phone.conversations[name],
      );
    }
  }
  const latest = (id: string) => conversations[id]?.at(-1)?.timestamp ?? 0;
  const tasks = [...titles].sort((a, b) => latest(b) - latest(a));
  return {
    tasks,
    conversations,
    phones,
    aliases,
    archivedTasks: local.archivedTasks ?? [],
    latest,
  };
}

export function todayChats(
  tasks: string[],
  latest: (title: string) => number,
  now = new Date(),
) {
  const day = now.toDateString();
  return tasks.filter(
    title =>
      latest(title) > 0 && new Date(latest(title)).toDateString() === day,
  );
}

export function localDate(time: number) {
  const date = new Date(time);
  return time
    ? [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
      ].join('-')
    : 'Undated';
}

export async function findFiles(
  root: string,
  term: string,
  list: (
    root: string,
    path: string,
  ) => Promise<{ path: string; isDirectory: boolean }[]>,
  active: () => boolean,
) {
  const queue = [''];
  const results: string[] = [];
  for (let n = 0; n < 60 && queue.length && active(); n++) {
    for (const entry of await list(root, queue.shift()!)) {
      if (entry.isDirectory) queue.push(entry.path);
      else if (entry.path.toLowerCase().includes(term))
        results.push(entry.path);
      if (results.length === 20) return results;
    }
  }
  return results;
}

// Restore into new titles on conflict. Never trust a backup to change active
// workspace permissions, credentials, approval settings or image file paths.
export function restoreChats(
  current: LocalHistory,
  incoming: LocalHistory,
): LocalHistory {
  const conversations = Object.assign(
    Object.create(null) as Record<string, ChatTurn[]>,
    current.conversations,
  );
  const taken = new Set([...current.tasks, ...Object.keys(conversations)]);
  const tasks = [...current.tasks];
  const folders = new Set(current.folders);
  const phones = new Set(current.phones);
  const archived = new Set(current.archivedTasks);
  const membership = Object.assign(
    Object.create(null) as Record<string, string>,
    current.membership,
  );
  if (Array.isArray(incoming.folders))
    for (const name of incoming.folders) {
      if (typeof name === 'string' && name.trim() && name.length <= 48)
        folders.add(name);
    }
  for (const title of new Set([
    ...incoming.tasks,
    ...Object.keys(incoming.conversations),
  ])) {
    const turns = Object.hasOwn(incoming.conversations, title)
      ? incoming.conversations[title]
      : [];
    let id = title;
    let suffix = 1;
    while (
      taken.has(id) &&
      JSON.stringify(conversations[id] ?? []) !== JSON.stringify(turns)
    ) {
      id = title + ' (restored ' + suffix++ + ')';
    }
    if (taken.has(id)) continue;
    taken.add(id);
    tasks.push(id);
    conversations[id] = turns;
    const folder = incoming.membership?.[title];
    if (typeof folder === 'string' && folders.has(folder))
      membership[id] = folder;
    if (Array.isArray(incoming.phones) && incoming.phones.includes(title))
      phones.add(id);
    if (
      Array.isArray(incoming.archivedTasks) &&
      incoming.archivedTasks.includes(title)
    )
      archived.add(id);
  }
  return {
    ...current,
    conversations,
    tasks,
    folders: [...folders],
    phones: [...phones],
    membership,
    archivedTasks: [...archived],
  };
}
