import { answerParts, transcript } from '../companion/deskOutput';
test('terminal filters visible lines without changing source', () => {
  const text = 'ok\r\n\x1b[31mERROR\x1b[0m 42\nready';
  expect(transcript(text, 'err')).toBe('ERROR 42');
  expect(transcript(text, '')).toBe('ok\nERROR 42\nready');
});
test('code copy preserves whitespace and separates prose', () => {
  expect(answerParts('Try\n```py\n  print(42)\n```\nDone')).toEqual([
    { body: 'Try' },
    { body: '  print(42)\n', language: 'py' },
    { body: 'Done' },
  ]);
  expect(answerParts('```ts\nunfinished')).toEqual([
    { body: '```ts\nunfinished' },
  ]);
});
test('line and column match native offsets across CRLF, emoji and trailing newline', () => {
  const { sourceLines } = jest.requireActual('../companion/deskOutput');
  const index = sourceLines('a\r\n😀b\n');
  expect(index.at(5)).toEqual({ line: 2, column: 3 });
  expect(index.at(999)).toEqual({ line: 3, column: 1 });
  expect(index.count).toBe(3);
});
