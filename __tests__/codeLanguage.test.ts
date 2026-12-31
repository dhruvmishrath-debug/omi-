import {analyse, complete, parsePack} from '../companion/codeLanguage';
test('highlights code and skips brackets in strings and comments',()=>{
 const result=analyse('orbit.py','def orbit(x):\n  return "{" # ]\n');
 expect(result.issue).toBe('');
 expect(result.tokens.map(t=>t.colour)).toEqual(['purple','blue','purple','mint','muted']);
 expect(complete('pri',3,result.words).items).toContain('print');
 expect(complete('orb',3,result.words).items).toContain('orbit');
 expect(analyse('app.js','const value = [1, 2)').issue).toContain('Line 1');
 expect(analyse('package.json','{"a":1,}').issue).toBeTruthy();
});
test('declarative language extensions cannot supply executable code',()=>{
 const pack=parsePack('{"extension":"astro","keywords":["stars"]}');
 expect(analyse('test.astro','stars',pack).tokens).toHaveLength(1);
 expect(()=>parsePack('{"extension":"astro","keywords":["eval()"]}')).toThrow();
 expect(analyse('large.ts','x'.repeat(1000000)).tokens).toHaveLength(0);
});
