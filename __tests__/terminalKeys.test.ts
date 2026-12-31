import {shellFrame} from '../companion/terminalKeys';

test('zsh completion clears the trailing slash on Enter',()=>{
  expect(shellFrame('cd Project\\ Files/\b \b\x1b[?2004l\r\r\n')).toEqual({text:'cd Project\\ Files\n',cursor:0});
});
test('history redraw and cursor edits preserve the prompt',()=>{
  expect(shellFrame('% long command\r% pwd\x1b[K\x1b[2D')).toEqual({text:'% pwd',cursor:3});
  expect(shellFrame('abx\bc')).toEqual({text:'abc',cursor:3});
});
