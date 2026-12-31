// Render zsh's single-line editing protocol without interpreting OSC links.
export function shellFrame(raw: string) {
  const clean = raw
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[\?2004[hl]/g, '')
    .replace(/ {60,}\r+/g, '')
    .replace(/\r+\n/g, '\n')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\x07/g, '');
  const lines = clean.split('\n');
  let cursor = 0;
  for (let j = 0; j < lines.length; j++) {
    const line = lines[j];
    if (!/[\b\r\x1b]/.test(line)) {
      cursor = line.length;
      continue;
    }
    const cells: string[] = [];
    let pos = 0;
    for (const match of line.matchAll(/\x1b\[([0-9;?]*)([A-Za-z~])|[\s\S]/gu)) {
      const token = match[0];
      if (match[2]) {
        const n = Math.min(4096, parseInt(match[1], 10) || 1);
        switch (match[2]) {
          case 'K':
            cells.length = Math.min(pos, cells.length);
            break;
          case 'D':
            pos = Math.max(0, pos - n);
            break;
          case 'C':
            pos = Math.min(cells.length, pos + n);
            break;
          case 'G':
            pos = Math.min(cells.length, n - 1);
            break;
          case 'P':
            cells.splice(pos, n);
            break;
        }
      } else if (token === '\r') pos = 0;
      else if (token === '\b') pos = Math.max(0, pos - 1);
      else if (token !== '\x1b') cells[pos++] = token;
    }
    lines[j] = cells.join('').trimEnd();
    cursor = cells.slice(0, pos).join('').length;
    if (j === lines.length - 1 && cursor > lines[j].length)
      lines[j] = cells.slice(0, pos).join('');
  }
  return { text: lines.join('\n'), cursor };
}
