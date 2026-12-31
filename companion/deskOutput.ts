export function transcript(output: string, filter: string) {
  const clean = output
    .replace(/\x1b\[\?2004[hl]/g, '')
    .replace(/ {60,}\r+/g, '')
    .replace(/\r+\n/g, '\n')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r\n/g, '\n');
  const q = filter.trim().toLowerCase();
  return q
    ? clean
        .split('\n')
        .filter(line => line.toLowerCase().includes(q))
        .join('\n')
    : clean;
}

export function answerParts(text: string) {
  const parts: { language?: string; body: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(
    /^```([^\r\n`]*)\r?\n([\s\S]*?)^```[ \t]*\r?$/gm,
  )) {
    const before = text.slice(start, match.index).trim();
    if (before) parts.push({ body: before });
    parts.push({ language: match[1].trim() || 'Code', body: match[2] });
    start = match.index! + match[0].length;
  }
  if (text.slice(start).trim()) parts.push({ body: text.slice(start).trim() });
  return parts;
}

// Cache line starts once per edit. Native selections use UTF-16 offsets.
export function sourceLines(source: string) {
  const starts = [0];
  for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1))
    starts.push(i + 1);
  return {
    count: starts.length,
    at(offset: number) {
      const n = Math.min(source.length, Math.max(0, offset));
      let lo = 0,
        hi = starts.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (starts[mid] <= n) lo = mid;
        else hi = mid;
      }
      return { line: lo + 1, column: n - starts[lo] + 1 };
    },
  };
}
