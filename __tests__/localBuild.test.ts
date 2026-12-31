import { localBuild } from '../companion/localBuild';
function setup() {
  let source = 'bad';
  return {
    read: jest.fn(async () => source),
    save: jest.fn(async (_path: string, _old: string | null, next: string) => {
      source = next;
    }),
    status: jest.fn(),
    generate: jest.fn(async () => '\x60\x60\x60py\nprint(42)\n\x60\x60\x60'),
    run: jest.fn(async () => '42\nExit code 0'),
  };
}
test('creates with no overwrite, checks disk and runs', async () => {
  const io = setup();
  await localBuild('/build main.py print 42', io);
  expect(io.save).toHaveBeenCalledWith('main.py', null, 'print(42)\n');
  expect(io.run).toHaveBeenCalledWith("python3 -I './main.py'");
});
test('repairs from the real failure and rechecks', async () => {
  const io = setup();
  io.run.mockResolvedValueOnce('NameError\nExit code 1');
  expect(await localBuild('/fix main.py repair', io)).toContain('42');
  expect(io.generate).toHaveBeenCalledWith(
    expect.stringContaining('NameError'),
  );
  expect(io.save).toHaveBeenCalledWith('main.py', 'bad', 'print(42)\n');
  expect(io.run).toHaveBeenCalledTimes(2);
});
test('rejects traversal, cancellation and stale edits', async () => {
  const io = setup();
  await expect(localBuild('/fix ../main.py run', io)).rejects.toThrow();
  io.save.mockRejectedValueOnce(Error('Cancelled'));
  await expect(localBuild('/build main.py demo', io)).rejects.toThrow(
    'Cancelled',
  );
  io.read.mockResolvedValueOnce('other');
  await expect(localBuild('/build main.py demo', io)).rejects.toThrow(
    'changed',
  );
  expect(io.run).not.toHaveBeenCalled();
});
test('stops after two failed repairs', async () => {
  const io = setup();
  io.run.mockResolvedValue('Exit code 1');
  io.generate.mockResolvedValueOnce('\x60\x60\x60py\nx\n\x60\x60\x60');
  await expect(localBuild('/fix main.py task', io)).rejects.toThrow(
    'Two repairs',
  );
  expect(io.run).toHaveBeenCalledTimes(3);
});
