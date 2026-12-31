const common =
  'if else while do for in of return break continue try catch throw finally class new this true false null import export from as switch case default static public private protected enum async await type interface struct const var let function void int string bool float double char package extends implements abstract final override typeof instanceof yield match';
const special: Record<string, string> = {
  py: 'def elif except raise with pass print None True False self lambda global nonlocal and or not is range len enumerate append zip dict list tuple str assert yield del',
  ts: 'console log document window undefined Promise Record Partial Array map filter reduce find includes length push async readonly unknown never number boolean keyof',
  swift:
    'func guard throws protocol extension associatedtype actor weak mutating some any print String Int Double Bool Optional nil self fileprivate init',
  go: 'func defer chan range make fmt Println error nil select',
  rs: 'fn mut pub impl use trait Result Option Vec println loop move crate mod',
  java: 'System out println throws synchronized transient super String',
  cpp: 'include using namespace std cout endl vector auto template typename constexpr virtual nullptr',
  sh: 'echo then fi done esac until read printf local exit',
  sql: 'SELECT FROM JOIN LEFT RIGHT WHERE AS ORDER GROUP BY AND OR NOT NULL COUNT INSERT INTO UPDATE DELETE VALUES CREATE TABLE LIMIT',
  json: 'true false null',
};
const aliases: Record<string, string> = {
  js: 'ts',
  tsx: 'ts',
  jsx: 'ts',
  mjs: 'ts',
  cjs: 'ts',
  c: 'cpp',
  h: 'cpp',
  hpp: 'cpp',
  kt: 'java',
  bash: 'sh',
  zsh: 'sh',
};
export type Pack = { extension: string; keywords: string[] };
export function parsePack(text: string): Pack {
  const d = JSON.parse(text);
  if (
    !/^[a-z0-9]{1,12}$/.test(d?.extension) ||
    typeof d.extension !== 'string' ||
    !Array.isArray(d.keywords) ||
    !d.keywords.length ||
    d.keywords.length > 500 ||
    d.keywords.some(
      (k: unknown) => typeof k !== 'string' || !/^\w{1,48}$/.test(k),
    )
  )
    throw Error('Expected a JSON language pack with extension and keywords.');
  return { extension: d.extension, keywords: d.keywords };
}
export function analyse(path: string, text: string, pack?: Pack) {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const lang = aliases[ext] || ext;
  const words = new Set(
    (common + ' ' + (special[lang] || '')).split(' ').filter(Boolean),
  );
  if (pack?.extension === ext) pack.keywords.forEach(k => words.add(k));
  const tokens: {
    start: number;
    end: number;
    colour: 'mint' | 'purple' | 'blue' | 'muted' | 'accent';
  }[] = [];
  const stack: { char: string; line: number }[] = [];
  let issue = '',
    line = 1;
  if (text.length > 60000)
    return { tokens, words, issue: 'Large file · plain text' };
  const re =
    /(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?|[a-zA-Z_$][\w$]*|[(){}\[\]]|\n)/g;
  for (const m of text.matchAll(re)) {
    const v = m[0],
      start = m.index!,
      end = start + v.length;
    if (v === '\n') {
      line++;
      continue;
    }
    if ('([{'.includes(v)) {
      stack.push({ char: v, line });
      continue;
    }
    if (')]}'.includes(v)) {
      if (stack.pop()?.char !== '([{'[')]}'.indexOf(v)] && !issue)
        issue = 'Line ' + line + ' · unexpected ' + v;
      continue;
    }
    const colour = /^(\/\/|\/\*|#|--)/.test(v)
      ? 'muted'
      : /^["'`]/.test(v)
      ? 'mint'
      : /^\d/.test(v)
      ? 'accent'
      : words.has(v)
      ? 'purple'
      : text[end] === '('
      ? 'blue'
      : null;
    if (colour) tokens.push({ start, end, colour });
    if (!colour || colour === 'blue') words.add(v);
    line += v.split('\n').length - 1;
  }
  if (!issue && stack.length)
    issue = 'Line ' + stack.at(-1)!.line + ' · unclosed ' + stack.at(-1)!.char;
  if (lang === 'json')
    try {
      JSON.parse(text);
      issue = '';
    } catch (e) {
      issue = String(e).slice(0, 110);
    }
  if (tokens.length > 2200) tokens.length = 0;
  return { tokens, words, issue };
}
export function complete(text: string, caret: number, words: Set<string>) {
  const prefix =
    text
      .slice(Math.max(0, caret - 60), caret)
      .match(/[a-zA-Z_$][\w$]*$/)?.[0] || '';
  return {
    prefix,
    items:
      prefix.length >= 2
        ? [...words]
            .filter(w => w !== prefix && w.startsWith(prefix))
            .slice(0, 5)
        : [],
  };
}
