import test from 'node:test';
import assert from 'node:assert/strict';
import chat from '../docs/api/chat.js';
test('Vercel live trial allows six replies, rejects seventh and does not charge failures',async t=>{
  process.env.GROQ_API_KEY='fixture';
  const req={method:'POST',headers:{origin:'https://omi-workspace-delta.vercel.app','content-type':'application/json'},body:{prompt:'test',client:'a'.repeat(36)}};
  const res={setHeader(name,value){if(name==='Set-Cookie')req.headers.cookie=value.split(';')[0];},status(code){this.code=code;return this;},json(x){return x;}};
  const provider=t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:'hello'}}]}));
  provider.mock.mockImplementationOnce(async()=>{throw Error('unavailable');});
  await chat(req,res);
  assert.equal(res.code,503);
  for(const remaining of [5,4,3,2,1,0])assert.deepEqual(await chat(req,res),{reply:'hello',remaining});
  await chat(req,res);
  assert.equal(res.code,429);
  assert.equal(provider.mock.callCount(),7);
  req.headers.origin='https://unknown.example';
  await chat(req,res);
  assert.equal(res.code,403);
});

test('only an explicitly configured HTTPS domain can join the production site',async()=>{
  process.env.OMI_SITE_ORIGIN='https://omi.example.org';
  process.env.GROQ_API_KEY='fixture';
  try{
    const req={method:'POST',headers:{origin:'https://omi.example.org'}};
    const res={setHeader(){},status(code){this.code=code;return this;},json(x){return x;}};
    await chat(req,res);
    assert.equal(res.code,400);
    req.headers.origin+='.elsewhere.test';
    await chat(req,res);
    assert.equal(res.code,403);
  }finally{delete process.env.OMI_SITE_ORIGIN;}
});
