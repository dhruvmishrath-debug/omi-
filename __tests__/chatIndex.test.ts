import {
  addFolder,
  moveChat,
  indexChats,
  restoreChats,
  todayChats,
  localDate,
  findFiles,
} from '../companion/chatIndex';
import type { LocalHistory } from '../models';
const local: LocalHistory = {
  tasks: ['Plan', 'Archived', 'Phone · Test [a12345]'],
  archivedTasks: ['Archived'],
  conversations: { Plan: [{ role: 'user', text: 'old' }], Orphan: [] },
};
const now = new Date(2026, 10, 8, 12);
const phone: LocalHistory = {
  tasks: ['Plan'],
  conversations: {
    Plan: [{ role: 'user', text: 'new', timestamp: now.getTime() }],
  },
};

test('source separation preserves collisions, legacy keys and undated records', () => {
  const index = indexChats(local, phone);
  expect(index.conversations.Plan).toEqual(local.conversations.Plan);
  expect(index.phones.has('Plan')).toBe(false);
  expect(index.phones.has('Phone · Test [a12345]')).toBe(true);
  expect(index.conversations['Plan (Phone)']).toEqual(phone.conversations.Plan);
  expect(index.tasks).toContain('Orphan');
  expect(todayChats(index.tasks, index.latest, now)).toEqual(['Plan (Phone)']);
  expect(localDate(index.latest('Plan'))).toBe('Undated');
  expect(localDate(now.getTime())).toBe('2026-11-08');
  expect(
    indexChats(
      {
        ...local,
        phones: ['Plan (Phone)'],
        conversations: index.conversations,
      },
      phone,
    ).conversations,
  ).toEqual(index.conversations);
});

test('folder and source survive save, restore, title conflicts and re-import', () => {
  const named = addFolder({ ...phone, phones: ['Plan'] }, '  Work ');
  expect(addFolder(named, 'work')).toBe(named);
  expect(addFolder(named, ' ')).toBe(named);
  const saved = JSON.parse(JSON.stringify(moveChat(named, 'Plan', 'Work')));
  const merged = restoreChats(local, saved);
  expect(merged.membership).toEqual({ 'Plan (restored 1)': 'Work' });
  expect(merged.phones).toContain('Plan (restored 1)');
  expect(merged.conversations.Plan).toEqual(local.conversations.Plan);
  expect(merged.archivedTasks).toEqual(['Archived']);
  expect(restoreChats(merged, saved)).toEqual(merged);
  expect(moveChat(merged, 'Plan (restored 1)').membership).toEqual({});
  expect(merged.membership?.['Plan (restored 1)']).toBe('Work');
});

test('workspace search follows listed folders and supports cancellation', async () => {
  const list = jest.fn(async (_root: string, path: string) =>
    path
      ? [{ path: 'src/Note.ts', isDirectory: false }]
      : [{ path: 'src', isDirectory: true }],
  );
  expect(await findFiles('/demo', 'note', list, () => true)).toEqual([
    'src/Note.ts',
  ]);
  expect(await findFiles('/demo', 'note', list, () => false)).toEqual([]);
  expect(list).toHaveBeenCalledTimes(2);
});

test('deleting a colliding computer title keeps the phone folder attached', () => {
  const first = indexChats(local, phone);
  const saved = {
    tasks: [],
    conversations: {},
    folders: ['Work'],
    membership: { 'Plan (Phone)': 'Work' },
    phoneAliases: Object.fromEntries(first.aliases),
  };
  const reopened = indexChats(JSON.parse(JSON.stringify(saved)), phone);
  expect(reopened.tasks).toEqual(['Plan (Phone)']);
  expect(reopened.conversations['Plan (Phone)']).toEqual(
    phone.conversations.Plan,
  );
});
